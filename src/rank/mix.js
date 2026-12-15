// Home feed mix: in the browser, from the feed index the daily job
// writes (feed/{n}: one small entry per repo). Pure functions, unit-tested.
//
//   60% interest  repos like the ones this reader liked, saved or opened, or in the
//                 channels they picked (cosine similarity). A rare shared topic
//                 counts more than a common one; recent signals count more than old
//                 ones; and the list is spread out so one topic does not fill a page.
//   20% hot       highest expected score (src/rank/score.js)
//                 Both lists lower repos whose topics or channels this reader keeps
//                 seeing without opening (skipFactors).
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

// Interests drift: a signal loses half its weight every SIGNAL_HALF_LIFE days, down
// to SIGNAL_FLOOR of it, so an old save still says something.
export const SIGNAL_HALF_LIFE = 60;
const SIGNAL_FLOOR = 0.3;
const DAY = 864e5;

/**
 * The weight of one signal.
 * @param {string} kind saves, likes or opened
 * @param {number} [at] ms when it was made; 0 or missing: long ago
 */
export function signalWeight(kind, at = 0, now = Date.now()) {
  const age = at ? Math.max(0, now - at) / DAY : Infinity;
  return (SIGNAL[kind] || 0) * (SIGNAL_FLOOR + (1 - SIGNAL_FLOOR) * 0.5 ** (age / SIGNAL_HALF_LIFE));
}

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

// Below this many repos, topic counts say too little to weigh topics by them.
const IDF_MIN_POOL = 20;
const IDF_RANGE = [0.25, 1.5];

/**
 * How much a shared topic says, by how few repos in the pool have it: a topic in
 * about 10 repos weighs 1, one in a tenth of the pool (ai, python) about a third,
 * one in two or three repos up to 1.5.
 * @returns {Map<string, number> | null} 't:topic' → weight; null for a small pool
 */
export function topicIdf(entries) {
  const n = entries.length;
  if (n < IDF_MIN_POOL) return null;
  const df = new Map();
  for (const e of entries) {
    for (const t of new Set((e.topics || []).map(t => `t:${t.toLowerCase()}`))) df.set(t, (df.get(t) || 0) + 1);
  }
  const scale = Math.log(n / 10);
  const [lo, hi] = IDF_RANGE;
  return new Map([...df].map(([t, d]) => [t, Math.min(hi, Math.max(lo, Math.log(n / d) / scale))]));
}

/** A feature's weight in a repo: a topic by its rarity, a language or channel 1. */
const featureWeight = (f, idf) => (broad(f) ? 1 : idf?.get(f) ?? 1);

// A repo can have up to 20 topics. In the profile, one with more than TOPIC_REF has
// its topics scaled by sqrt(TOPIC_REF / count), so liking a 20-topic repo does not
// outweigh liking a 4-topic one: its topics share the weight a few would have had.
const TOPIC_REF = 5;
const topicShare = n => Math.sqrt(TOPIC_REF / Math.max(n, TOPIC_REF));

/**
 * The reader's interests: each feature's total weight over the repos they reacted
 * to, plus the channels they picked themselves.
 * @param {{ id: string, weight: number }[]} signals
 * @param {Map<string, object>} byId feed entries by id
 * @param {string[]} [picked] channel ids
 * @param {Map<string, number> | null} [idf] from topicIdf; without it every topic weighs the same
 * @returns {{ weights: Map<string, number>, norm: number, idf: Map<string, number> | null }}
 */
export function interestProfile(signals, byId, picked = [], idf = null) {
  const weights = new Map();
  const add = (f, w) => weights.set(f, (weights.get(f) || 0) + w);
  for (const { id, weight } of signals) {
    const entry = byId.get(id);
    if (!entry) continue;
    const share = topicShare(new Set((entry.topics || []).map(t => t.toLowerCase())).size);
    for (const f of features(entry)) add(f, weight * (broad(f) ? BROAD_WEIGHT : featureWeight(f, idf) * share));
  }
  for (const ch of picked) add(`c:${ch}`, SIGNAL.picked);
  let sq = 0;
  for (const w of weights.values()) sq += w * w;
  return { weights, norm: Math.sqrt(sq), idf };
}

