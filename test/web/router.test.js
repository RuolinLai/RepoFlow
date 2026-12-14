import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRoute, repoHref } from '../../src/web/router.js';
import { relativeTime } from '../../src/web/i18n.js';

test('routes', () => {
  assert.deepEqual(parseRoute(''), { name: 'home' });
  assert.deepEqual(parseRoute('#/'), { name: 'home' });
  assert.deepEqual(parseRoute('#/repo/me__app'), { name: 'repo', id: 'me__app' });
  assert.deepEqual(parseRoute('#/repo/Me__App/'), { name: 'repo', id: 'me__app' });
  assert.deepEqual(parseRoute('#/nope/x'), { name: 'home' });
  assert.deepEqual(parseRoute('#/saved'), { name: 'saved' });
  assert.deepEqual(parseRoute('#/saved/'), { name: 'saved' });
  assert.deepEqual(parseRoute(repoHref('a.b__c-d')), { name: 'repo', id: 'a.b__c-d' });
});

test('relative time', () => {
  const now = Date.parse('2026-12-13T12:00:00Z');
  assert.equal(relativeTime('2026-12-10T12:00:00Z', now, 'en'), '3 days ago');
  assert.equal(relativeTime('2026-12-10T12:00:00Z', now, 'zh'), '3天前');
  assert.equal(relativeTime('2026-12-12T12:00:00Z', now, 'en'), 'yesterday');
  assert.equal(relativeTime('2025-11-01T00:00:00Z', now, 'en'), 'last year');
});
