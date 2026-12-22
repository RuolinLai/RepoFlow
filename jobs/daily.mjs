/*
  Daily job: find new repos, filter spam, extract summary and
  cover, translate the summary, save to the pool.

  Run:  npm run daily                    writes to Firestore (needs service-account.json)
        npm run daily -- --dry           writes to scripts/out/pool.json instead
        npm run daily -- --backfill 300  only classic projects (jobs/sources.js), up to 300 new ones
  Trending and rising repos nobody liked or saved leave the pool after 30 days (jobs/expire.js; --keep N days).
  Every repo's star count is read again each day and kept as its star history (jobs/stars.js);
  the past is filled in for up to --star-backfill N repos a run (default 300), cheapest first.
  Inclusion requests (requests/{id}, written when a reader opens a repo found by
  search) are handled first, up to --requests N (default 200).
  Options: --trending N  --rising N   how many of each to save at most (default 250 / 250, 0 with --backfill)

  New summaries are translated to English only; Chinese is filled in by step 4 on
  this and later days, as MyMemory's daily quota allows. Cards show the original meanwhile.
  Env (.env locally, secrets in GitHub Actions): GITHUB_TOKEN, MYMEMORY_EMAIL, FIREBASE_SERVICE_ACCOUNT
*/
import { extractSummary, extractImages, chooseCover, buildToc, probeImage } from '../src/extract/index.js';
import { TRANSLATABLE } from '../src/extract/language.js';
import { translate, QuotaError, emailWasRejected } from '../src/translate/mymemory.js';
import * as gh from './github.js';
import { rejectRepo, rejectOwner, rejectContent, capPerOwner, repoId } from './filters.js';
import { openStore } from './store.js';
import { classicPlan, pagesFor, interleave } from './sources.js';
import { repoScore } from '../src/rank/score.js';
import { categoriesOf } from '../src/web/categories.js';
import { difficulty } from '../src/extract/difficulty.js';
import { expiredIds, KEEP_DAYS } from './expire.js';
import { pagesToRead, pointsFromPages, mergeHistory, dayOf } from './stars.js';

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? Number(args[i + 1]) : def; };
const DRY = args.includes('--dry');
const N_CLASSIC = opt('backfill', 0);
const N_REQUESTS = opt('requests', 200);
const N_TRENDING = opt('trending', N_CLASSIC ? 0 : 250);
const N_RISING = opt('rising', N_CLASSIC ? 0 : 250);
const KEEP = opt('keep', KEEP_DAYS);
const N_STAR_BACKFILL = opt('star-backfill', 300);
const EMAIL = process.env.MYMEMORY_EMAIL || '';

const daysAgo = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const log = (...a) => console.log(...a);

// ---------- 1. Candidates ----------
// About 3 candidates per repo wanted: many are turned down or already in the pool.
async function search(q, want, source, { sort, first } = {}) {
  const out = [];
  for (const page of pagesFor(want * 3, { first })) {
    const items = await gh.searchRepos(q, { sort, perPage: 100, page });
    out.push(...items.map(repo => ({ repo, source })));
    if (items.length < 100) break; // no more results
  }
  return out;
}

async function candidates() {
  const trending = await search(`created:>${daysAgo(7)} stars:>30`, N_TRENDING, 'trending');
  const first = 1 + Math.floor(Math.random() * 8); // a different slice each day
  const rising = await search(`stars:5..100 pushed:>${daysAgo(14)} size:>100`, N_RISING, 'rising', { sort: 'updated', first });
  const classic = N_CLASSIC ? await classicCandidates(N_CLASSIC * 3) : [];
  return [...trending, ...rising, ...classic];
}

/**
 * Classic projects: read the search pages in classicPlan order until there are
 * `want` candidates the pool has not seen. Later runs dig deeper on their own,
 * because what earlier runs saved or turned down is skipped.
 */
async function classicCandidates(want) {
  const byQuery = new Map(); // query → its new repos, best first
  let count = 0;
  const seen = new Set();
  const exhausted = new Set();
  for (const { q, page } of classicPlan()) {
    if (count >= want) break;
    if (exhausted.has(q)) continue;
    const items = await gh.searchRepos(q, { perPage: 100, page });
    if (items.length < 100) exhausted.add(q);
    const fresh = items.filter(r => !seen.has(r.id) && seen.add(r.id) && !rejectRepo(r));
    const have = await store.existing(fresh.map(r => repoId(r.full_name)));
    const add = fresh.filter(r => !have.has(repoId(r.full_name)));
    byQuery.set(q, [...(byQuery.get(q) || []), ...add]);
    count += add.length;
  }
  // Take turns between the queries, so every channel gets its share of what is saved.
  return interleave([...byQuery.values()]).map(repo => ({ repo, source: 'classic' }));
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
  return fillTranslation(out, ['en']); // Chinese comes later, in step 4; languages MyMemory cannot take stay untranslated
}

