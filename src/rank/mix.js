// Home feed mix: in the browser, from the feed index the daily job
// writes (feed/{n}: one small entry per repo). Pure functions, unit-tested.
//
//   60% interest  repos like the ones this reader liked, saved or opened, or in the
//                 channels they picked (cosine similarity)
//   20% hot       highest expected score (src/rank/score.js)
//   20% explore   random, rising projects twice as likely
//
// Repos this reader has already seen go after all the unseen ones, the ones seen
// longest ago first, so the feed does not run dry; it only ends when every repo
// in the pool has been shown.

export const MIX = { interest: 6, hot: 2, explore: 2 };

/**
 * How much each kind of signal says about a reader's interests. picked: a channel
 * the reader chose themselves (on their first visit, or on the profile page).
 */
export const SIGNAL = { saves: 5, likes: 3, opened: 1, picked: 3 };

// A shared language or channel says less than a shared topic (two C++ repos can
// be anything; a channel is broad).
const BROAD_WEIGHT = 0.5;
const broad = f => f.startsWith('l:') || f.startsWith('c:');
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

/** What a repo is about: its topics, its programming language and its channels. */
export function features(entry) {
  const f = (entry.topics || []).map(t => `t:${t.toLowerCase()}`);
  if (entry.lang) f.push(`l:${entry.lang}`);
  for (const ch of entry.channels || []) f.push(`c:${ch}`);
  return f;
}

/**
 * The reader's interests: each feature's total weight over the repos they reacted
 * to, plus the channels they picked themselves.
 * @param {{ id: string, weight: number }[]} signals
 * @param {Map<string, object>} byId feed entries by id
 * @param {string[]} [picked] channel ids
 * @returns {{ weights: Map<string, number>, norm: number }}
 */
export function interestProfile(signals, byId, picked = []) {
  const weights = new Map();
  const add = (f, w) => weights.set(f, (weights.get(f) || 0) + w);
  for (const { id, weight } of signals) {
    const entry = byId.get(id);
    if (!entry) continue;
    for (const f of features(entry)) add(f, weight * (broad(f) ? BROAD_WEIGHT : 1));
  }
  for (const ch of picked) add(`c:${ch}`, SIGNAL.picked);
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
 * @param {{ items: string[], weight: number, name?: string }[]} buckets
 * @param {Map<string, string>} [from] filled with each id's list name
 */
export function weightedMerge(buckets, from = null) {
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
    else { used.add(id); out.push(id); from?.set(id, best.name); }
  }
  return out;
}

/**
 * The order to show repos in.
 * @param {{ id: string, score: number, source?: string, topics?: string[], lang?: string }[]} entries
 * @param {{ profile?: ReturnType<typeof interestProfile>, seen?: Map<string, number>|Set<string>, seed?: number, mix?: typeof MIX, from?: Map<string, string> }} [o]
 *   seen: ids already shown, with when (a Set: all at the same time)
 *   from: filled with the list each id came from: interest, hot or explore
 * @returns {string[]} ids
 */
export function rankFeed(entries, { profile = null, seen = new Map(), seed = 1, mix = MIX, from = null } = {}) {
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
      { items: byKey(interest), weight: mix.interest, name: 'interest' },
      { items: byKey(list.map(e => [e.id, e.score])), weight: mix.hot, name: 'hot' },
      { items: byKey(list.map(e => [e.id, exploreKey.get(e.id)])), weight: mix.explore, name: 'explore' },
    ], from);
  };
  const seenAt = id => (seen instanceof Map ? seen.get(id) : 0);
  // Seen ones: longest ago first; the same time keeps the mix order (sort is stable).
  const again = order(entries.filter(e => seen.has(e.id))).sort((a, b) => seenAt(a) - seenAt(b));
  return [...order(entries.filter(e => !seen.has(e.id))), ...again];
}

/**
 * The strongest interests in a profile, for the profile page: channels, topics
 * and languages, each sorted by weight, strongest first.
 * @param {ReturnType<typeof interestProfile>} profile
 * @returns {{ channels: [string, number][], topics: [string, number][], langs: [string, number][] }}
 */
export function topInterests(profile) {
  const of = prefix => [...profile.weights].filter(([f, w]) => f.startsWith(prefix) && w > 0)
    .map(([f, w]) => [f.slice(prefix.length), w]).sort((a, b) => b[1] - a[1]);
  return { channels: of('c:'), topics: of('t:'), langs: of('l:') };
}

/** How alike two repos are: cosine over their features, the same weights as the feed. */
export function repoSimilarity(a, b) {
  return similarity(interestProfile([{ id: a.id, weight: 1 }], new Map([[a.id, a]])), b);
}

/**
 * Repos like this one, for the bottom of its page: the most alike first, a
 * little help for the better scored ones, only those that share something.
 * @param {object} entry the repo, as a feed entry (topics, lang, channels)
 * @param {object[]} entries the feed index
 * @returns {string[]} ids
 */
export function similarRepos(entry, entries, n = 8) {
  const profile = interestProfile([{ id: entry.id, weight: 1 }], new Map([[entry.id, entry]]));
  const maxScore = Math.max(1e-9, ...entries.map(e => e.score || 0));
  return entries
    .filter(e => e.id !== entry.id)
    .map(e => [e, similarity(profile, e)])
    .filter(([, sim]) => sim >= SIMILAR_MIN)
    .map(([e, sim]) => [e.id, sim * (1 + 0.25 * ((e.score || 0) / maxScore))])
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([id]) => id);
}

// Alike enough to say so: about one shared topic plus the language or a channel.
// One shared topic alone, or only a channel, is not.
const SIMILAR_MIN = 0.3;

/**
 * Why an interest pick was made, for the line on its card:
 *   { type: 'repo', id, kind }   it is like a repo the reader saved, liked or opened
 *   { type: 'channel', id }      it is in a channel the reader picked
 *   { type: 'topic', topic }     it has the reader's strongest topic it has
 *   null                         nothing short to say
 * @param {object} entry
 * @param {{ id: string, weight: number, kind?: string }[]} signals
 * @param {Map<string, object>} byId
 * @param {string[]} [picked]
 * @param {ReturnType<typeof interestProfile>} [profile]
 */
export function explainInterest(entry, signals, byId, picked = [], profile = null) {
  let best = null;
  for (const s of signals) {
    const other = byId.get(s.id);
    if (!other || other.id === entry.id) continue;
    const sim = repoSimilarity(other, entry);
    // the most alike; between equally alike ones, the stronger signal (a save over an open)
    if (sim >= SIMILAR_MIN && (!best || sim > best.sim || (sim === best.sim && s.weight > best.weight))) {
      best = { sim, weight: s.weight, id: s.id, kind: s.kind || 'opened' };
    }
  }
  if (best) return { type: 'repo', id: best.id, kind: best.kind };
  const ch = picked.find(c => (entry.channels || []).includes(c));
  if (ch) return { type: 'channel', id: ch };
  if (profile) {
    const topic = (entry.topics || []).map(t => t.toLowerCase())
      .map(t => [t, profile.weights.get(`t:${t}`) || 0]).sort((a, b) => b[1] - a[1])[0];
    if (topic && topic[1] > 0) return { type: 'topic', topic: topic[0] };
  }
  return null;
}
