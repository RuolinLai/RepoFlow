// Star history: how a repo's star count grew, for the chart on the detail page.
// Pure functions, unit-tested; the daily job does the fetching.
//
// Two sources, stored together on the repo as starHistory: [{ t: 'YYYY-MM-DD', n }]:
//   daily      the daily job reads every repo's star count once a day (one GraphQL
//              call per 100 repos) and adds today's point
//   backfill   once per repo, the past: GitHub lists a repo's stargazers oldest first,
//              with the time each star was given, so star number k on that list was
//              reached on that day. A few pages spread across the list draw the curve
//              (up to 10 calls). GitHub lists only the first 40,000 stars, so bigger
//              repos get no backfill and their chart starts when the daily job did.

export const PAGE = 100;               // stargazers per page
export const MAX_LISTED = 40_000;      // GitHub lists no further than this
export const MAX_PAGES = 10;           // pages read per repo when filling in the past
export const MAX_POINTS = 400;         // points kept per repo

export const dayOf = time => new Date(time).toISOString().slice(0, 10);

/**
 * Which stargazer pages to read for a repo with this many stars: all of them when
 * there are few, otherwise MAX_PAGES spread evenly from the first to the last.
 * None when the list would be cut off (more than MAX_LISTED stars).
 */
export function pagesToRead(stars, max = MAX_PAGES) {
  if (!(stars > 0) || stars > MAX_LISTED) return [];
  const last = Math.ceil(stars / PAGE);
  if (last <= max) return Array.from({ length: last }, (_, i) => i + 1);
  const pages = new Set();
  for (let k = 0; k < max; k++) pages.add(1 + Math.round(k * (last - 1) / (max - 1)));
  return [...pages];
}

/**
 * Points from stargazer pages: the i-th star on page p is star number (p-1)·100 + i + 1,
 * reached when it was given. One point per day, the highest count that day.
 * @param {{ page: number, starredAt: string[] }[]} pages
 */
export function pointsFromPages(pages) {
  const byDay = new Map();
  for (const { page, starredAt } of pages) {
    starredAt.forEach((at, i) => {
      if (!at) return;
      const t = dayOf(at);
      const n = (page - 1) * PAGE + i + 1;
      if (n > (byDay.get(t) ?? 0)) byDay.set(t, n);
    });
  }
  return [...byDay].map(([t, n]) => ({ t, n })).sort((a, b) => a.t.localeCompare(b.t));
}

/** At most `max` points, evenly spread, always keeping the first and the last. */
export function thin(points, max = MAX_POINTS) {
  if (points.length <= max) return points;
  const out = [];
  for (let k = 0; k < max; k++) out.push(points[Math.round(k * (points.length - 1) / (max - 1))]);
  return out;
}

/**
 * Merge histories by day; on the same day the later list wins (a daily reading is
 * the true count, a backfill point only a stargazer's position). Sorted, thinned.
 * @param {...({ t: string, n: number }[] | undefined)} lists
 */
export function mergeHistory(...lists) {
  const byDay = new Map();
  for (const list of lists) for (const p of list || []) if (p?.t && Number.isFinite(p.n)) byDay.set(p.t, p.n);
  const merged = [...byDay].map(([t, n]) => ({ t, n })).sort((a, b) => a.t.localeCompare(b.t));
  return thin(merged);
}
