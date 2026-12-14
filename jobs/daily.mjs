/*
  Daily job (DESIGN.md 6.1): find new repos, filter spam, extract summary and
  cover, translate the summary, save to the pool.

  Run:  npm run daily               writes to Firestore (needs service-account.json)
        npm run daily -- --dry      writes to scripts/out/pool.json instead
  Options: --trending N  --rising N   how many of each to look at (default 30 / 20)
  Env (.env locally, secrets in GitHub Actions): GITHUB_TOKEN, MYMEMORY_EMAIL, FIREBASE_SERVICE_ACCOUNT
*/
import { extractSummary, extractImages, chooseCover, buildToc, probeImage } from '../src/extract/index.js';
import { TRANSLATABLE } from '../src/extract/language.js';
import { translate, QuotaError, emailWasRejected } from '../src/translate/mymemory.js';
import * as gh from './github.js';
import { rejectRepo, rejectOwner, rejectContent, capPerOwner, repoId } from './filters.js';
import { openStore } from './store.js';

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? Number(args[i + 1]) : def; };
const DRY = args.includes('--dry');
const N_TRENDING = opt('trending', 30);
const N_RISING = opt('rising', 20);
const EMAIL = process.env.MYMEMORY_EMAIL || '';

const daysAgo = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const log = (...a) => console.log(...a);

// ---------- 1. Candidates ----------
async function candidates() {
  const trending = (await gh.searchRepos(`created:>${daysAgo(7)} stars:>30`, { perPage: Math.min(100, N_TRENDING * 2) }))
    .map(repo => ({ repo, source: 'trending' }));
  const page = 1 + Math.floor(Math.random() * 5); // a different slice each day
  const rising = (await gh.searchRepos(`stars:5..100 pushed:>${daysAgo(14)} size:>100`, { sort: 'updated', perPage: Math.min(100, N_RISING * 3), page }))
    .map(repo => ({ repo, source: 'rising' }));
  return { trending, rising };
}

// ---------- 2. Process one repo ----------
const ownerCache = new Map();
async function owner(login) {
  if (!ownerCache.has(login)) ownerCache.set(login, await gh.fetchUser(login));
  return ownerCache.get(login);
}

let translateOff = false;
let translatedChars = 0;
async function translateSummary(summary) {
  const out = { original: summary.text, lang: summary.lang, zh: null, en: null };
  if (summary.lang === 'zh' || summary.lang === 'en') out[summary.lang] = summary.text;
  return fillTranslation(out); // languages MyMemory cannot take: no translation, the original is shown
}

/** Fill the missing languages of a stored summary { original, lang, zh, en }. */
async function fillTranslation(s) {
  if (!TRANSLATABLE.has(s.lang) || translateOff) return s;
  for (const target of ['zh', 'en']) {
    if (s[target] || translateOff) continue;
    try {
      s[target] = await translate(s.original, s.lang, target, { email: EMAIL });
      translatedChars += s.original.length;
    } catch (e) {
      if (e instanceof QuotaError) { translateOff = true; log('  ! MyMemory daily quota used up, the rest stay untranslated'); }
      else log(`  ! translate failed: ${e.message}`);
    }
  }
  return s;
}

