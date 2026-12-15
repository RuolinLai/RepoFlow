// Likes and saves:
//   users/{uid}/likes/{repoId}   { createdAt }
//   users/{uid}/saves/{repoId}   { createdAt }
// One document per reaction, so undoing is a delete and a user can't like twice.
// The daily job will read them all (collection group) to update each repo's score (phase 7).
import { doc, getDoc, setDoc, deleteDoc, serverTimestamp, collection, query, orderBy, getDocs } from 'firebase/firestore';
import { db } from '../firebase.js';

export const KINDS = /** @type {const} */ (['likes', 'saves']);

const ref = (uid, kind, repoId) => doc(db, 'users', uid, kind, repoId);

// Bumped on every change, so a page showing saved repos knows it is out of date.
let changes = 0;
export const changeCount = () => changes;

/** Whether this user has liked and saved this repo. */
export async function reactionsFor(uid, repoId) {
  const [like, save] = await Promise.all(KINDS.map(k => getDoc(ref(uid, k, repoId))));
  return { likes: like.exists(), saves: save.exists() };
}

/** Like or unlike, save or unsave. */
export async function setReaction(uid, kind, repoId, on) {
  if (!KINDS.includes(kind)) throw new Error(`unknown reaction ${kind}`);
  changes++;
  if (on) await setDoc(ref(uid, kind, repoId), { createdAt: serverTimestamp() });
  else await deleteDoc(ref(uid, kind, repoId));
}

/** The repos this user liked or saved, newest first, as [id, ms] pairs. */
export async function reactedTimes(uid, kind) {
  const snap = await getDocs(query(collection(db, 'users', uid, kind), orderBy('createdAt', 'desc')));
  return snap.docs.map(d => [d.id, d.get('createdAt')?.toMillis?.() ?? Date.now()]); // pending write: just now
}

/** The repo ids this user liked or saved, newest first. */
export async function reactedIds(uid, kind) {
  return (await reactedTimes(uid, kind)).map(([id]) => id);
}
