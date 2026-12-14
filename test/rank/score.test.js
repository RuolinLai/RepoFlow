import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decay, repoScore, SCORE } from '../../src/rank/score.js';

const DAY = 864e5;
const now = Date.parse('2026-12-14');

test('decay halves every half-life', () => {
  assert.equal(decay(0, 30), 1);
  assert.equal(decay(30, 30), 0.5);
  assert.equal(decay(60, 30), 0.25);
  assert.equal(decay(-5, 30), 1); // a clock slightly ahead never gives more than 1
});

test('a new repo gets the new boost, which fades in a few weeks', () => {
  const fresh = repoScore({ stars: 0, addedAt: now }, [], now);
  const week = repoScore({ stars: 0, addedAt: now - 7 * DAY }, [], now);
  assert.equal(fresh, SCORE.newBoost);
  assert.equal(week, SCORE.newBoost / 2);
});

test('a save counts more than a like, and both fade', () => {
  const old = { stars: 0, addedAt: now - 365 * DAY };
  const like = repoScore(old, [{ kind: 'likes', at: now }], now);
  const save = repoScore(old, [{ kind: 'saves', at: now }], now);
  const oldLike = repoScore(old, [{ kind: 'likes', at: now - 30 * DAY }], now);
  assert.ok(save > like);
  assert.ok(Math.abs(oldLike - like / 2) < 0.01);
});

test('stars only give a small base: a fresh repo beats an old famous one with no reactions', () => {
  const famous = repoScore({ stars: 200000, addedAt: now - 90 * DAY }, [], now);
  const fresh = repoScore({ stars: 40, addedAt: now }, [], now);
  assert.ok(fresh > famous);
  // ...but one recent save puts the famous one back on top
  assert.ok(repoScore({ stars: 200000, addedAt: now - 90 * DAY }, [{ kind: 'saves', at: now }], now) > fresh);
});

test('unknown reaction kinds count nothing', () => {
  const r = { stars: 0, addedAt: now - 365 * DAY };
  assert.equal(repoScore(r, [{ kind: 'views', at: now }], now), repoScore(r, [], now));
});
