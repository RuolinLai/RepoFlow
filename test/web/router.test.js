import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRoute, repoHref, categoryHref, searchHref, meHref } from '../../src/web/router.js';
import { relativeTime } from '../../src/web/i18n.js';

test('routes', () => {
  const home = { name: 'home', category: null, level: null };
  assert.deepEqual(parseRoute(''), home);
  assert.deepEqual(parseRoute('#/'), home);
  assert.deepEqual(parseRoute('#/nope/x'), home);
  assert.deepEqual(parseRoute('#/repo/me__app'), { name: 'repo', id: 'me__app' });
  assert.deepEqual(parseRoute('#/repo/Me__App/'), { name: 'repo', id: 'me__app' });
  assert.deepEqual(parseRoute(repoHref('a.b__c-d')), { name: 'repo', id: 'a.b__c-d' });
  assert.deepEqual(parseRoute(categoryHref('ai')), { name: 'home', category: 'ai', level: null });
  assert.deepEqual(parseRoute(categoryHref('ai', 'download')), { name: 'home', category: 'ai', level: 'download' });
  assert.deepEqual(parseRoute(categoryHref(null, 'read')), { name: 'home', category: null, level: 'read' });
  assert.deepEqual(parseRoute('#/?level=nonsense'), home);
  assert.deepEqual(parseRoute(categoryHref(null)), home);
  assert.deepEqual(parseRoute(searchHref(' 贪吃蛇 game ')), { name: 'search', q: '贪吃蛇 game' });
  assert.deepEqual(parseRoute('#/search'), { name: 'search', q: '' });
  assert.deepEqual(parseRoute(meHref('saves')), { name: 'me', tab: 'saves' });
  assert.deepEqual(parseRoute(meHref('likes')), { name: 'me', tab: 'likes' });
  assert.deepEqual(parseRoute(meHref('history')), { name: 'me', tab: 'history' });
  assert.deepEqual(parseRoute('#/stats'), { name: 'interests' });
  assert.deepEqual(parseRoute('#/interests'), { name: 'interests' });
  assert.deepEqual(parseRoute('#/saved'), { name: 'me', tab: 'saves' });
});

test('relative time', () => {
  const now = Date.parse('2026-12-13T12:00:00Z');
  assert.equal(relativeTime('2026-12-10T12:00:00Z', now, 'en'), '3 days ago');
  assert.equal(relativeTime('2026-12-10T12:00:00Z', now, 'zh'), '3天前');
  assert.equal(relativeTime('2026-12-12T12:00:00Z', now, 'en'), 'yesterday');
  assert.equal(relativeTime('2025-11-01T00:00:00Z', now, 'en'), 'last year');
});
