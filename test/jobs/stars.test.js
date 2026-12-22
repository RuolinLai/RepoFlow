import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pagesToRead, pointsFromPages, thin, mergeHistory, MAX_PAGES, MAX_LISTED } from '../../jobs/stars.js';

test('few stars: every page is read', () => {
  assert.deepEqual(pagesToRead(42), [1]);
  assert.deepEqual(pagesToRead(100), [1]);
  assert.deepEqual(pagesToRead(101), [1, 2]);
  assert.deepEqual(pagesToRead(1000), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

test('many stars: MAX_PAGES pages, from the first to the last', () => {
  const pages = pagesToRead(25_000);
  assert.equal(pages.length, MAX_PAGES);
  assert.equal(pages[0], 1);
  assert.equal(pages.at(-1), 250);
  assert.deepEqual(pages, [...pages].sort((a, b) => a - b));
});

test('no stars, or more than GitHub lists: nothing to read', () => {
  assert.deepEqual(pagesToRead(0), []);
  assert.deepEqual(pagesToRead(undefined), []);
  assert.deepEqual(pagesToRead(MAX_LISTED + 1), []);
});

test('a stargazer page gives star numbers by day, the highest each day', () => {
  const points = pointsFromPages([
    { page: 1, starredAt: ['2026-12-01T10:00:00Z', '2026-12-01T12:00:00Z', '2026-12-03T08:00:00Z'] },
  ]);
  assert.deepEqual(points, [{ t: '2026-12-01', n: 2 }, { t: '2026-12-03', n: 3 }]);
});

test('later pages count on from where the earlier ones end', () => {
  const points = pointsFromPages([
    { page: 3, starredAt: ['2026-11-20T00:00:00Z'] },
    { page: 1, starredAt: ['2026-10-01T00:00:00Z'] },
  ]);
  assert.deepEqual(points, [{ t: '2026-10-01', n: 1 }, { t: '2026-11-20', n: 201 }]);
});

test('thin keeps the first and the last', () => {
  const points = Array.from({ length: 1000 }, (_, i) => ({ t: String(i).padStart(4, '0'), n: i }));
  const out = thin(points, 50);
  assert.equal(out.length, 50);
  assert.equal(out[0].n, 0);
  assert.equal(out.at(-1).n, 999);
  assert.equal(thin(points.slice(0, 10), 50).length, 10);
});

test('merge: by day, sorted, the later list wins on the same day', () => {
  const backfill = [{ t: '2026-12-01', n: 10 }, { t: '2026-12-20', n: 48 }];
  const daily = [{ t: '2026-12-20', n: 50 }];
  const today = [{ t: '2026-12-22', n: 55 }];
  assert.deepEqual(mergeHistory(backfill, daily, today), [
    { t: '2026-12-01', n: 10 }, { t: '2026-12-20', n: 50 }, { t: '2026-12-22', n: 55 },
  ]);
});

test('merge ignores missing lists and broken points', () => {
  assert.deepEqual(mergeHistory(undefined, [{ t: '2026-12-22', n: 5 }, { t: '', n: 1 }, { t: '2026-12-21' }]), [{ t: '2026-12-22', n: 5 }]);
});
