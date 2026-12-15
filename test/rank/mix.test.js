import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seededRandom, features, interestProfile, similarity, weightedMerge, rankFeed, topInterests, SIGNAL, similarRepos, explainInterest } from '../../src/rank/mix.js';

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

test('topInterests sorts channels, topics and languages by weight', () => {
  const byId = new Map([
    ['a', e('a', { topics: ['cli', 'rust'], lang: 'Rust', channels: ['cli'] })],
    ['b', e('b', { topics: ['rust'], lang: 'Rust', channels: ['cli', 'tools'] })],
  ]);
  const top = topInterests(interestProfile([{ id: 'a', weight: 1 }, { id: 'b', weight: 3 }], byId, ['games']));
  assert.deepEqual(top.channels.map(([c]) => c), ['games', 'cli', 'tools']);
  assert.deepEqual(top.topics, [['rust', 4], ['cli', 1]]);
  assert.deepEqual(top.langs, [['Rust', 2]]);
});

test('rankFeed can say which list each repo came from', () => {
  const entries = Array.from({ length: 20 }, (_, i) => e(`r${i}`, { score: i }));
  const from = new Map();
  const order = rankFeed(entries, { seed: 2, from });
  assert.equal(from.size, 20);
  assert.equal(from.get(order[0]), 'hot'); // no interests yet: hot goes first
  assert.ok([...from.values()].every(k => k === 'hot' || k === 'explore'));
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

test('explainInterest names the most alike repo, else a picked channel, else a topic', () => {
  const byId = new Map([
    ['aider', e('aider', { topics: ['ai', 'cli', 'llm'], lang: 'Python', channels: ['ai', 'cli'] })],
    ['doom', e('doom', { topics: ['game'], lang: 'C', channels: ['games'] })],
  ]);
  const signals = [{ id: 'aider', weight: 3, kind: 'likes' }, { id: 'doom', weight: 1, kind: 'opened' }];
  const llmTool = e('x', { topics: ['llm', 'cli'], lang: 'Python', channels: ['ai', 'cli'] });
  assert.deepEqual(explainInterest(llmTool, signals, byId), { type: 'repo', id: 'aider', kind: 'likes' });
  const securityTool = e('y', { topics: ['pentest'], lang: 'Rust', channels: ['security'] });
  assert.deepEqual(explainInterest(securityTool, signals, byId, ['security']), { type: 'channel', id: 'security' });
  const profile = interestProfile(signals, byId);
  const llmApp = e('z', { topics: ['llm', 'desktop'], lang: 'Swift', channels: ['desktop'] });
  assert.deepEqual(explainInterest(llmApp, signals, byId, [], profile), { type: 'topic', topic: 'llm' });
  assert.equal(explainInterest(e('w', { topics: ['web'] }), signals, byId, [], profile), null);
});
