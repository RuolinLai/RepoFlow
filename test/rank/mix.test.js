import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seededRandom, features, interestProfile, similarity, weightedMerge, rankFeed, SIGNAL, similarRepos, topicIdf, signalWeight, SIGNAL_HALF_LIFE, diversify, skipFactors, skipMultiplier, interestSummary, skippedFeatures } from '../../src/rank/mix.js';

const e = (id, over = {}) => ({ id, score: 1, topics: [], lang: null, source: 'trending', ...over });

test('seededRandom repeats for the same seed and stays in [0, 1)', () => {
  const a = seededRandom(42), b = seededRandom(42), c = seededRandom(43);
  const xs = Array.from({ length: 5 }, a);
  assert.deepEqual(xs, Array.from({ length: 5 }, b));
  assert.notDeepEqual(xs, Array.from({ length: 5 }, c));
  assert.ok(xs.every(x => x >= 0 && x < 1));
});

test('features are topics, language and channels', () => {
  assert.deepEqual(features(e('a', { topics: ['CLI', 'rust'], lang: 'Rust', channels: ['cli'] })), ['t:cli', 't:rust', 'l:Rust', 'c:cli']);
  assert.deepEqual(features(e('a')), []);
});

test('similarity: cosine between the profile and a repo', () => {
  const byId = new Map([
    ['liked', e('liked', { topics: ['cli', 'terminal'], lang: 'Rust' })],
    ['saved', e('saved', { topics: ['cli'], lang: 'Go' })],
  ]);
  const p = interestProfile([{ id: 'liked', weight: 3 }, { id: 'saved', weight: 5 }, { id: 'gone', weight: 9 }], byId);
  assert.equal(p.weights.get('t:cli'), 8);
  assert.equal(p.weights.get('l:Go'), 2.5); // languages count half
  const cliRust = similarity(p, e('x', { topics: ['cli'], lang: 'Rust' }));
  const game = similarity(p, e('y', { topics: ['game'], lang: 'C#' }));
  assert.ok(cliRust > 0.5 && cliRust <= 1);
  assert.equal(game, 0);
  assert.equal(similarity(interestProfile([], byId), e('x', { topics: ['cli'] })), 0);
});

test('a matching language alone is not a perfect fit', () => {
  const byId = new Map([['liked', e('liked', { topics: ['android', 'ios', 'emulator'], lang: 'C++' })]]);
  const p = interestProfile([{ id: 'liked', weight: 1 }], byId);
  const onlyLang = similarity(p, e('a', { lang: 'C++' }));
  const android = similarity(p, e('b', { topics: ['android', 'kotlin', 'material', 'app', 'compose'], lang: 'Kotlin' }));
  assert.ok(android > onlyLang, `${android} > ${onlyLang}`);
});

test('weightedMerge gives each list its share, evenly spread, without repeats', () => {
  const a = Array.from({ length: 100 }, (_, i) => `a${i}`);
  const b = Array.from({ length: 100 }, (_, i) => `b${i}`);
  const c = Array.from({ length: 100 }, (_, i) => `c${i}`);
  const first10 = weightedMerge([{ items: a, weight: 6 }, { items: b, weight: 2 }, { items: c, weight: 2 }]).slice(0, 10);
  assert.equal(first10.filter(x => x[0] === 'a').length, 6);
  assert.equal(first10.filter(x => x[0] === 'b').length, 2);
  // the same id in two lists appears once; an empty list drops out
  assert.deepEqual(weightedMerge([{ items: ['x', 'y'], weight: 1 }, { items: ['x', 'z'], weight: 1 }, { items: [], weight: 5 }]).sort(), ['x', 'y', 'z']);
});

test('rankFeed shows every repo once, unseen before seen', () => {
  const entries = Array.from({ length: 30 }, (_, i) => e(`r${i}`, { score: i }));
  const seen = new Set(['r29', 'r28']);
  const order = rankFeed(entries, { seen, seed: 7 });
  assert.equal(order.length, 30);
  assert.equal(new Set(order).size, 30);
  assert.deepEqual(order.slice(-2).sort(), ['r28', 'r29']);
});

