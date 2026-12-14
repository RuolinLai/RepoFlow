/*
  Fills in "how hard to start" (src/extract/difficulty.js) for repos already in
  the pool, and checks their releases again with the current rules (the last 5
  releases, pre-releases included). Run it again after the rules change.

  Run:  node --env-file-if-exists=.env scripts/fix-levels.mjs          show what would change
        node --env-file-if-exists=.env scripts/fix-levels.mjs --write  save the changes to Firestore
  One GitHub API call per repo (needs GITHUB_TOKEN); READMEs come from
  raw.githubusercontent.com. The home feed's level filter reads the feed index,
  which the next daily run rebuilds; to rebuild it now:
        npm run daily -- --trending 0 --rising 0 --requests 0
*/
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { difficulty } from '../src/extract/difficulty.js';
import * as gh from '../jobs/github.js';
const { fetchReadme, fetchInstallers, hasToken } = gh;

const WRITE = process.argv.includes('--write');

const { initializeApp, cert } = await import('firebase-admin/app');
const { getFirestore } = await import('firebase-admin/firestore');
const KEY_FILE = new URL('../service-account.json', import.meta.url);
const key = process.env.FIREBASE_SERVICE_ACCOUNT
  ? JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)
  : existsSync(KEY_FILE) ? JSON.parse(await readFile(KEY_FILE, 'utf8')) : null;
if (!key) throw new Error('No Firebase key: put service-account.json in the project folder');
if (!hasToken) throw new Error('Set GITHUB_TOKEN: one release lookup per repo is more than 60 an hour');
const db = getFirestore(initializeApp({ credential: cert(key) }));

const snap = await db.collection('repos').get();
console.log(`${snap.size} repos${WRITE ? '' : ' (dry run: nothing is saved)'}\n`);

const count = {};
let changed = 0;
for (const d of snap.docs) {
  const repo = d.data();
  const [owner, name] = repo.fullName.split('/');
  const gitRepo = { full_name: repo.fullName, default_branch: repo.branch };
  let release, readme;
  try {
    [release, readme] = await Promise.all([fetchInstallers(gitRepo), fetchReadme(gitRepo)]);
  } catch (e) {
    if (/rate limit/.test(e.message)) { console.log(`\n! ${e.message}. Stopping; run again later.`); break; }
    console.log(`  ! ${repo.fullName}: ${e.message.slice(0, 80)}`);
    continue;
  }
  const downloads = release?.platforms || [];
  const { level, platforms, why } = difficulty({ downloads, readme: readme.text, owner, name, topics: repo.topics || [] });
  count[level ?? 'none'] = (count[level ?? 'none'] || 0) + 1;

  const next = { hasRelease: Boolean(release), releaseUrl: release?.url || null, downloads, level, platforms };
  const same = Object.entries(next).every(([k, v]) => JSON.stringify(repo[k] ?? null) === JSON.stringify(v));
  if (same) continue;
  changed++;
  console.log(`${String(level).padEnd(9)} ${repo.fullName.padEnd(50)} ${platforms.join(',').padEnd(18)} ${why.slice(0, 60)}`);
  if (WRITE) await d.ref.update(next);
}
console.log(`\n${changed} repos ${WRITE ? 'saved' : 'would change'} · levels`, count, `· GitHub API calls ${gh.callsMade}`);
