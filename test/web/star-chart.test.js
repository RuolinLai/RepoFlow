import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chartPoints, starGrowth, niceTicks } from '../../src/web/star-chart.js';

const h = (...pairs) => pairs.map(([t, n]) => ({ t, n }));

test('no line from fewer than two good points', () => {
  assert.equal(chartPoints(undefined), null);
  assert.equal(chartPoints(h(['2026-12-22', 5])), null);
  assert.equal(chartPoints([{ t: '2026-12-21', n: 3 }, { t: 'not a day', n: 4 }]), null);
});

test('points come out oldest first', () => {
  assert.deepEqual(chartPoints(h(['2026-12-22', 9], ['2026-12-01', 2])).map(p => p.n), [2, 9]);
});

test('growth over the last N days, from the last point on or before that day', () => {
  const points = h(['2026-11-01', 100], ['2026-11-20', 300], ['2026-11-25', 350], ['2026-12-22', 1000]);
  assert.equal(starGrowth(points, 30), 700); // from 11-20 (11-22 has no point; the one before it counts)
  assert.equal(starGrowth(points, 7), 650);
});

test('no growth figure when the history is shorter than that', () => {
  assert.equal(starGrowth(h(['2026-12-20', 10], ['2026-12-22', 15]), 7), null);
});

test('round ticks that cover the range', () => {
  assert.deepEqual(niceTicks(0, 1234), { ticks: [0, 500, 1000, 1500], lo: 0, hi: 1500 });
  const z = niceTicks(80_100, 83_500);
  assert.ok(z.lo <= 80_100 && z.hi >= 83_500);
  assert.deepEqual(niceTicks(7, 7).ticks.length > 1, true);
});
