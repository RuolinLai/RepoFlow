// Repo documents seen so far. A card opened from the feed is already here,
// so the detail page needs no second Firestore read.
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase.js';

const cache = new Map();

export function remember(repo) {
  cache.set(repo.id, repo);
}

/** The repo, or null if it is not in the pool. */
export async function getRepo(id) {
  if (cache.has(id)) return cache.get(id);
  const snap = await getDoc(doc(db, 'repos', id));
  if (!snap.exists()) return null;
  const repo = { id: snap.id, ...snap.data() };
  remember(repo);
  return repo;
}

/** A README translation the daily job saved earlier (repos/{id}/translations/{lang}), or null. */
export async function cachedTranslation(id, lang) {
  try {
    const snap = await getDoc(doc(db, 'repos', id, 'translations', lang));
    return snap.exists() ? snap.get('readme') || null : null;
  } catch {
    return null; // a missing translation must never break the page
  }
}
