import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layoutMasonry, columnCount } from '../../src/web/masonry.js';

test('each card goes to the shortest column', () => {
  // 3 columns, width 100, gap 10
  const { positions, height } = layoutMasonry([100, 50, 80, 30, 40], 3, 100, 10);
  assert.deepEqual(positions.map(p => p.column), [0, 1, 2, 1, 2]);
  // card 4 (30) under card 2 (50): y = 50 + 10
  assert.deepEqual(positions[3], { x: 110, y: 60, column: 1 });
  // card 5 (40): col heights are 110, 100, 90 -> column 2
  assert.deepEqual(positions[4], { x: 220, y: 90, column: 2 });
  assert.equal(height, 130); // column 2: 80 + 10 + 40
});

test('a placed card keeps its column when a card above it grows', () => {
  const first = layoutMasonry([100, 50, 80], 3, 100, 10);
  // card 2 (50 -> 200) is now the tallest; card 4 is new
  const again = layoutMasonry([100, 200, 80, 30], 3, 100, 10, first.positions.map(p => p.column));
  assert.deepEqual(again.positions.map(p => p.column), [0, 1, 2, 2]);
  // a pin outside the columns (window got narrower) is ignored
  assert.deepEqual(layoutMasonry([10, 10], 1, 100, 0, [0, 2]).positions.map(p => p.column), [0, 0]);
});

test('ties go to the leftmost column', () => {
  const { positions } = layoutMasonry([50, 50, 50, 50], 2, 100, 0);
  assert.deepEqual(positions.map(p => p.column), [0, 1, 0, 1]);
});

test('empty and single column', () => {
  assert.deepEqual(layoutMasonry([], 4, 100, 10), { positions: [], height: 0 });
  const one = layoutMasonry([10, 20], 1, 300, 5);
  assert.deepEqual(one.positions.map(p => p.y), [0, 15]);
  assert.equal(one.height, 35);
});

test('column count grows with the window', () => {
  assert.deepEqual([400, 700, 1000, 1300, 1800].map(columnCount), [1, 2, 3, 4, 5]);
});
