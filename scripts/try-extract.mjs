/*
  Try the extractors on real repos from four groups and write a report page,
  so the rules can be judged by eye.

  Run:   npm run try-extract              new random sample (optional GITHUB_TOKEN in .env)
         npm run try-extract -- --same    rerun on the last sample, to compare rule changes
  Opens: scripts/out/report.html
*/
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extractSummary, extractImages, chooseCover, buildToc, probeImage, nameScore } from '../src/extract/index.js';

const SAME = process.argv.includes('--same');
const PER_GROUP = Number(process.argv.find(a => /^\d+$/.test(a))) || 8;
const CACHE = new URL('./out/cache.json', import.meta.url);
const headers = {
  'User-Agent': 'repoflow-dev',
  Accept: 'application/vnd.github+json',
  ...(process.env.GITHUB_TOKEN && { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` }),
};
const daysAgo = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const page = max => 1 + Math.floor(Math.random() * max);

const GROUPS = [
  { key: 'new', label: '本周新项目', q: `created:>${daysAgo(7)} stars:>50`, sort: 'stars', page: 1 },
  { key: 'rising', label: '普通小项目', q: `stars:20..150 pushed:>${daysAgo(30)} size:>50`, sort: 'stars', page: page(10) },
  { key: 'classic', label: '经典项目', q: 'stars:>30000', sort: 'stars', page: page(5) },
  { key: 'zh', label: '中文项目', q: '中文 stars:>200', sort: 'stars', page: page(5) },
];

async function search(g) {
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(g.q)}&sort=${g.sort}&order=desc&per_page=${PER_GROUP}&page=${g.page}`;
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`search ${g.key}: ${res.status} ${await res.text()}`);
  return (await res.json()).items;
}

// raw.githubusercontent.com has no API rate limit, so try the common file names there.
async function readme(repo) {
  for (const name of ['README.md', 'readme.md', 'Readme.md', 'README.MD', 'README.markdown']) {
    const res = await fetch(`https://raw.githubusercontent.com/${repo.full_name}/${repo.default_branch}/${name}`);
    if (res.ok) return { text: await res.text(), path: name };
  }
  return { text: '', path: 'README.md' };
}

const LANG_COLORS = {
  JavaScript: '#f1e05a', TypeScript: '#3178c6', Python: '#3572A5', Java: '#b07219', Go: '#00ADD8', Rust: '#dea584',
  'C++': '#f34b7d', C: '#555555', 'C#': '#178600', Kotlin: '#A97BFF', Swift: '#F05138', Dart: '#00B4AB',
  Shell: '#89e051', HTML: '#e34c26', CSS: '#563d7c', Vue: '#41b883', Ruby: '#701516', PHP: '#4F5D95', Lua: '#000080',
};

// Sample: { [groupKey]: [{ repo, readme: { text, path } }] }, cached so rule changes can be compared.
let sample;
if (SAME) {
  sample = JSON.parse(await readFile(CACHE, 'utf8'));
} else {
  sample = {};
  for (const g of GROUPS) {
    sample[g.key] = [];
    for (const repo of await search(g)) sample[g.key].push({ repo, readme: await readme(repo) });
  }
  await mkdir(new URL('./out/', import.meta.url), { recursive: true });
  await writeFile(CACHE, JSON.stringify(sample));
}

const results = [];
for (const g of GROUPS) {
  const entries = sample[g.key] || [];
  console.log(`\n== ${g.label} (${entries.length}) ==`);
  for (const { repo, readme: { text, path } } of entries) {
    const [owner, name] = repo.full_name.split('/');
    const ctx = { owner, repo: name, branch: repo.default_branch, readmePath: path };
    const summary = extractSummary(text, repo.description || '');
    const images = extractImages(text, ctx);
    const cover = await chooseCover(images, probeImage);
    const toc = buildToc(text);
    results.push({ group: g, repo, summary, images, cover, toc, readmeLength: text.length });
    console.log(`${repo.full_name.padEnd(42)} imgs ${String(images.length).padStart(2)}  cover ${cover ? 'yes' : ' — '}  summary ${summary.source.padEnd(6)} toc ${toc.length}`);
  }
}

// ---------- stats ----------
const pct = (n, d) => `${n}/${d} (${Math.round((100 * n) / (d || 1))}%)`;
const statRows = GROUPS.map(g => {
  const rs = results.filter(r => r.group.key === g.key);
  return {
    label: g.label,
    cover: pct(rs.filter(r => r.cover).length, rs.length),
    readme: pct(rs.filter(r => r.summary.source === 'readme').length, rs.length),
    about: rs.filter(r => r.summary.source === 'about').length,
    none: rs.filter(r => r.summary.source === 'none').length,
  };
});
console.log('\n', statRows);

// ---------- report ----------
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const SOURCE = { readme: 'README 正文', about: 'About 一行', none: '没有简介' };

function card(r) {
  const color = LANG_COLORS[r.repo.language] || '#8b8b8b';
  const cover = r.cover
    ? `<img class="cover" src="${esc(r.cover.url)}" alt="" loading="lazy" style="aspect-ratio:${r.cover.aspectRatio}">`
    : `<div class="cover template" style="--c:${color}"><b>${esc(r.repo.name)}</b><small>${esc(r.repo.language || '')}</small></div>`;
  const thumbs = r.images.slice(0, 12).map(i =>
    `<a href="${esc(i.url)}" target="_blank" title="名字得分 ${nameScore(i)}"><img src="${esc(i.url)}" loading="lazy" class="${r.cover?.url === i.url ? 'chosen' : ''}"></a>`).join('');
  return `<article class="card">
  ${cover}
  <div class="body">
    <h3><a href="${esc(r.repo.html_url)}" target="_blank">${esc(r.repo.full_name)}</a></h3>
    <p class="summary">${esc(r.summary.text) || '<i>（空）</i>'}</p>
    <div class="tags"><span class="g">${esc(r.group.label)}</span><span class="s-${r.summary.source}">${SOURCE[r.summary.source]}</span><span>★ ${r.repo.stargazers_count}</span></div>
    <details><summary>About 原文</summary><p>${esc(r.repo.description) || '（无）'}</p></details>
    <details><summary>目录 ${r.toc.length} 项</summary><ul>${r.toc.map(t => `<li class="l${t.level}">${esc(t.text)}</li>`).join('')}</ul></details>
    <details><summary>README 里的图片 ${r.images.length} 张${r.cover ? '（蓝框是选中的封面）' : ''}</summary><div class="thumbs">${thumbs}</div></details>
  </div>
</article>`;
}

const html = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>提取效果报告</title>
<style>
  body { margin: 0; padding: 24px 32px; background: #f4f4f2; font: 14px/1.55 system-ui, "Microsoft YaHei", sans-serif; color: #1f1f1d; }
  h1 { font-size: 22px; margin: 0 0 12px; }
  table { border-collapse: collapse; background: #fff; margin-bottom: 8px; }
  th, td { border: 1px solid #e3e3e0; padding: 6px 12px; text-align: left; }
  .note { color: #6b6b66; margin: 0 0 20px; }
  .grid { columns: 4 280px; column-gap: 16px; }
  .card { break-inside: avoid; margin-bottom: 16px; background: #fff; border-radius: 12px; overflow: hidden; box-shadow: 0 1px 3px rgb(0 0 0 / .08); }
  .cover { display: block; width: 100%; object-fit: cover; background: #eee; }
  .template { aspect-ratio: 4 / 3; display: flex; flex-direction: column; justify-content: flex-end; gap: 4px; padding: 16px; box-sizing: border-box;
              background: linear-gradient(150deg, color-mix(in srgb, var(--c) 35%, #fff), color-mix(in srgb, var(--c) 75%, #222)); color: #fff; }
  .template b { font-size: 20px; word-break: break-word; text-shadow: 0 1px 2px rgb(0 0 0 / .3); }
  .body { padding: 10px 14px 14px; }
  h3 { font-size: 14px; margin: 0 0 6px; word-break: break-all; } h3 a { color: inherit; text-decoration: none; }
  .summary { margin: 0 0 8px; }
  .tags span { display: inline-block; font-size: 12px; padding: 0 6px; border-radius: 4px; background: #f0f0ed; margin: 0 4px 4px 0; }
  .tags .s-about { background: #fff4d6; } .tags .s-none { background: #fde2e2; }
  details { font-size: 12px; color: #555; margin-top: 4px; } details p, details ul { margin: 4px 0; padding-left: 16px; }
  li.l2 { margin-left: 14px; color: #888; }
  .thumbs { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; margin-top: 4px; }
  .thumbs img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 4px; background: #eee; border: 2px solid transparent; box-sizing: border-box; }
  .thumbs img.chosen { border-color: #3b82f6; }
</style></head><body>
<h1>提取效果报告 · ${results.length} 个项目</h1>
<table><tr><th>分组</th><th>找到封面</th><th>简介来自 README</th><th>来自 About</th><th>没有简介</th></tr>
${statRows.map(s => `<tr><td>${s.label}</td><td>${s.cover}</td><td>${s.readme}</td><td>${s.about}</td><td>${s.none}</td></tr>`).join('')}
</table>
<p class="note">渐变色的卡片是没找到合适封面、用模板生成的。简介还没有翻译。</p>
<div class="grid">${results.map(card).join('\n')}</div>
</body></html>`;

await mkdir(new URL('./out/', import.meta.url), { recursive: true });
await writeFile(new URL('./out/report.html', import.meta.url), html);
await writeFile(new URL('./out/results.json', import.meta.url), JSON.stringify(results.map(r => ({
  group: r.group.key, repo: r.repo.full_name, about: r.repo.description, summary: r.summary, cover: r.cover,
  images: r.images.map(i => ({ ...i, nameScore: nameScore(i) })), toc: r.toc,
})), null, 2));
console.log('\nWrote scripts/out/report.html');