/** Fill the missing languages of a stored summary { original, lang, zh, en }. */
async function fillTranslation(s, targets = ['en', 'zh']) {
  if (!TRANSLATABLE.has(s.lang) || translateOff) return s;
  for (const target of targets) {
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
  const level = difficulty({ downloads: release?.platforms || [], readme: readme.text, owner: ownerLogin, name, topics: repo.topics || [] });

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
      level: level.level, // how hard to start: download | read | command | code | null
      platforms: level.platforms,
      source,
    },
  };
}

// ---------- 3. Main ----------
const store = await openStore({ dry: DRY });
log(`RepoFlow daily job · store: ${store.name} · GitHub token: ${gh.hasToken ? 'yes' : 'NO (60 calls/hour)'} · MyMemory email: ${EMAIL ? 'yes' : 'no'}\n`);

const rejected = {};
const reject = (r, why) => { rejected[why.replace(/\d+/g, 'N')] = (rejected[why.replace(/\d+/g, 'N')] || 0) + 1; log(`  - ${r.repo.full_name.padEnd(45)} ${why}`); };

// ---------- Inclusion requests ----------
// A reader opened these: no per-owner cap, but the same filters as everything else.
let fromRequests = 0;
const requests = await store.requests(N_REQUESTS);
if (requests.length) log(`${requests.length} inclusion requests`);
for (const id of requests) {
  try {
    if ((await store.existing([id], { countExpired: false })).has(id)) { await store.finishRequest(id, 'already handled'); continue; }
    const cut = id.indexOf('__');
    const repo = await gh.fetchRepo(`${id.slice(0, cut)}/${id.slice(cut + 2)}`);
    const c = { repo, source: 'search' };
    if (!repo) { await store.finishRequest(id, 'not on GitHub'); continue; }
    if (repoId(repo.full_name) !== id) { await store.finishRequest(id, `renamed to ${repo.full_name}`); continue; }
    const pre = rejectRepo(repo);
    const r = pre ? { reject: pre } : await processRepo(c);
    if (r.reject) { reject(c, r.reject); await store.skip(id, r.reject); await store.finishRequest(id, r.reject); continue; }
    await store.save(id, r.doc);
    await store.finishRequest(id);
    fromRequests++;
    log(`  + ${repo.full_name.padEnd(45)} search   cover ${r.doc.cover ? r.doc.cover.source : '—'}`);
  } catch (e) {
    if (/rate limit/.test(e.message)) { log(`\n! ${e.message}. Stopping early.`); break; }
    log(`  ! request ${id}: ${e.message.slice(0, 80)}`); // left for tomorrow
  }
}

const found = await candidates();

// Cheap filters first, then one repo per owner, then skip what the pool already has.
let list = found.filter(c => { const why = rejectRepo(c.repo); if (why) reject(c, why); return !why; });
const before = list.length;
list = capPerOwner(list, 1, new Map(), c => c.repo.owner.login);
if (before > list.length) rejected['same owner'] = before - list.length;
const have = await store.existing(list.map(c => repoId(c.repo.full_name)));
list = list.filter(c => !have.has(repoId(c.repo.full_name)));
const want = { trending: N_TRENDING, rising: N_RISING, classic: N_CLASSIC };
log(`${found.length} candidates, ${have.size} already in the pool or turned down before, ${list.length} to process\n`);

const saved = { trending: 0, rising: 0, classic: 0 };
for (const c of list) {
  if (saved[c.source] >= want[c.source]) continue;
  try {
    const r = await processRepo(c);
    if (r.reject) { reject(c, r.reject); await store.skip(repoId(c.repo.full_name), r.reject); continue; }
    await store.save(repoId(c.repo.full_name), r.doc);
    saved[c.source]++;
    log(`  + ${c.repo.full_name.padEnd(45)} ${c.source.padEnd(8)} cover ${r.doc.cover ? r.doc.cover.source : '—'}  ${r.doc.downloads.join(',')}`);
  } catch (e) {
    if (/rate limit/.test(e.message)) { log(`\n! ${e.message}. Stopping early.`); break; }
    reject(c, `error: ${e.message.slice(0, 80)}`);
  }
}

// ---------- 4. Old repos nobody reacted to leave the pool ----------
// Before translating, so no quota goes on repos about to go.
const now = Date.now();
const byRepo = new Map();
for (const r of await store.reactions()) {
  if (!byRepo.has(r.repoId)) byRepo.set(r.repoId, []);
  byRepo.get(r.repoId).push(r);
}
let pool = await store.allRepos();
const gone = expiredIds(pool, byRepo, now, KEEP);
if (gone.length) {
  await store.expire(gone);
  const goneSet = new Set(gone);
  pool = pool.filter(r => !goneSet.has(r.id));
  log(`\nExpired ${gone.length} repos older than ${KEEP} days with no likes or saves`);
}

