// Where the daily job saves repos: Firestore, or a local JSON file in dry-run mode.
//
// Credentials, in this order:
//   FIREBASE_SERVICE_ACCOUNT   the key file's JSON text (GitHub Actions secret)
//   service-account.json       the key file in the project folder (local runs)
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { TRANSLATABLE } from '../src/extract/language.js';
import { EXPIRED } from './expire.js';

const KEY_FILE = new URL('../service-account.json', import.meta.url);
const DRY_FILE = new URL('../scripts/out/pool.json', import.meta.url);
const DRY_FEED = new URL('../scripts/out/feed.json', import.meta.url);

// The feed index is split into documents of this many entries,
// to stay well under Firestore's 1 MiB per document.
export const FEED_CHUNK = 1500;
const chunks = list => Array.from({ length: Math.ceil(list.length / FEED_CHUNK) }, (_, i) => list.slice(i * FEED_CHUNK, (i + 1) * FEED_CHUNK));

/** What the ranking needs from a repo document. */
const RANK_FIELDS = ['name', 'description', 'summary', 'stars', 'language', 'topics', 'source', 'fetchedAt', 'level'];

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
    /**
     * Which of these ids are already in the pool, or were turned down before.
     * countExpired false: repos that left the pool by age do not count (an inclusion request may bring them back).
     */
    async existing(ids, { countExpired = true } = {}) {
      const found = new Set();
      for (let i = 0; i < ids.length; i += 100) {
        const part = ids.slice(i, i + 100);
        const snaps = await db.getAll(...part.map(id => repos.doc(id)), ...part.map(id => skipped.doc(id)), { fieldMask: ['why'] }); // existence is all we need
        snaps.forEach(s => s.exists && (countExpired || s.get('why') !== EXPIRED) && found.add(s.id));
      }
      return found;
    },
    async save(id, doc) {
      await repos.doc(id).set({ ...doc, fetchedAt: FieldValue.serverTimestamp() });
    },
    async skip(id, why) {
      await skipped.doc(id).set({ why, at: FieldValue.serverTimestamp() });
    },
    /** Take these repos out of the pool, and remember them as expired so they are not added again. */
    async expire(ids) {
      for (let i = 0; i < ids.length; i += 200) { // 2 writes each, a batch takes 500
        const batch = db.batch();
        for (const id of ids.slice(i, i + 200)) {
          batch.delete(repos.doc(id));
          batch.set(skipped.doc(id), { why: EXPIRED, at: FieldValue.serverTimestamp() });
        }
        await batch.commit();
      }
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
    /** Inclusion requests not handled yet (requests/{id} without `done`), oldest first. */
    async requests(max) {
      const snap = await db.collection('requests').orderBy('at').get();
      return snap.docs.filter(d => !d.get('done')).slice(0, max).map(d => d.id);
    },
    /** Added to the pool: the request goes. Turned down: kept, so likes on it stay allowed. */
    async finishRequest(id, why = null) {
      const ref = db.collection('requests').doc(id);
      if (why) await ref.update({ done: why });
      else await ref.delete();
    },
    /** Every repo in the pool, with what the ranking needs; addedAt in ms. */
    async allRepos() {
      const snap = await repos.select(...RANK_FIELDS).get();
      return snap.docs.map(d => ({ id: d.id, ...d.data(), addedAt: d.get('fetchedAt')?.toMillis() ?? Date.now() }));
    },
    /** Every repo's name and star history, for the daily star reading (jobs/stars.js). */
    async starRows() {
      const snap = await repos.select('fullName', 'stars', 'starHistory', 'starsBackfilled').get();
      return snap.docs.map(d => ({ id: d.id, ...d.data() }));
    },
    /** @param {{ id: string, [field: string]: unknown }[]} rows  each row's fields, written over the repo's */
    async updateStars(rows) {
      for (let i = 0; i < rows.length; i += 500) {
        const batch = db.batch();
        for (const { id, ...fields } of rows.slice(i, i + 500)) batch.update(repos.doc(id), fields);
        await batch.commit();
      }
    },
    /** Every like and save: users/{uid}/{likes|saves}/{repoId} { createdAt }. */
    async reactions() {
      const out = [];
      for (const kind of ['likes', 'saves']) {
        const snap = await db.collectionGroup(kind).get();
        for (const d of snap.docs) out.push({ repoId: d.id, kind, at: d.get('createdAt')?.toMillis() ?? Date.now() });
      }
      return out;
    },
    /** Replace the feed index: feed/0, feed/1, ... */
    async writeFeed(entries) {
      const parts = chunks(entries);
      const batch = db.batch();
      const builtAt = FieldValue.serverTimestamp();
      parts.forEach((part, i) => batch.set(db.collection('feed').doc(String(i)), { entries: part, builtAt }));
      const old = await db.collection('feed').listDocuments();
      for (const ref of old) if (Number(ref.id) >= parts.length) batch.delete(ref);
      await batch.commit();
    },
    async close() {},
  };
}

async function openDryStore() {
  const pool = existsSync(DRY_FILE) ? JSON.parse(await readFile(DRY_FILE, 'utf8')) : {};
  const skipped = new Set(); // not kept between dry runs
  let feed = null;
  return {
    name: 'dry run → scripts/out/pool.json',
    async existing(ids) { return new Set(ids.filter(id => pool[id] || skipped.has(id))); },
    async save(id, doc) { pool[id] = { ...doc, fetchedAt: new Date().toISOString() }; },
    async skip(id) { skipped.add(id); },
    async expire(ids) { for (const id of ids) delete pool[id]; },
    async untranslated(max) {
      const missing = d => TRANSLATABLE.has(d.summary.lang) && (!d.summary.zh || !d.summary.en);
      return Object.entries(pool)
        .filter(([, d]) => missing(d))
        .sort(([, a], [, b]) => Boolean(a.summary.en) - Boolean(b.summary.en)) // English first
        .slice(0, max)
        .map(([id, d]) => ({ id, summary: d.summary }));
    },
    async updateSummary(id, summary) { pool[id].summary = summary; },
    async allRepos() {
      return Object.entries(pool).map(([id, d]) => ({ id, ...d, addedAt: Date.parse(d.fetchedAt) || Date.now() }));
    },
    async starRows() {
      return Object.entries(pool).map(([id, d]) => ({ id, fullName: d.fullName, stars: d.stars, starHistory: d.starHistory, starsBackfilled: d.starsBackfilled }));
    },
    async updateStars(rows) { for (const { id, ...fields } of rows) if (pool[id]) Object.assign(pool[id], fields); },
    async reactions() { return []; },
    async requests() { return []; },
    async finishRequest() {},
    async writeFeed(entries) { feed = chunks(entries); },
    async close() {
      await mkdir(new URL('.', DRY_FILE), { recursive: true });
      await writeFile(DRY_FILE, JSON.stringify(pool, null, 2));
      if (feed) await writeFile(DRY_FEED, JSON.stringify(feed));
    },
  };
}
