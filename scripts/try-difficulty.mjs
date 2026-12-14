/*
  Try the "how hard to start" rules (src/extract/difficulty.js) on every repo in
  the pool, so they can be judged by eye. Reads Firestore, writes nothing there.

  Run:   node --env-file-if-exists=.env scripts/try-difficulty.mjs          READMEs cached in scripts/out/readmes.json
         node --env-file-if-exists=.env scripts/try-difficulty.mjs --fresh  download the READMEs again
  Writes: scripts/out/difficulty.txt (one line per repo: level, platforms, evidence)
*/
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { difficulty } from '../src/extract/difficulty.js';
import { fetchReadme } from '../jobs/github.js';

const CACHE = new URL('./out/readmes.json', import.meta.url);
const OUT = new URL('./out/difficulty.txt', import.meta.url);
const FRESH = process.argv.includes('--fresh');

const { initializeApp, cert } = await import('firebase-admin/app');
const { getFirestore } = await import('firebase-admin/firestore');
const KEY_FILE = new URL('../service-account.json', import.meta.url);
const key = process.env.FIREBASE_SERVICE_ACCOUNT
  ? JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)
  : JSON.parse(await readFile(KEY_FILE, 'utf8'));
const db = getFirestore(initializeApp({ credential: cert(key) }));

const snap = await db.collection('repos').select('fullName', 'branch', 'downloads', 'topics', 'language', 'source').get();
const cache = !FRESH && existsSync(CACHE) ? JSON.parse(await readFile(CACHE, 'utf8')) : {};
console.log(`${snap.size} repos, ${Object.keys(cache).length} READMEs cached`);

// raw.githubusercontent.com has no API quota; 8 at a time.
const docs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
const todo = docs.filter(d => !(d.id in cache));
for (let i = 0; i < todo.length; i += 8) {
  await Promise.all(todo.slice(i, i + 8).map(async d => {
    try { cache[d.id] = (await fetchReadme({ full_name: d.fullName, default_branch: d.branch })).text; }
    catch { cache[d.id] = ''; }
  }));
  process.stdout.write(`\r  READMEs ${Math.min(i + 8, todo.length)} / ${todo.length}`);
}
await mkdir(new URL('.', CACHE), { recursive: true });
await writeFile(CACHE, JSON.stringify(cache));

const count = {};
const lines = [];
for (const d of docs) {
  const r = difficulty({ downloads: d.downloads || [], readme: cache[d.id] || '', owner: d.fullName.split('/')[0], name: d.fullName.split('/')[1], topics: d.topics || [] });
  const k = r.level ?? 'none';
  count[k] = (count[k] || 0) + 1;
  lines.push(`${k.padEnd(8)} ${d.fullName.padEnd(50)} ${(r.platforms.join(',') || '-').padEnd(16)} ${r.why || ''}`);
}
lines.sort();
await writeFile(OUT, lines.join('\n') + '\n');
console.log('\n', count, `\n→ ${OUT.pathname}`);
