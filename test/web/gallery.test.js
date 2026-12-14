import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chooseLayout } from '../../src/web/gallery.js';

const wide = n => Array.from({ length: n }, () => ({ ratio: 16 / 9 }));
const tall = n => Array.from({ length: n }, () => ({ ratio: 9 / 19.5 }));

test('layout by count', () => {
  assert.equal(chooseLayout([]).kind, 'none');
  assert.deepEqual(chooseLayout(wide(1)), { kind: 'one', show: 1, more: 0 });
  assert.deepEqual(chooseLayout(wide(2)), { kind: 'row', show: 2, more: 0 });
  const m = chooseLayout(wide(3));
  assert.equal(m.kind, 'mosaic');
  assert.equal(m.more, 0);
  assert.deepEqual([chooseLayout(wide(8)).show, chooseLayout(wide(8)).more], [3, 5]);
});

test('the mosaic takes the large picture\'s shape, so it is not cropped', () => {
  const m = chooseLayout([{ ratio: 2 }, { ratio: 1.5 }, { ratio: 1.5 }]);
  assert.equal(m.ratio, 3);
  // ...within limits: a panorama does not turn the block into a strip.
  assert.equal(chooseLayout([{ ratio: 4 }, { ratio: 2 }, { ratio: 2 }]).ratio, 3.2);
});

test('mostly phone screenshots: one row of up to four', () => {
  assert.deepEqual(chooseLayout(tall(3)), { kind: 'row', show: 3, more: 0 });
  assert.deepEqual(chooseLayout(tall(6)), { kind: 'row', show: 4, more: 2 });
  // One wide picture among tall ones does not change the rule.
  assert.equal(chooseLayout([...tall(3), ...wide(1)]).kind, 'row');
});
