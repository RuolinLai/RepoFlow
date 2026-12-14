/*
  Feasibility check for the "GitHub as a picture feed" idea.

  1. Fetch this week's most-starred new repos from the GitHub search API.
  2. For each repo, read the README and look for an image that could be a cover.
  3. Ask Groq for a plain-language summary (skipped if GROQ_API_KEY is not set).
  4. Print stats and write report.html, a masonry preview of the cards.

  Run:  node validate.mjs [count]
  Optional env vars: GITHUB_TOKEN (raises the rate limit), GROQ_API_KEY, GROQ_MODEL.
  Example: node --env-file=../ExpertGroupProject/.env validate.mjs 20
*/
import { writeFile } from 'node:fs/promises';

const COUNT = Number(process.argv[2]) || 20;
const GITHUB_TOKEN = process.env.GITHUB_TOKEN || '';
const GROQ_API_KEY = process.env.GROQ_API_KEY || '';
const GROQ_MODEL = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
const MIN_WIDTH = 300; // narrower images are usually icons or logos

const ghHeaders = {
  'User-Agent': 'feed-poc',
  Accept: 'application/vnd.github+json',
  ...(GITHUB_TOKEN && { Authorization: `Bearer ${GITHUB_TOKEN}` }),
};

// ---------- 1. Repo list ----------
async function fetchRepos() {
  const since = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  const q = encodeURIComponent(`created:>${since} stars:>20`);
  const res = await fetch(
    `https://api.github.com/search/repositories?q=${q}&sort=stars&order=desc&per_page=${COUNT}`,
    { headers: ghHeaders });
  if (!res.ok) throw new Error(`GitHub search failed: ${res.status} ${await res.text()}`);
  return (await res.json()).items;
}

async function fetchReadme(repo) {
  const res = await fetch(`https://api.github.com/repos/${repo.full_name}/readme`,
    { headers: { ...ghHeaders, Accept: 'application/vnd.github.raw' } });
  return res.ok ? res.text() : '';
}