test('rankFeed brings back the repos seen longest ago first', () => {
  const entries = Array.from({ length: 30 }, (_, i) => e(`r${i}`, { score: i }));
  const seen = new Map([['r29', 300], ['r5', 100], ['r12', 200]]);
  assert.deepEqual(rankFeed(entries, { seen, seed: 7 }).slice(-3), ['r5', 'r12', 'r29']);
});

test('rankFeed puts the reader\'s interests first, and keeps some hot and random ones', () => {
  const entries = [
    ...Array.from({ length: 50 }, (_, i) => e(`cli${i}`, { topics: ['cli'], score: 0.1 })),
    ...Array.from({ length: 50 }, (_, i) => e(`game${i}`, { topics: ['game'], score: 5 })),
  ];
  const byId = new Map(entries.map(x => [x.id, x]));
  const profile = interestProfile([{ id: 'cli0', weight: 5 }], byId);
  const first20 = rankFeed(entries, { profile, seed: 3 }).slice(0, 20);
  const cli = first20.filter(id => id.startsWith('cli')).length;
  assert.ok(cli >= 12, `${cli} of 20 match the interest`);
  assert.ok(cli < 20, 'hot and explore still bring in other repos');
});

test('rankFeed without a profile mixes hot and random; the seed changes the random part only', () => {
  const entries = Array.from({ length: 40 }, (_, i) => e(`r${i}`, { score: i }));
  const a = rankFeed(entries, { seed: 1 });
  const b = rankFeed(entries, { seed: 2 });
  assert.equal(a[0], 'r39'); // the hottest leads
  assert.notDeepEqual(a, b);
});

test('picked channels alone are enough to start the interest list', () => {
  const entries = [
    ...Array.from({ length: 20 }, (_, i) => e(`game${i}`, { channels: ['games'], score: 0.1 })),
    ...Array.from({ length: 20 }, (_, i) => e(`ai${i}`, { channels: ['ai'], score: 5 })),
  ];
  const profile = interestProfile([], new Map(), ['games']);
  assert.equal(profile.weights.get('c:games'), SIGNAL.picked);
  assert.equal(similarity(profile, entries[25]), 0);
  const first10 = rankFeed(entries, { profile, seed: 3 }).slice(0, 10);
  assert.ok(first10.filter(id => id.startsWith('game')).length >= 5, first10.join());
});

test('similarRepos: alike ones first, unrelated ones left out', () => {
  const me = e('me', { topics: ['cli', 'git'], lang: 'Go', channels: ['cli'] });
  const entries = [
    me,
    e('twin', { topics: ['cli', 'git'], lang: 'Go', channels: ['cli'] }),
    e('close', { topics: ['cli', 'terminal'], lang: 'Go', channels: ['cli'] }),
    e('langOnly', { topics: ['web'], lang: 'Go' }),
    e('game', { topics: ['game'], lang: 'C#', channels: ['games'] }),
  ];
  assert.deepEqual(similarRepos(me, entries), ['twin', 'close']);
});

test('topicIdf: a rare shared topic weighs more than a common one; a small pool has none', () => {
  const pool = Array.from({ length: 200 }, (_, i) => e(`r${i}`, { topics: i < 100 ? ['ai'] : i < 103 ? ['qemu'] : [] }));
  const idf = topicIdf(pool);
  assert.ok(idf.get('t:qemu') > 1 && idf.get('t:ai') < 0.5, [...idf].join());
  assert.equal(topicIdf(pool.slice(0, 10)), null);

  // Liked one repo with both topics: the one sharing the rare topic ranks first.
  const liked = e('liked', { topics: ['ai', 'qemu'] });
  const p = interestProfile([{ id: 'liked', weight: 1 }], new Map([['liked', liked]]), [], idf);
  assert.ok(similarity(p, e('x', { topics: ['qemu'] })) > similarity(p, e('y', { topics: ['ai'] })));
});

test('signalWeight: newer signals weigh more, old ones keep a floor', () => {
  const now = Date.UTC(2026, 0, 1);
  const day = 864e5;
  assert.equal(signalWeight('saves', now, now), SIGNAL.saves);
  const half = signalWeight('saves', now - SIGNAL_HALF_LIFE * day, now);
  assert.ok(half < SIGNAL.saves && half > SIGNAL.saves / 2);
  const old = signalWeight('saves', 0, now);
  assert.ok(old > 0 && old < half);
  assert.equal(signalWeight('nope', now, now), 0);
});

