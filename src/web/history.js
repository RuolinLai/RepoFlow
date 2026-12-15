// What this reader has opened and seen, kept in the browser (localStorage), so the
// home feed can follow their interests even before they sign in.
//   opened: detail pages they opened → interest signal, and the profile's History tab
//   seen:   cards at least half on screen for over half a second → shown after
//           unseen ones for a month, the ones seen longest ago first
// Signed in, an opened page is also kept on the account, users/{uid}/history/{repoId}
// { openedAt }, so the History tab follows them to other browsers.
import { doc, setDoc, serverTimestamp, collection, query, orderBy, limit, getDocs } from 'firebase/firestore';
import { db } from '../firebase.js';
import { knownUser } from './auth.js';

const OPENED = 'repoflow.opened';
const SEEN = 'repoflow.seen';
const MAX_OPENED = 200;
const MAX_SEEN = 5000;
const SEEN_DAYS = 30;
const DAY = 864e5;

function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* full or blocked: history is optional */ }
}

/**
 * Detail pages opened in this browser, newest first, as [id, time] pairs.
 * Older versions kept bare ids; those count as opened at time 0.
 */
function openedHere() {
  return read(OPENED, []).map(e => (typeof e === 'string' ? [e, 0] : e));
}

/** Ids of detail pages opened in this browser, newest first. */
export const openedIds = () => openedHere().map(([id]) => id);

/** Detail pages opened in this browser, newest first, as [id, ms] pairs (0: an old entry, time unknown). */
export const openedTimes = () => openedHere();

export function markOpened(id) {
  const now = Date.now();
  write(OPENED, [[id, now], ...openedHere().filter(([x]) => x !== id)].slice(0, MAX_OPENED));
  // Opened straight from a link, the session may still be restoring: wait for it.
  knownUser()
    .then(user => user && setDoc(doc(db, 'users', user.uid, 'history', id), { openedAt: serverTimestamp() }))
    .catch(e => console.warn('history not saved to the account', e));
}

/**
 * The History tab: ids opened in this browser and, signed in, on the account,
 * merged by their latest opening, newest first.
 * @param {{ uid: string } | null} user
 */
export async function historyIds(user) {
  const latest = new Map(openedHere());
  if (user) {
    const snap = await getDocs(query(collection(db, 'users', user.uid, 'history'),
      orderBy('openedAt', 'desc'), limit(MAX_OPENED)));
    for (const d of snap.docs) {
      const at = d.get('openedAt')?.toMillis?.() ?? Date.now(); // pending write: just now
      if (at > (latest.get(d.id) ?? -1)) latest.set(d.id, at);
    }
  }
  return [...latest].sort((a, b) => b[1] - a[1]).slice(0, MAX_OPENED).map(([id]) => id);
}

// Seen marks come in bursts while scrolling: collect them and write once.
let pending = new Map();

/**
 * Repos shown to this reader in the last month, with when: seen cards,
 * marks not written yet, and opened detail pages (those were seen too).
 * @returns {Map<string, number>} id → time
 */
export function seenTimes(now = Date.now()) {
  const out = new Map();
  const add = (id, at) => { if (now - at < SEEN_DAYS * DAY && at > (out.get(id) ?? -1)) out.set(id, at); };
  for (const [id, at] of Object.entries(read(SEEN, {}))) add(id, at);
  for (const [id, at] of pending) add(id, at);
  for (const [id, at] of openedHere()) add(id, at || now - DAY); // old bare ids: as if yesterday
  return out;
}
let timer = null;
export function markSeen(id) {
  pending.set(id, Date.now());
  timer ??= setTimeout(flushSeen, 2000);
}
function flushSeen() {
  timer = null;
  const now = Date.now();
  const seen = read(SEEN, {});
  for (const [id, at] of pending) seen[id] = at;
  pending = new Map();
  const kept = Object.entries(seen).filter(([, at]) => now - at < SEEN_DAYS * DAY)
    .sort((a, b) => b[1] - a[1]).slice(0, MAX_SEEN);
  write(SEEN, Object.fromEntries(kept));
}
addEventListener('pagehide', () => { if (pending.size) flushSeen(); });