// ---------- 5. Star counts and star history ----------
// Today's count for every repo, and, for some that have none yet, the past from
// their stargazer list. Needs a token (GraphQL); without one the counts stay as saved.
if (gh.hasToken) {
  const rows = await store.starRows();
  let counts = new Map();
  try {
    counts = await gh.fetchStarCounts(rows.filter(r => r.fullName).map(r => r.fullName));
  } catch (e) { log(`\n  ! star counts not read: ${e.message}`); }
  const countOf = r => r.fullName && counts.get(r.fullName.toLowerCase());

  // The past: repos never filled in, fewest stars first (one page covers 100 stars),
  // four at a time. A rate limit ends it for today; the rest go next time.
  const past = new Map();
  const todo = rows.filter(r => !r.starsBackfilled && countOf(r))
    .sort((a, b) => countOf(a).stars - countOf(b).stars)
    .slice(0, N_STAR_BACKFILL);
  let stopped = false; // a rate limit, or a token that may not read stargazer lists
  for (let i = 0; i < todo.length && !stopped; i += 4) {
    await Promise.all(todo.slice(i, i + 4).map(async r => {
      try {
        const pages = [];
        for (const page of pagesToRead(countOf(r).stars)) {
          if (stopped) return;
          pages.push({ page, starredAt: await gh.fetchStargazerPage(r.fullName, page) });
        }
        past.set(r.id, pointsFromPages(pages));
      } catch (e) {
        if (e.forbidden || /rate limit/.test(e.message)) {
          if (!stopped) log(`\n  ! star history not filled in: ${e.forbidden ? 'this GitHub token may not read stargazer lists (a classic token with no scopes may)' : e.message}`);
          stopped = true;
        } else log(`  ! star history of ${r.fullName}: ${e.message}`);
      }
    }));
  }

  const today = dayOf(now);
  const updates = [];
  for (const r of rows) {
    const c = countOf(r);
    if (!c) continue;
    const fields = { stars: c.stars, starHistory: mergeHistory(past.get(r.id), r.starHistory, [{ t: today, n: c.stars }]) };
    if (c.pushedAt) fields.updatedAt = c.pushedAt;
    if (past.has(r.id)) fields.starsBackfilled = true;
    updates.push({ id: r.id, ...fields });
  }
  await store.updateStars(updates);
  const fresh = new Map(updates.map(u => [u.id, u.stars]));
  for (const r of pool) if (fresh.has(r.id)) r.stars = fresh.get(r.id); // the scores below use today's counts
  log(`\nStars: ${updates.length} of ${rows.length} repos read, past filled in for ${past.size}${stopped ? ' (stopped early)' : ''}`);
}

// ---------- 6. Fill in missing translations: Chinese for new repos, and any that failed before ----------
let backfilled = 0;
for (const { id, summary } of await store.untranslated(500)) {
  if (translateOff) break;
  const before = JSON.stringify(summary);
  await fillTranslation(summary);
  if (JSON.stringify(summary) !== before) { await store.updateSummary(id, summary); backfilled++; }
}
if (backfilled) log(`\nBackfilled ${backfilled} missing translations`);

// ---------- 7. Scores and the feed index ----------
// Every repo's expected score from its likes and saves, and one small entry per
// repo that the website ranks the home feed from.
const entries = pool.map(r => ({
  id: r.id,
  score: repoScore(r, byRepo.get(r.id), now),
  source: r.source || 'trending',
  lang: r.language || null,
  topics: (r.topics || []).slice(0, 20), // all of them (GitHub allows 20, listed alphabetically, so a shorter cut drops the wrong ones)
  channels: categoriesOf(r),
  level: r.level ?? null,
}));
await store.writeFeed(entries);
const top = [...entries].sort((a, b) => b.score - a.score).slice(0, 3).map(e => `${e.id} ${e.score}`).join(', ');
log(`\nFeed index: ${entries.length} repos, ${[...byRepo.values()].flat().length} reactions · top: ${top}`);
await store.close();

log(`\nSaved ${fromRequests} requested + ${saved.trending} trending + ${saved.rising} rising + ${saved.classic} classic · GitHub API calls ${gh.callsMade} · translated ${translatedChars} chars`);
log('Rejected:', rejected);
if (emailWasRejected()) {
  log('\n!! MyMemory rejected MYMEMORY_EMAIL ("INVALID EMAIL"), so translation ran at the lower no-email limit.');
  log('!! Check the secret: exactly the address, no spaces, quotes or line breaks.');
  process.exitCode = 1; // a red run in the Actions tab, so this gets noticed
}
