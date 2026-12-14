// Home feed mix: in the browser, from the feed index the daily job
// writes (feed/{n}: one small entry per repo). Pure functions, unit-tested.
//
//   60% interest  repos like the ones this reader liked, saved or opened (cosine similarity)
//   20% hot       highest expected score (src/rank/score.js)
//   20% explore   random, rising projects twice as likely
//
// Repos this reader has already seen go after all the unseen ones, the ones seen
// longest ago first, so the feed does not run dry; it only ends when every repo
// in the pool has been shown.

export const MIX = { interest: 6, hot: 2, explore: 2 };

/** How much each kind of signal says about a reader's interests. */
export const SIGNAL = { saves: 5, likes: 3, opened: 1 };

// A shared language says less than a shared topic (two C++ repos can be anything).
const LANG_WEIGHT = 0.5;
// A repo with very few features is scored as if it had this many, so one lucky
// match (say, only the language) does not make it a perfect fit.
const MIN_FEATURES = 4;

/** A repeatable random number generator (mulberry32): the same seed gives the same order. */
export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** What a repo is about: its topics and its programming language. */
export function features(entry) {
  const f = (entry.topics || []).map(t => `t:${t.toLowerCase()}`);
  if (entry.lang) f.push(`l:${entry.lang}`);
  return f;
}

/**
 * The reader's interests: each feature's total weight over the repos they reacted to.
 * @param {{ id: string, weight: number }[]} signals
 * @param {Map<string, object>} byId feed entries by id
 * @returns {{ weights: Map<string, number>, norm: number }}
 */
export function interestProfile(signals, byId) {
  const weights = new Map();
  for (const { id, weight } of signals) {
    const entry = byId.get(id);
    if (!entry) continue;
    for (const f of features(entry)) weights.set(f, (weights.get(f) || 0) + weight * (f.startsWith('l:') ? LANG_WEIGHT : 1));
  }
  let sq = 0;
  for (const w of weights.values()) sq += w * w;
  return { weights, norm: Math.sqrt(sq) };
}

/** Cosine similarity between the profile and a repo's features, 0 to 1 (sparse repos damped). */
export function similarity(profile, entry) {
  const f = features(entry);
  if (!profile.norm || !f.length) return 0;
  let dot = 0;
  for (const x of f) dot += profile.weights.get(x) || 0;
  return dot / (profile.norm * Math.sqrt(Math.max(f.length, MIN_FEATURES)));
}

/**
 * Smooth weighted round-robin: interleave the lists so each gets its share
 * (6:2:2 gives about 6 of 10 from the first), spread out evenly rather than in runs.
 * A repo in several lists is used once; a list that runs out drops out.
 * @param {{ items: string[], weight: number }[]} buckets
 */
export function weightedMerge(buckets) {
  const out = [];
  const used = new Set();
  const live = buckets.map(b => ({ ...b, at: 0, current: 0 })).filter(b => b.weight > 0);
  const take = b => {
    while (b.at < b.items.length && used.has(b.items[b.at])) b.at++;
    return b.at < b.items.length ? b.items[b.at++] : null;
  };
  while (live.length) {
    const total = live.reduce((s, b) => s + b.weight, 0);
    for (const b of live) b.current += b.weight;
    const best = live.reduce((a, b) => (b.current > a.current ? b : a));
    best.current -= total;
    const id = take(best);
    if (id === null) live.splice(live.indexOf(best), 1);
    else { used.add(id); out.push(id); }
  }
  return out;
}

/**
 * The order to show repos in.
 * @param {{ id: string, score: number, source?: string, topics?: string[], lang?: string }[]} entries
 * @param {{ profile?: ReturnType<typeof interestProfile>, seen?: Map<string, number>|Set<string>, seed?: number, mix?: typeof MIX }} [o]
 *   seen: ids already shown, with when (a Set: all at the same time)
 * @returns {string[]} ids
 */
export function rankFeed(entries, { profile = null, seen = new Map(), seed = 1, mix = MIX } = {}) {
  const random = seededRandom(seed);
  // Random keys drawn once, before splitting, so seen and unseen use the same draw.
  // Weighted random order (Efraimidis–Spirakis): key = u^(1/w), larger first.
  const exploreKey = new Map(entries.map(e => [e.id, random() ** (1 / (e.source === 'rising' ? 2 : 1))]));
  const maxScore = Math.max(1e-9, ...entries.map(e => e.score));

  const order = list => {
    const interest = profile?.norm
      ? list.map(e => [e.id, similarity(profile, e) * (1 + e.score / maxScore)]).filter(([, k]) => k > 0)
      : [];
    const byKey = pairs => pairs.sort((a, b) => b[1] - a[1]).map(([id]) => id);
    return weightedMerge([
      { items: byKey(interest), weight: mix.interest },
      { items: byKey(list.map(e => [e.id, e.score])), weight: mix.hot },
      { items: byKey(list.map(e => [e.id, exploreKey.get(e.id)])), weight: mix.explore },
    ]);
  };
  const seenAt = id => (seen instanceof Map ? seen.get(id) : 0);
  // Seen ones: longest ago first; the same time keeps the mix order (sort is stable).
  const again = order(entries.filter(e => seen.has(e.id))).sort((a, b) => seenAt(a) - seenAt(b));
  return [...order(entries.filter(e => !seen.has(e.id))), ...again];
}
