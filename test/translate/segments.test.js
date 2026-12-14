import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { collectSegments, translateSegments } from '../../src/translate/segments.js';

const dom = html => {
  const { document } = new JSDOM('').window;
  const root = document.createElement('div');
  root.innerHTML = html;
  return root;
};

test('plain paragraphs are one piece; links and code stay in place', () => {
  const root = dom(`<p>A <strong>fast</strong> note app.</p>
<p>Run <code>npm start</code> then open <a href="https://x">the app</a> now.</p>
<details class="code-fold"><summary>js · 4</summary><pre><code>const a = "do not translate";</code></pre></details>`);
  const segs = collectSegments(root, 'zh');
  assert.deepEqual(segs.map(s => s.text), ['A fast note app.', 'Run', 'then open', 'the app', 'now.']);

  segs.forEach(s => s.apply(`[${s.text}]`));
  assert.equal(root.querySelector('p').textContent, '[A fast note app.]');
  const p2 = root.querySelectorAll('p')[1];
  assert.equal(p2.querySelector('code').textContent, 'npm start');
  assert.equal(p2.querySelector('a').getAttribute('href'), 'https://x');
  assert.equal(p2.textContent, '[Run] npm start [then open] [the app] [now.]');
  assert.equal(root.querySelector('pre').textContent, 'const a = "do not translate";');
});

test('list items with nested lists, and text already in the target language', () => {
  const root = dom('<ul><li>Parent item<ul><li>Child item</li></ul></li><li>已经是中文了</li><li>v1.2.3 →</li></ul>');
  assert.deepEqual(collectSegments(root, 'zh').map(s => s.text), ['Parent item', 'Child item', 'v1.2.3 →']);
  const segs = collectSegments(root, 'zh');
  segs[0].apply('父项');
  assert.equal(root.querySelector('li').firstChild.nodeValue, '父项');
  assert.ok(root.querySelector('li ul'), 'nested list kept');
});

test('translateSegments stops at the character limit and on errors', async () => {
  const segs = ['aaaa', 'bbbb', 'cccc'].map(text => ({ text, out: null, apply(t) { this.out = t; } }));
  const r = await translateSegments(segs, async s => s.toUpperCase(), { maxChars: 9, concurrency: 1 });
  assert.equal(r.done, 2);
  assert.equal(r.stopped, 'limit');
  assert.deepEqual(segs.map(s => s.out), ['AAAA', 'BBBB', null]);

  const boom = new Error('quota');
  let n = 0;
  const r2 = await translateSegments(segs, async () => { if (++n === 2) throw boom; return 'x'; }, { concurrency: 1 });
  assert.equal(r2.stopped, boom);
  assert.equal(r2.done, 1);
});
