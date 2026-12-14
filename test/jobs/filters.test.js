import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rejectRepo, rejectOwner, rejectContent, capPerOwner, repoId } from '../../jobs/filters.js';

const repo = (over = {}) => ({ name: 'tool', description: 'A tool', fork: false, archived: false, disabled: false, owner: { login: 'a' }, ...over });

test('rejectRepo', () => {
  assert.equal(rejectRepo(repo()), null);
  assert.equal(rejectRepo(repo({ fork: true })), 'fork');
  assert.equal(rejectRepo(repo({ archived: true })), 'archived');
  assert.equal(rejectRepo(repo({ name: 'Photoshop-Crack-2026' })), 'spam name');
  assert.equal(rejectRepo(repo({ description: 'Free Robux generator' })), 'spam name');
  assert.equal(rejectRepo(repo({ name: 'QuickLook-Enhanced' })), 'copycat name');
  assert.equal(rejectRepo(repo({ name: '.github' })), 'profile repo');
  assert.equal(rejectRepo(repo({ name: 'A', owner: { login: 'a' } })), 'profile repo');
  assert.equal(rejectRepo(repo({ name: 'enhanced-search' })), null);
});

test('rejectOwner by account age', () => {
  const now = Date.parse('2026-12-13');
  assert.equal(rejectOwner({ created_at: '2020-01-01T00:00:00Z' }, now), null);
  assert.match(rejectOwner({ created_at: '2026-12-01T00:00:00Z' }, now), /^account 12 days old/);
  assert.equal(rejectOwner(null), 'owner not found');
});

test('rejectContent: rising projects need more', () => {
  const ok = { readmeLength: 3000, summarySource: 'readme', hasCover: true, tocLength: 5 };
  assert.equal(rejectContent(ok, 'rising'), null);
  assert.equal(rejectContent({ ...ok, readmeLength: 100 }, 'trending'), 'readme too short');
  assert.equal(rejectContent({ ...ok, readmeLength: 800 }, 'trending'), null);
  assert.match(rejectContent({ ...ok, readmeLength: 800 }, 'rising'), /not detailed/);
  assert.match(rejectContent({ ...ok, hasCover: false, tocLength: 1 }, 'rising'), /no screenshot/);
  assert.equal(rejectContent({ ...ok, summarySource: 'none' }, 'trending'), 'no summary');
});

test('capPerOwner keeps the first repo of each owner', () => {
  const list = ['a', 'b', 'A', 'c', 'b'].map((login, i) => ({ id: i, owner: { login } }));
  assert.deepEqual(capPerOwner(list).map(r => r.id), [0, 1, 3]);
});

test('repoId', () => {
  assert.equal(repoId('LocalSend/LocalSend'), 'localsend__localsend');
});
