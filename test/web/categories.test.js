import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categoriesOf, inCategory } from '../../src/web/categories.js';

test('topics put a repo in channels, also as parts of a topic', () => {
  assert.deepEqual(categoriesOf({ name: 'x', topics: ['ai-agents', 'cli'] }), ['ai', 'cli']);
  assert.deepEqual(categoriesOf({ name: 'x', topics: ['jetpack-compose'] }), ['mobile']);
  assert.deepEqual(categoriesOf({ name: 'x', topics: ['reverse-engineering'] }), ['security']);
});

test('language alone can decide', () => {
  assert.deepEqual(categoriesOf({ name: 'x', language: 'Kotlin' }), ['mobile']);
});

test('words in the name and summary, whole words only', () => {
  assert.deepEqual(categoriesOf({ name: 'detail-viewer', summary: { original: 'A tool to retail things' } }), []);
  assert.deepEqual(categoriesOf({ name: 'my-ai-helper' }), ['ai']);
  assert.deepEqual(categoriesOf({ name: 'x', summary: { zh: '一个终端里的贪吃蛇游戏' } }), ['cli', 'games']);
  assert.deepEqual(categoriesOf({ name: 'x', description: 'A Minecraft server' }), ['games']);
});

test('no channel means everything', () => {
  assert.equal(inCategory({ name: 'x' }, null), true);
  assert.equal(inCategory({ name: 'x' }, 'ai'), false);
});
