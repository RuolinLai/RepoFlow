// What this reader has opened and seen, kept in the browser (localStorage), so the
// home feed can follow their interests even before they sign in (DESIGN.md 3.3).
//   opened: detail pages they opened → interest signal
//   seen:   cards fully on screen for over a second → shown after unseen ones for a week
const OPENED = 'repoflow.opened';
const SEEN = 'repoflow.seen';
const MAX_OPENED = 200;
const MAX_SEEN = 5000;
const SEEN_DAYS = 7;
const DAY = 864e5;

function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* full or blocked: history is optional */ }
}

/** Ids of detail pages opened, newest first. */
export const openedIds = () => read(OPENED, []);

export function markOpened(id) {
  write(OPENED, [id, ...openedIds().filter(x => x !== id)].slice(0, MAX_OPENED));
}

/** Ids seen in the last week. */
export function seenIds(now = Date.now()) {
  const seen = read(SEEN, {});
  return new Set(Object.keys(seen).filter(id => now - seen[id] < SEEN_DAYS * DAY));
}

// Seen marks come in bursts while scrolling: collect them and write once.
let pending = new Map();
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