// ---------- 2. Cover image ----------
function extractImages(md, repo) {
  const urls = [];
  for (const m of md.matchAll(/!\[[^\]]*\]\(\s*<?([^)\s>]+)/g)) urls.push(m[1]);
  for (const m of md.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)) urls.push(m[1]);
  const base = `https://raw.githubusercontent.com/${repo.full_name}/${repo.default_branch}/`;
  return [...new Set(urls.map(u => {
    u = u.trim();
    // github.com/owner/repo/blob/branch/path -> raw file
    const blob = u.match(/^https?:\/\/github\.com\/([^/]+\/[^/]+)\/blob\/(.+?)(\?.*)?$/);
    if (blob) return `https://raw.githubusercontent.com/${blob[1]}/${blob[2]}`;
    if (/^https?:\/\//.test(u)) return u;
    if (u.startsWith('//')) return 'https:' + u;
    return base + u.replace(/^\.?\//, '');
  }))].filter(u => !/shields\.io|badge|badgen|star-history|contrib\.rocks|\.svg(\?|$)/i.test(u));
}

// Read width/height from the first bytes of PNG, GIF, JPEG or WebP.
function imageSize(b) {
  if (b.length < 30) return null;
  if (b[0] === 0x89 && b[1] === 0x50) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b.toString('ascii', 0, 3) === 'GIF') return { w: b.readUInt16LE(6), h: b.readUInt16LE(8) };
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const kind = b.toString('ascii', 12, 16);
    if (kind === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    if (kind === 'VP8L') {
      const n = b.readUInt32LE(21);
      return { w: (n & 0x3fff) + 1, h: ((n >> 14) & 0x3fff) + 1 };
    }
    if (kind === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
  }
  if (b[0] === 0xff && b[1] === 0xd8) { // JPEG: walk segments until a SOF marker
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const marker = b[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
        return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  return null;
}

async function probe(url) {
  try {
    const res = await fetch(url, {
      headers: { Range: 'bytes=0-131071', 'User-Agent': 'feed-poc' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    return imageSize(Buffer.from(await res.arrayBuffer()));
  } catch { return null; }
}

async function pickCover(urls) {
  for (const url of urls.slice(0, 6)) { // the cover is almost always near the top
    const size = await probe(url);
    if (!size || size.w < MIN_WIDTH) continue;
    const ratio = size.w / size.h;
    if (ratio < 0.5 || ratio > 3.5) continue; // skip banners and very tall strips
    return { url, w: size.w, h: size.h, ratio };
  }
  return null;
}

// ---------- 3. AI summary ----------
async function summarize(repo, readme) {
  if (!GROQ_API_KEY) return null;
  const prompt = `用通俗的中文向编程新手介绍这个 GitHub 项目。只返回 JSON，不要其他文字：
{"title": "吸引人的一句话标题（20 字内）", "summary": "它能帮你做什么（60 字内）", "audience": "适合谁", "tags": ["标签1", "标签2", "标签3"]}

项目：${repo.full_name}
简介：${repo.description || '（无）'}
README 开头：
${readme.slice(0, 2500)}`;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${GROQ_API_KEY}` },
        body: JSON.stringify({
          model: GROQ_MODEL, temperature: 0.5, max_tokens: 2000,
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      const data = await res.json();
      if (res.status === 429) { // free tier: tokens-per-minute limit, wait and retry
        const wait = Number(data?.error?.message?.match(/try again in ([\d.]+)s/)?.[1] || 15);
        await new Promise(r => setTimeout(r, (wait + 1) * 1000));
        continue;
      }
      if (!res.ok) { console.warn('  Groq error:', data?.error?.message); return null; }
      const text = data.choices[0].message.content;
      return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    } catch (e) { console.warn('  summary failed:', e.message); return null; }
  }
  return null;
}

// ---------- 4. Report ----------
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

function card(r) {
  const cover = r.cover
    ? `<img src="${esc(r.cover.url)}" alt="" loading="lazy">`
    : `<div class="fallback">${esc(r.repo.name)}<small>${esc(r.repo.language || '')}</small></div>`;
  const ai = r.ai;
  return `<a class="card" href="${esc(r.repo.html_url)}" target="_blank" rel="noopener">
  ${cover}
  <div class="body">
    <h3>${esc(ai?.title || r.repo.name)}</h3>
    <p>${esc(ai?.summary || r.repo.description || '')}</p>
    ${ai?.audience ? `<p class="aud">适合：${esc(ai.audience)}</p>` : ''}
    <div class="tags">${(ai?.tags || []).map(t => `<span>#${esc(t)}</span>`).join('')}</div>
    <div class="meta"><span>${esc(r.repo.full_name)}</span><span>★ ${r.repo.stargazers_count}</span></div>
  </div>
</a>`;
}

function report(results, stats) {
  return `<!DOCTYPE html>
<html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Feed feasibility check</title>
<style>
  body { margin: 0; padding: 24px; background: #f5f5f5; font-family: system-ui, "Microsoft YaHei", sans-serif; color: #222; }
  header { max-width: 1200px; margin: 0 auto 20px; }
  header p { color: #555; margin: 4px 0; }
  .grid { max-width: 1200px; margin: 0 auto; columns: 4 240px; column-gap: 14px; }
  .card { display: block; break-inside: avoid; margin-bottom: 14px; background: #fff; border-radius: 12px;
          overflow: hidden; text-decoration: none; color: inherit; box-shadow: 0 1px 3px rgb(0 0 0 / .08); }
  .card img { width: 100%; display: block; background: #eee; }
  .fallback { aspect-ratio: 4 / 3; display: flex; flex-direction: column; align-items: center; justify-content: center;
              gap: 6px; background: linear-gradient(135deg, #c7d2fe, #fbcfe8); font-weight: 700; font-size: 18px;
              padding: 12px; text-align: center; word-break: break-word; }
  .fallback small { font-weight: 400; font-size: 13px; color: #444; }
  .body { padding: 10px 12px 12px; }
  h3 { font-size: 15px; margin: 0 0 6px; line-height: 1.35; }
  p { font-size: 13px; margin: 0 0 6px; color: #444; line-height: 1.5; }
  .aud { color: #777; }
  .tags span { font-size: 12px; color: #2563eb; margin-right: 6px; }
  .meta { display: flex; justify-content: space-between; font-size: 12px; color: #888; margin-top: 8px; gap: 8px; }
  .meta span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style></head><body>
<header>
  <h1>可行性验证：${stats.total} 个本周热门新项目</h1>
  <p>README 里找到可用封面图：<b>${stats.withCover} / ${stats.total}</b>（${stats.coverPct}%）</p>
  <p>AI 介绍生成成功：<b>${stats.withAi} / ${stats.total}</b>${GROQ_API_KEY ? '' : '（未设置 GROQ_API_KEY，已跳过）'}</p>
  <p>渐变色卡片是没有封面图、需要用模板生成封面的项目。</p>
</header>
<div class="grid">
${results.map(card).join('\n')}
</div>
</body></html>`;
}

// ---------- Main ----------
const repos = await fetchRepos();
console.log(`Fetched ${repos.length} repos. GitHub token: ${GITHUB_TOKEN ? 'yes' : 'no'}, Groq: ${GROQ_API_KEY ? 'yes' : 'no'}\n`);

const results = [];
for (const [i, repo] of repos.entries()) {
  const readme = await fetchReadme(repo);
  const candidates = extractImages(readme, repo);
  const cover = await pickCover(candidates);
  const ai = await summarize(repo, readme);
  results.push({ repo, cover, ai, candidates: candidates.length });
  console.log(`${String(i + 1).padStart(2)}. ${repo.full_name.padEnd(45)} images: ${String(candidates.length).padStart(2)}  cover: ${cover ? `${cover.w}x${cover.h}` : '—'}  ai: ${ai ? 'ok' : '—'}`);
}

const stats = {
  total: results.length,
  withCover: results.filter(r => r.cover).length,
  withAi: results.filter(r => r.ai).length,
};
stats.coverPct = Math.round(100 * stats.withCover / (stats.total || 1));

await writeFile(new URL('./report.html', import.meta.url), report(results, stats));
await writeFile(new URL('./results.json', import.meta.url), JSON.stringify(
  results.map(r => ({ repo: r.repo.full_name, stars: r.repo.stargazers_count, candidates: r.candidates, cover: r.cover, ai: r.ai })), null, 2));

console.log(`\nCover found: ${stats.withCover}/${stats.total} (${stats.coverPct}%)   AI summary: ${stats.withAi}/${stats.total}`);
console.log('Wrote report.html and results.json');