/** Cosine similarity between the profile and a repo's features, 0 to 1 (sparse repos damped). */
export function similarity(profile, entry) {
  const f = features(entry);
  if (!profile.norm || !f.length) return 0;
  let dot = 0;
  let sq = 0;
  for (const x of f) {
    const w = featureWeight(x, profile.idf);
    dot += (profile.weights.get(x) || 0) * w;
    sq += w * w;
  }
  return dot / (profile.norm * Math.sqrt(Math.max(sq, MIN_FEATURES)));
}

// The interest list is spread out: a repo loses DIVERSITY of its key for each of the
// last DIVERSITY_WINDOW picks that shares its strongest topic, so a reader who likes
// one CLI tool does not get a page of nothing but CLI tools. Only the head of the
// list is spread; past it, the order matters little.
const DIVERSITY = 0.7;
const DIVERSITY_WINDOW = 6;
const DIVERSITY_HEAD = 300;

/**
 * @param {[string, number][]} ranked [id, key], highest key first
 * @param {Map<string, object>} byId
 * @param {ReturnType<typeof interestProfile>} profile
 * @returns {string[]} ids
 */
export function diversify(ranked, byId, profile) {
  // The topic (or, without topics, the channel) that most explains each match.
  const mainOf = id => {
    let best = null, bestW = 0;
    for (const f of features(byId.get(id) || {})) {
      if (f.startsWith('l:')) continue;
      const w = (profile.weights.get(f) || 0) * featureWeight(f, profile.idf) * (broad(f) ? 0.5 : 1);
      if (w > bestW) { best = f; bestW = w; }
    }
    return best;
  };
  const head = ranked.slice(0, DIVERSITY_HEAD).map(([id, key]) => ({ id, key, main: mainOf(id) }));
  const out = [];
  const recent = [];
  while (head.length) {
    let at = 0, best = -1;
    head.forEach((c, i) => {
      const k = c.key * DIVERSITY ** recent.filter(m => m && m === c.main).length;
      if (k > best) { best = k; at = i; }
    });
    const [c] = head.splice(at, 1);
    out.push(c.id);
    recent.push(c.main);
    if (recent.length > DIVERSITY_WINDOW) recent.shift();
  }
  return [...out, ...ranked.slice(DIVERSITY_HEAD).map(([id]) => id)];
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
// Skipped cards: a topic or channel this reader keeps scrolling past without opening
// counts against the repos that have it. Its open rate is compared with the reader's
// own overall open rate (some readers open one card in five, some one in fifty),
// smoothed by SKIP_PRIOR cards' worth of the overall rate, so a few skips say little.
const SKIP_PRIOR = 5;
const SKIP_MIN_SEEN = 30;  // fewer seen cards than this: too little to go on
const SKIP_FLOOR = 0.4;    // a repo keeps at least this share of its key
const skippable = f => f.startsWith('t:') || f.startsWith('c:'); // a language is too broad

/**
 * How much less each topic and channel is opened than this reader's usual rate.
 * @param {Iterable<string>} seenIds repos shown to this reader recently
 * @param {Set<string>} engagedIds repos they opened, liked or saved
 * @param {Map<string, object>} byId feed entries
 * @returns {Map<string, number> | null} feature → factor, 1 for one opened as often as usual or more,
 *   for every topic and channel among the seen cards; null: too little data
 */
export function skipFactors(seenIds, engagedIds, byId) {
  const shown = new Map();
  const opened = new Map();
  let total = 0, engaged = 0;
  for (const id of seenIds) {
    const entry = byId.get(id);
    if (!entry) continue;
    const hit = engagedIds.has(id);
    total++;
    if (hit) engaged++;
    for (const f of new Set(features(entry).filter(skippable))) {
      shown.set(f, (shown.get(f) || 0) + 1);
      if (hit) opened.set(f, (opened.get(f) || 0) + 1);
    }
  }
  if (total < SKIP_MIN_SEEN || !engaged) return null; // opens nothing at all: no rate to compare with
  const base = engaged / total;
  const out = new Map();
  for (const [f, n] of shown) {
    const rate = ((opened.get(f) || 0) + SKIP_PRIOR * base) / (n + SKIP_PRIOR);
    out.set(f, Math.min(1, Math.max(SKIP_FLOOR, rate / base)));
  }
  return out;
}

/**
 * The share of its key a repo keeps: the average factor of its topics and channels
 * the reader has seen, a rare topic counting more than a common one (topicIdf).
 * Topics never seen say nothing and are left out, so one skipped topic does not
 * sink a repo with many topics, nor do unseen ones hide it.
 * @param {Map<string, number> | null} [idf] from topicIdf
 */
export function skipMultiplier(factors, entry, idf = null) {
  if (!factors?.size) return 1;
  let sum = 0, total = 0;
  for (const f of new Set(features(entry))) {
    const factor = factors.get(f);
    if (factor === undefined) continue;
    const w = featureWeight(f, idf);
    sum += factor * w;
    total += w;
  }
  return total ? sum / total : 1;
}

/**
 * @param {object} [o]
 * @param {Map<string, number> | null} [o.skips] from skipFactors: lowers the interest and hot keys; random picks stay as they are
 */
export function rankFeed(entries, { profile = null, seen = new Map(), seed = 1, mix = MIX, skips = null } = {}) {
  const random = seededRandom(seed);
  // Random keys drawn once, before splitting, so seen and unseen use the same draw.
  // Weighted random order (Efraimidis–Spirakis): key = u^(1/w), larger first.
  const exploreKey = new Map(entries.map(e => [e.id, random() ** (1 / (e.source === 'rising' ? 2 : 1))]));
  // Popularity helps a match by up to 2×, on a log scale, so one runaway repo does
  // not flatten the rest to 1×.
  const logMax = Math.log1p(Math.max(1e-9, ...entries.map(e => e.score || 0)));
  const byId = new Map(entries.map(e => [e.id, e]));
  const skipIdf = skips?.size ? profile?.idf ?? topicIdf(entries) : null;
  const skip = new Map(entries.map(e => [e.id, skipMultiplier(skips, e, skipIdf)]));

  const order = list => {
    const interest = profile?.norm
      ? list.map(e => [e.id, similarity(profile, e) * (1 + Math.log1p(Math.max(0, e.score || 0)) / logMax) * skip.get(e.id)]).filter(([, k]) => k > 0)
      : [];
    const byKey = pairs => pairs.sort((a, b) => b[1] - a[1]).map(([id]) => id);
    return weightedMerge([
      { items: diversify(interest.sort((a, b) => b[1] - a[1]), byId, profile), weight: mix.interest },
      { items: byKey(list.map(e => [e.id, e.score * skip.get(e.id)])), weight: mix.hot },
      { items: byKey(list.map(e => [e.id, exploreKey.get(e.id)])), weight: mix.explore },
    ]);
  };
  const seenAt = id => (seen instanceof Map ? seen.get(id) : 0);
  // Seen ones: longest ago first; the same time keeps the mix order (sort is stable).
  const again = order(entries.filter(e => seen.has(e.id))).sort((a, b) => seenAt(a) - seenAt(b));
  return [...order(entries.filter(e => !seen.has(e.id))), ...again];
}

/**
 * Repos like this one, for the bottom of its page: the most alike first, a
 * little help for the better scored ones, only those that share something.
 * @param {object} entry the repo, as a feed entry (topics, lang, channels)
 * @param {object[]} entries the feed index
 * @returns {string[]} ids
 */
export function similarRepos(entry, entries, n = 8) {
  const profile = interestProfile([{ id: entry.id, weight: 1 }], new Map([[entry.id, entry]]), [], topicIdf(entries));
  const maxScore = Math.max(1e-9, ...entries.map(e => e.score || 0));
  const mine = new Set(features(entry).filter(f => f.startsWith('t:')));
  if (!mine.size) return []; // nothing to go on: a language and a channel say too little
  return entries
    .filter(e => e.id !== entry.id && features(e).some(f => mine.has(f)))
    .map(e => [e, similarity(profile, e)])
    .filter(([, sim]) => sim >= SIMILAR_MIN)
    .map(([e, sim]) => [e.id, sim * (1 + 0.25 * ((e.score || 0) / maxScore))])
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([id]) => id);
}