async function processRepo({ repo, source }) {
  const why = rejectOwner(await owner(repo.owner.login));
  if (why) return { reject: why };

  const readme = await gh.fetchReadme(repo);
  const [ownerLogin, name] = repo.full_name.split('/');
  const ctx = { owner: ownerLogin, repo: name, branch: repo.default_branch, readmePath: readme.path };
  const summary = extractSummary(readme.text, repo.description || '');
  let cover = await chooseCover(extractImages(readme.text, ctx), probeImage);
  if (cover) cover.source = 'readme';
  const tocLength = buildToc(readme.text).length;

  const bad = rejectContent({ readmeLength: readme.text.length, summarySource: summary.source, hasCover: Boolean(cover), tocLength }, source);
  if (bad) return { reject: bad };

  if (!cover) { // the owner's uploaded social preview is the next best thing
    const url = await gh.fetchSocialPreview(repo);
    const size = url && await probeImage(url);
    if (size) cover = { url, width: size.w, height: size.h, aspectRatio: Math.round((size.w / size.h) * 1000) / 1000, source: 'social' };
  }
  const release = await gh.fetchInstallers(repo);

  return {
    doc: {
      fullName: repo.full_name,
      name: repo.name,
      owner: ownerLogin,
      url: repo.html_url,
      description: repo.description || '',
      stars: repo.stargazers_count,
      language: repo.language || null,
      topics: repo.topics || [],
      createdAt: repo.created_at,
      updatedAt: repo.pushed_at,
      branch: repo.default_branch,
      readmePath: readme.path,
      cover: cover || null,
      summary: await translateSummary(summary),
      hasRelease: Boolean(release),
      releaseUrl: release?.url || null,
      downloads: release?.platforms || [],
      score: 0,
      source,
    },
  };
}

// ---------- 3. Main ----------
const store = await openStore({ dry: DRY });
log(`RepoFlow daily job · store: ${store.name} · GitHub token: ${gh.hasToken ? 'yes' : 'NO (60 calls/hour)'} · MyMemory email: ${EMAIL ? 'yes' : 'no'}\n`);

const { trending, rising } = await candidates();
const rejected = {};
const reject = (r, why) => { rejected[why.replace(/\d+/g, 'N')] = (rejected[why.replace(/\d+/g, 'N')] || 0) + 1; log(`  - ${r.repo.full_name.padEnd(45)} ${why}`); };

// Cheap filters first, then one repo per owner, then skip what the pool already has.
let list = [...trending, ...rising].filter(c => { const why = rejectRepo(c.repo); if (why) reject(c, why); return !why; });
const before = list.length;
list = capPerOwner(list, 1, new Map(), c => c.repo.owner.login);
if (before > list.length) rejected['same owner'] = before - list.length;
const have = await store.existing(list.map(c => repoId(c.repo.full_name)));
list = list.filter(c => !have.has(repoId(c.repo.full_name)));
const want = { trending: N_TRENDING, rising: N_RISING };
log(`${trending.length + rising.length} candidates, ${have.size} already in the pool, ${list.length} to process\n`);

const saved = { trending: 0, rising: 0 };
for (const c of list) {
  if (saved[c.source] >= want[c.source]) continue;
  try {
    const r = await processRepo(c);
    if (r.reject) { reject(c, r.reject); continue; }
    await store.save(repoId(c.repo.full_name), r.doc);
    saved[c.source]++;
    log(`  + ${c.repo.full_name.padEnd(45)} ${c.source.padEnd(8)} cover ${r.doc.cover ? r.doc.cover.source : '—'}  ${r.doc.downloads.join(',')}`);
  } catch (e) {
    if (/rate limit/.test(e.message)) { log(`\n! ${e.message}. Stopping early.`); break; }
    reject(c, `error: ${e.message.slice(0, 80)}`);
  }
}

// ---------- 4. Retry translations that failed on earlier days ----------
let backfilled = 0;
for (const { id, summary } of await store.untranslated(100)) {
  if (translateOff) break;
  const before = JSON.stringify(summary);
  await fillTranslation(summary);
  if (JSON.stringify(summary) !== before) { await store.updateSummary(id, summary); backfilled++; }
}
if (backfilled) log(`\nBackfilled ${backfilled} missing translations`);
await store.close();

log(`\nSaved ${saved.trending} trending + ${saved.rising} rising · GitHub API calls ${gh.callsMade} · translated ${translatedChars} chars`);
log('Rejected:', rejected);
if (emailWasRejected()) {
  log('\n!! MyMemory rejected MYMEMORY_EMAIL ("INVALID EMAIL"), so translation ran at the lower no-email limit.');
  log('!! Check the secret: exactly the address, no spaces, quotes or line breaks.');
  process.exitCode = 1; // a red run in the Actions tab, so this gets noticed
}
