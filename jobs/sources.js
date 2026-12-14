// Where classic projects come from (DESIGN.md 3.1 "分类经典"): well-known, still
// maintained projects in each channel, whatever their age. Used by
// `npm run daily -- --backfill N`. Pure data and functions, unit-tested.

// Still pushed to in the last two years: popular but abandoned projects stay out.
const ALIVE = 'pushed:>2024-12-01';

/** GitHub search queries, one or more per channel (src/web/categories.js). */
export const CLASSIC_QUERIES = [
  `stars:>30000 ${ALIVE}`,                       // the best known, any channel
  `topic:llm stars:>3000 ${ALIVE}`,              // AI
  `topic:ai stars:>3000 ${ALIVE}`,
  `topic:productivity stars:>1000 ${ALIVE}`,     // productivity
  `topic:self-hosted stars:>2000 ${ALIVE}`,
  `topic:note-taking stars:>1000 ${ALIVE}`,
  `topic:cli stars:>2000 ${ALIVE}`,              // terminal
  `topic:tui stars:>1000 ${ALIVE}`,
  `topic:android stars:>2000 ${ALIVE}`,          // mobile
  `topic:ios stars:>2000 ${ALIVE}`,
  `topic:windows stars:>1500 ${ALIVE}`,          // desktop apps
  `topic:macos stars:>1500 ${ALIVE}`,
  `topic:desktop-app stars:>1000 ${ALIVE}`,
  `topic:security stars:>2000 ${ALIVE}`,         // security
  `topic:privacy stars:>1000 ${ALIVE}`,
  `topic:game stars:>1000 ${ALIVE}`,             // games
  `topic:emulator stars:>1000 ${ALIVE}`,
  `topic:awesome-list stars:>5000 ${ALIVE}`,     // learning
  `topic:tutorial stars:>2000 ${ALIVE}`,
];

/**
 * The order to read search pages in: page 1 of every query, then page 2 of every
 * query, and so on, so each channel gets its share before any one goes deep.
 * GitHub returns at most 1000 results a query: 10 pages of 100.
 * @returns {Generator<{ q: string, page: number }>}
 */
export function* classicPlan(queries = CLASSIC_QUERIES, maxPages = 10) {
  for (let page = 1; page <= maxPages; page++) {
    for (const q of queries) yield { q, page };
  }
}

/** One from each list in turn: [[a1, a2], [b1]] → [a1, b1, a2]. */
export function interleave(lists) {
  const out = [];
  for (let i = 0; lists.some(l => i < l.length); i++) {
    for (const l of lists) if (i < l.length) out.push(l[i]);
  }
  return out;
}

/**
 * Which pages to read so the search gives about `want` results, `perPage` at a time,
 * starting from `first`. GitHub stops at page 1000 / perPage.
 */
export function pagesFor(want, { perPage = 100, first = 1 } = {}) {
  if (want <= 0) return [];
  const last = Math.floor(1000 / perPage);
  const n = Math.min(Math.ceil(want / perPage), last);
  const start = Math.max(1, Math.min(first, last - n + 1));
  return Array.from({ length: n }, (_, i) => start + i);
}