// Alike enough to show: at least one shared topic, and about one shared topic plus
// the language or a channel. One shared topic alone, or only the language and a
// channel, is not. (0.27, not 0.3: with all of a repo's topics, up to 20, rather
// than the first 8, similarities come out a little lower.)
const SIMILAR_MIN = 0.27;

// ---------- The interests page's "Your interests" ----------

// Topics that differ only by a plural s (llm, llms; ai-agent, ai-agents) are one
// interest on the profile page.
const topicKey = t => (t.length > 3 ? t.replace(/s$/, '') : t);

/**
 * What the profile page shows: each channel's share of the reader's channel
 * interest and whether they picked it, their topics with how many of their repos
 * have each, and their languages' shares. Built from the same profile as the feed.
 * @param {{ id: string, weight: number }[]} signals
 * @param {Map<string, object>} byId feed entries
 * @param {string[]} [picked] channel ids
 * @param {Map<string, number> | null} [idf]
 */
export function interestSummary(signals, byId, picked = [], idf = null) {
  const profile = interestProfile(signals, byId, picked, idf);
  const ids = [...new Set(signals.map(s => s.id))].filter(id => byId.has(id));
  // How many of the reader's repos have each channel, language and topic (plural folded).
  const reposWith = new Map();
  const count = k => reposWith.set(k, (reposWith.get(k) || 0) + 1);
  for (const id of ids) {
    const e = byId.get(id);
    for (const f of new Set(features(e).map(f => (f.startsWith('t:') ? `t:${topicKey(f.slice(2))}` : f)))) count(f);
  }
  const of = prefix => [...profile.weights].filter(([f, w]) => f.startsWith(prefix) && w > 0).map(([f, w]) => [f.slice(prefix.length), w]);
  const shares = list => {
    const total = list.reduce((s, [, w]) => s + w, 0) || 1;
    return list.map(([k, w]) => ({ k, w, share: w / total })).sort((a, b) => b.w - a.w);
  };
  const pickedSet = new Set(picked);
  const channels = shares(of('c:')).map(({ k, share }) => ({ id: k, share, picked: pickedSet.has(k), repos: reposWith.get(`c:${k}`) || 0 }));
  const langs = shares(of('l:')).map(({ k, share }) => ({ lang: k, share, repos: reposWith.get(`l:${k}`) || 0 }));

  // Topics: plural forms folded into the most weighted spelling; the ones most of
  // the reader's repos have first (one repo's many topics are not all interests),
  // then by weight in the profile.
  const groups = new Map();
  for (const [topic, w] of of('t:')) {
    const key = topicKey(topic);
    const g = groups.get(key) || { topic, w: 0, best: 0 };
    g.w += w;
    if (w > g.best) { g.best = w; g.topic = topic; }
    groups.set(key, g);
  }
  const topics = [...groups].map(([key, g]) => ({ topic: g.topic, weight: g.w, repos: reposWith.get(`t:${key}`) || 0 }))
    .sort((a, b) => b.repos - a.repos || b.weight - a.weight);
  return { channels, topics, langs, repos: ids.length };
}

/**
 * The topics and channels this reader keeps scrolling past, most skipped first:
 * what skipFactors lowers in the feed, with the counts behind it.
 * @returns {{ feature: string, shown: number, opened: number, factor: number }[]}
 */
export function skippedFeatures(seenIds, engagedIds, byId, { max = 0.75, minShown = 6 } = {}) {
  const ids = [...seenIds]; // an iterator (Map keys) would be used up by skipFactors
  const factors = skipFactors(ids, engagedIds, byId);
  if (!factors) return [];
  const shown = new Map();
  const opened = new Map();
  for (const id of ids) {
    const entry = byId.get(id);
    if (!entry) continue;
    for (const f of new Set(features(entry).filter(skippable))) {
      shown.set(f, (shown.get(f) || 0) + 1);
      if (engagedIds.has(id)) opened.set(f, (opened.get(f) || 0) + 1);
    }
  }
  return [...factors].filter(([f, x]) => x <= max && shown.get(f) >= minShown)
    .map(([feature, factor]) => ({ feature, factor, shown: shown.get(feature), opened: opened.get(feature) || 0 }))
    .sort((a, b) => a.factor - b.factor || b.shown - a.shown);
}
