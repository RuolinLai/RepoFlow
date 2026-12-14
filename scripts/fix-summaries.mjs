/*
  Re-extracts and re-translates the summaries that readers cannot read:
  repos whose summary language is not Chinese or English, or that are still
  missing a translation. Uses the current rules in src/extract/summary.js.

  Run:  node --env-file-if-exists=.env scripts/fix-summaries.mjs          show what would change
        node --env-file-if-exists=.env scripts/fix-summaries.mjs --write  save the changes to Firestore
  Add --all to re-check every repo (after the extraction or language rules change);
  repos whose summary comes out the same are left alone.
*/
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extractSummary } from '../src/extract/summary.js';
import { TRANSLATABLE } from '../src/extract/language.js';
import { translate } from '../src/translate/mymemory.js';
import { fetchReadme } from '../jobs/github.js';

const WRITE = process.argv.includes('--write');
const ALL = process.argv.includes('--all');
const EMAIL = process.env.MYMEMORY_EMAIL || '';

const { initializeApp, cert } = await import('firebase-admin/app');
const { getFirestore } = await import('firebase-admin/firestore');
const KEY_FILE = new URL('../service-account.json', import.meta.url);
const key = process.env.FIREBASE_SERVICE_ACCOUNT
  ? JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)
  : existsSync(KEY_FILE) ? JSON.parse(await readFile(KEY_FILE, 'utf8')) : null;
if (!key) throw new Error('No Firebase key: put service-account.json in the project folder');
const db = getFirestore(initializeApp({ credential: cert(key) }));

const snap = await db.collection('repos').get();
const todo = ALL ? snap.docs : snap.docs.filter(d => {
  const s = d.get('summary') || {};
  return s.lang !== 'zh' && s.lang !== 'en' || !s.zh || !s.en;
});
console.log(`${snap.size} repos, checking ${todo.length}${WRITE ? '' : ' (dry run: nothing is saved)'}\n`);

let changed = 0;
for (const d of todo) {
  const repo = d.data();
  const readme = await fetchReadme({ full_name: repo.fullName, default_branch: repo.branch });
  const s = extractSummary(readme.text, repo.description || '');
  const old = repo.summary || {};
  if (old.original === s.text && old.lang === s.lang && old.zh && old.en) continue; // nothing to do
  changed++;
  const summary = { original: s.text, lang: s.lang, zh: null, en: null };
  if (s.lang === 'zh' || s.lang === 'en') summary[s.lang] = s.text;
  if (TRANSLATABLE.has(s.lang)) {
    for (const target of ['zh', 'en']) {
      if (summary[target]) continue;
      // A dry run spends no MyMemory quota: it only shows what would be translated.
      summary[target] = WRITE ? await translate(s.text, s.lang, target, { email: EMAIL }) : `(${s.lang} → ${target} by MyMemory)`;
    }
  }
  console.log(`${repo.fullName}`);
  console.log(`  before  [${repo.summary?.lang}] ${repo.summary?.original}`);
  console.log(`  after   [${s.lang}, from ${s.source}] ${s.text}`);
  console.log(`  zh      ${summary.zh ?? '—'}`);
  console.log(`  en      ${summary.en ?? '—'}\n`);
  if (WRITE) await d.ref.update({ summary });
}
console.log(`${changed} summaries ${WRITE ? 'saved' : 'would change'}.`);