test('diversify: one topic does not fill the head of the interest list', () => {
  const entries = [
    ...Array.from({ length: 10 }, (_, i) => e(`cli${i}`, { topics: ['cli'] })),
    ...Array.from({ length: 10 }, (_, i) => e(`git${i}`, { topics: ['git'] })),
  ];
  const byId = new Map(entries.map(x => [x.id, x]));
  const profile = interestProfile([{ id: 'cli0', weight: 3 }, { id: 'git0', weight: 2 }], byId);
  const ranked = entries.map(x => [x.id, similarity(profile, x)]).sort((a, b) => b[1] - a[1]);
  assert.ok(ranked.slice(0, 10).every(([id]) => id.startsWith('cli'))); // before: all cli
  const out = diversify(ranked, byId, profile);
  assert.equal(out.length, 20);
  assert.equal(new Set(out).size, 20);
  const git = out.slice(0, 10).filter(id => id.startsWith('git')).length;
  assert.ok(git >= 3, out.join());
  assert.equal(out[0], 'cli0');
});

test('similarRepos: the same language and channel without a shared topic is not similar', () => {
  const me = e('me', { topics: [], lang: 'TypeScript', channels: ['ai'] });
  const entries = [
    me,
    e('bare', { topics: [], lang: 'TypeScript', channels: ['ai'] }),
    e('other', { topics: ['mcp'], lang: 'TypeScript', channels: ['ai'] }),
  ];
  assert.deepEqual(similarRepos(me, entries), []);
  const withTopic = e('me2', { topics: ['mcp'], lang: 'TypeScript', channels: ['ai'] });
  assert.deepEqual(similarRepos(withTopic, [...entries, withTopic]), ['other']);
});

test('skipFactors: a topic seen often and never opened counts against its repos', () => {
  const entries = [
    ...Array.from({ length: 20 }, (_, i) => e(`crypto${i}`, { topics: ['crypto'] })),
    ...Array.from({ length: 20 }, (_, i) => e(`cli${i}`, { topics: ['cli'] })),
  ];
  const byId = new Map(entries.map(x => [x.id, x]));
  const seen = entries.map(x => x.id);
  const engaged = new Set(['cli0', 'cli1', 'cli2', 'cli3']); // opened 4 CLI tools, no crypto
  const f = skipFactors(seen, engaged, byId);
  assert.ok(f.get('t:crypto') < 0.6, String(f.get('t:crypto')));
  assert.equal(f.get('t:cli'), 1); // opened more than usual: no penalty (and no bonus)
  assert.ok(skipMultiplier(f, entries[0]) < 1);
  assert.equal(skipMultiplier(f, entries[25]), 1);
  // Too few cards seen, or nothing ever opened: no verdict.
  assert.equal(skipFactors(seen.slice(0, 10), engaged, byId), null);
  assert.equal(skipFactors(seen, new Set(), byId), null);
});

test('skipFactors: a couple of skips say little', () => {
  const entries = [
    ...Array.from({ length: 2 }, (_, i) => e(`rare${i}`, { topics: ['rare'] })),
    ...Array.from({ length: 40 }, (_, i) => e(`x${i}`, { topics: ['x'] })),
  ];
  const byId = new Map(entries.map(x => [x.id, x]));
  const engaged = new Set(Array.from({ length: 8 }, (_, i) => `x${i}`));
  const f = skipFactors(entries.map(x => x.id), engaged, byId);
  assert.ok(f.get('t:rare') > 0.65, String(f.get('t:rare')));
});

test('rankFeed: skipped topics move down the interest and hot lists', () => {
  const entries = [
    ...Array.from({ length: 30 }, (_, i) => e(`crypto${i}`, { topics: ['crypto', 'tools'], score: 5 })),
    ...Array.from({ length: 30 }, (_, i) => e(`cli${i}`, { topics: ['cli', 'tools'], score: 1 })),
  ];
  const byId = new Map(entries.map(x => [x.id, x]));
  const profile = interestProfile([{ id: 'cli0', weight: 1 }, { id: 'crypto0', weight: 1 }], byId);
  const skips = new Map([['t:crypto', 0.4]]);
  const without = rankFeed(entries, { profile, seed: 4 }).slice(0, 10);
  const withSkips = rankFeed(entries, { profile, seed: 4, skips }).slice(0, 10);
  const crypto = l => l.filter(id => id.startsWith('crypto')).length;
  assert.ok(crypto(withSkips) < crypto(without), `${crypto(withSkips)} < ${crypto(without)}`);
});

