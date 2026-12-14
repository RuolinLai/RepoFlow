// Where the daily job saves repos: Firestore, or a local JSON file in dry-run mode.
//
// Credentials, in this order:
//   FIREBASE_SERVICE_ACCOUNT   the key file's JSON text (GitHub Actions secret)
//   service-account.json       the key file in the project folder (local runs)
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { TRANSLATABLE } from '../src/extract/language.js';

const KEY_FILE = new URL('../service-account.json', import.meta.url);
const DRY_FILE = new URL('../scripts/out/pool.json', import.meta.url);

export async function openStore({ dry }) {
  return dry ? openDryStore() : openFirestore();
}

async function openFirestore() {
  const { initializeApp, cert } = await import('firebase-admin/app');
  const { getFirestore, FieldValue } = await import('firebase-admin/firestore');
  let key;
  if (process.env.FIREBASE_SERVICE_ACCOUNT) key = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
  else if (existsSync(KEY_FILE)) key = JSON.parse(await readFile(KEY_FILE, 'utf8'));
  else throw new Error('No Firebase key: put service-account.json in the project folder, or run with --dry');
  const db = getFirestore(initializeApp({ credential: cert(key) }));
  const repos = db.collection('repos');
  const skipped = db.collection('skipped'); // repos the filters turned down, so they are not processed again

  return {
    name: `Firestore (${key.project_id})`,
    /** Which of these ids are already in the pool, or were turned down before. */
    async existing(ids) {
      const found = new Set();
      for (let i = 0; i < ids.length; i += 100) {
        const part = ids.slice(i, i + 100);
        const snaps = await db.getAll(...part.map(id => repos.doc(id)), ...part.map(id => skipped.doc(id)), { fieldMask: ['why'] }); // existence is all we need
        snaps.forEach(s => s.exists && found.add(s.id));
      }
      return found;
    },
    async save(id, doc) {
      await repos.doc(id).set({ ...doc, fetchedAt: FieldValue.serverTimestamp() });
    },
    async skip(id, why) {
      await skipped.doc(id).set({ why, at: FieldValue.serverTimestamp() });
    },
    /** Repos whose summary could be translated but is still missing English or Chinese; English first. */
    async untranslated(max) {
      const [noEn, noZh] = await Promise.all([
        repos.where('summary.en', '==', null).limit(max).get(),
        repos.where('summary.zh', '==', null).limit(max).get(),
      ]);
      const seen = new Set();
      const docs = [...noEn.docs, ...noZh.docs].filter(d => !seen.has(d.id) && seen.add(d.id) && TRANSLATABLE.has(d.get('summary.lang')));
      return docs.slice(0, max).map(d => ({ id: d.id, summary: d.get('summary') }));
    },
    async updateSummary(id, summary) {
      await repos.doc(id).update({ summary });
    },
    async close() {},
  };
}

async function openDryStore() {
  const pool = existsSync(DRY_FILE) ? JSON.parse(await readFile(DRY_FILE, 'utf8')) : {};
  const skipped = new Set(); // not kept between dry runs
  return {
    name: 'dry run → scripts/out/pool.json',
    async existing(ids) { return new Set(ids.filter(id => pool[id] || skipped.has(id))); },
    async save(id, doc) { pool[id] = { ...doc, fetchedAt: new Date().toISOString() }; },
    async skip(id) { skipped.add(id); },
    async untranslated(max) {
      const missing = d => TRANSLATABLE.has(d.summary.lang) && (!d.summary.zh || !d.summary.en);
      return Object.entries(pool)
        .filter(([, d]) => missing(d))
        .sort(([, a], [, b]) => Boolean(a.summary.en) - Boolean(b.summary.en)) // English first
        .slice(0, max)
        .map(([id, d]) => ({ id, summary: d.summary }));
    },
    async updateSummary(id, summary) { pool[id].summary = summary; },
    async close() {
      await mkdir(new URL('.', DRY_FILE), { recursive: true });
      await writeFile(DRY_FILE, JSON.stringify(pool, null, 2));
    },
  };
}
