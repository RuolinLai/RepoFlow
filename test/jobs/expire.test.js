import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expiredIds, KEEP_DAYS } from '../../jobs/expire.js';

const DAY = 864e5;
const now = Date.parse('2026-12-16');
const repo = (id, source, days) => ({ id, source, addedAt: now - days * DAY });

test('trending and rising repos go after KEEP_DAYS days', () => {
  const repos = [repo('t-old', 'trending', 31), repo('r-old', 'rising', 45), repo('t-new', 'trending', 29), repo('r-new', 'rising', 1)];
  assert.deepEqual(expiredIds(repos, new Set(), now), ['t-old', 'r-old']);
});

test('exactly KEEP_DAYS days is still kept', () => {
  assert.deepEqual(expiredIds([repo('a', 'trending', KEEP_DAYS)], new Set(), now), []);
});

test('classic and search repos never go', () => {
  const repos = [repo('c', 'classic', 400), repo('s', 'search', 400)];
  assert.deepEqual(expiredIds(repos, new Set(), now), []);
});

test('a missing source counts as trending, like the feed index', () => {
  assert.deepEqual(expiredIds([{ id: 'x', addedAt: now - 40 * DAY }], new Set(), now), ['x']);
});

test('a like or save keeps a repo', () => {
  const repos = [repo('liked', 'trending', 90), repo('saved', 'rising', 90), repo('none', 'rising', 90)];
  const reacted = new Map([['liked', [{ kind: 'likes' }]], ['saved', [{ kind: 'saves' }]]]);
  assert.deepEqual(expiredIds(repos, reacted, now), ['none']);
});

test('keepDays can be changed', () => {
  const repos = [repo('a', 'trending', 10), repo('b', 'trending', 20)];
  assert.deepEqual(expiredIds(repos, new Set(), now, 14), ['b']);
});