test('interestProfile: a repo with many topics does not outweigh one with a few', () => {
  const many = e('many', { topics: Array.from({ length: 20 }, (_, i) => `m${i}`) });
  const few = e('few', { topics: ['a', 'b', 'c', 'd'] });
  const p = interestProfile([{ id: 'many', weight: 1 }, { id: 'few', weight: 1 }], new Map([['many', many], ['few', few]]));
  const mass = prefix => [...p.weights].filter(([f]) => f.startsWith(prefix)).reduce((s, [, w]) => s + w * w, 0);
  const manyMass = [...p.weights].filter(([f]) => f.startsWith('t:m')).reduce((s, [, w]) => s + w * w, 0);
  const fewMass = ['t:a', 't:b', 't:c', 't:d'].reduce((s, f) => s + p.weights.get(f) ** 2, 0);
  assert.ok(manyMass <= fewMass * 1.3, `${manyMass} vs ${fewMass}`);
  assert.ok(mass('t:') > 0);
  // Up to TOPIC_REF topics nothing changes.
  assert.equal(p.weights.get('t:a'), 1);
});

test('skipMultiplier: one skipped topic among many seen, liked ones does not sink a repo', () => {
  const factors = new Map([['t:crypto', 0.4], ['t:cli', 1], ['t:rust', 1], ['t:terminal', 1]]);
  const mostlyLiked = e('x', { topics: ['crypto', 'cli', 'rust', 'terminal'] });
  const onlyCrypto = e('y', { topics: ['crypto', 'never-seen-1', 'never-seen-2'] });
  assert.ok(skipMultiplier(factors, mostlyLiked) > 0.8);
  assert.equal(skipMultiplier(factors, onlyCrypto), 0.4); // unseen topics say nothing
  assert.equal(skipMultiplier(factors, e('z', { topics: ['other'] })), 1);
});

test('interestSummary: channel shares add up, picks are marked, plural topics fold, one-repo topics go last', () => {
  const byId = new Map([
    ['a', e('a', { topics: ['llm', 'rare-thing'], lang: 'Rust', channels: ['ai'] })],
    ['b', e('b', { topics: ['llms', 'cli'], lang: 'Go', channels: ['ai', 'cli'] })],
    ['c', e('c', { topics: ['llm'], lang: 'Rust', channels: ['ai'] })],
  ]);
  const s = interestSummary(['a', 'b', 'c'].map(id => ({ id, weight: 3 })), byId, ['games']);
  assert.ok(Math.abs(s.channels.reduce((x, c) => x + c.share, 0) - 1) < 1e-9);
  assert.equal(s.channels.find(c => c.id === 'games').picked, true);
  assert.equal(s.channels.find(c => c.id === 'ai').repos, 3);
  assert.equal(s.topics[0].topic, 'llm');
  assert.equal(s.topics[0].repos, 3);
  assert.equal(s.topics.filter(t => /^llms?$/.test(t.topic)).length, 1);
  assert.equal(s.langs[0].lang, 'Rust');
  assert.equal(s.repos, 3);
});

test('skippedFeatures: the often seen, never opened ones, with their counts', () => {
  const entries = [
    ...Array.from({ length: 20 }, (_, i) => e(`crypto${i}`, { topics: ['crypto'] })),
    ...Array.from({ length: 20 }, (_, i) => e(`cli${i}`, { topics: ['cli'] })),
  ];
  const byId = new Map(entries.map(x => [x.id, x]));
  const out = skippedFeatures(new Map(entries.map(x => [x.id, 0])).keys(), new Set(['cli0', 'cli1', 'cli2', 'cli3']), byId); // Map keys, as the profile page passes them
  assert.deepEqual(out.map(x => x.feature), ['t:crypto']);
  assert.equal(out[0].shown, 20);
  assert.equal(out[0].opened, 0);
});
