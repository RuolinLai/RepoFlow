// Inclusion requests (DESIGN.md 2.4): opening a repo that is not in the pool writes
// requests/{repoId} { at }. The daily job picks it up, runs the usual extraction,
// filters and translation, and adds it to the pool. Until then the request is
// what lets readers like and save it (firestore.rules).
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase.js';

const asked = new Map(); // repoId → Promise, one write per visit

/** Ask for this repo to join the pool. Never throws: if it was asked already, that is fine. */
export function requestInclusion(repoId) {
  if (!asked.has(repoId)) {
    asked.set(repoId, setDoc(doc(db, 'requests', repoId), { at: serverTimestamp() })
      // An earlier request exists (the rules allow only creating) or the write failed:
      // either way there is nothing for the reader to do.
      .catch(() => {}));
  }
  return asked.get(repoId);
}
