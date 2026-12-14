import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLASSIC_QUERIES, classicPlan, pagesFor, interleave } from '../../jobs/sources.js';

test('classicPlan reads page 1 of every query before any page 2', () => {
  const plan = [...classicPlan(['a', 'b'], 3)];
  assert.deepEqual(plan.map(p => `${p.q}${p.page}`), ['a1', 'b1', 'a2', 'b2', 'a3', 'b3']);
  assert.equal([...classicPlan()].length, CLASSIC_QUERIES.length * 10);
});

test('every classic query asks for stars and recent activity', () => {
  for (const q of CLASSIC_QUERIES) {
    assert.match(q, /stars:>\d+/);
    assert.match(q, /pushed:>\d{4}-\d{2}-\d{2}/);
  }
});

test('interleave takes one from each list in turn', () => {
  assert.deepEqual(interleave([['a1', 'a2', 'a3'], ['b1'], [], ['c1', 'c2']]), ['a1', 'b1', 'c1', 'a2', 'c2', 'a3']);
  assert.deepEqual(interleave([]), []);
});

test('pagesFor', () => {
  assert.deepEqual(pagesFor(0), []);
  assert.deepEqual(pagesFor(60), [1]);
  assert.deepEqual(pagesFor(450), [1, 2, 3, 4, 5]);
  assert.deepEqual(pagesFor(300, { first: 4 }), [4, 5, 6]);
  // never past page 10 (GitHub's 1000-result limit), shifted back instead
  assert.deepEqual(pagesFor(300, { first: 9 }), [8, 9, 10]);
  assert.deepEqual(pagesFor(5000), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});
