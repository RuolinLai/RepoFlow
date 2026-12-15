import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { renderReadme, resolveLink } from '../../src/reader/render.js';
import { buildToc } from '../../src/extract/toc.js';

const { window } = new JSDOM('');
const ctx = { owner: 'me', repo: 'app', branch: 'main' };
const render = md => renderReadme(md, ctx, { window });

test('badges go, pictures stay with full urls', () => {
  const { root } = render(`[![CI](https://img.shields.io/badge/ci-passing-green)](https://ci) ![stars](https://img.shields.io/github/stars/me/app)

![Screenshot](docs/shot.png)`);
  const imgs = [...root.querySelectorAll('img')];
  assert.deepEqual(imgs.map(i => i.src), ['https://raw.githubusercontent.com/me/app/main/docs/shot.png']);
  // The paragraph that held only badges is gone too.
  assert.equal(root.querySelectorAll('p').length, 1);
});

test('dark-mode copies and <picture> collapse to one light image', () => {
  const { root } = render(`<picture><source media="(prefers-color-scheme: dark)" srcset="dark.png"><img src="light.png"></picture>

![x](night.png#gh-dark-mode-only)`);
  assert.deepEqual([...root.querySelectorAll('img')].map(i => i.getAttribute('src')),
    ['https://raw.githubusercontent.com/me/app/main/light.png']);
  assert.equal(root.querySelector('picture'), null);
});

test('scripts, styles and event handlers are removed', () => {
  const { root } = render('<script>alert(1)</script><img src="a.png" onerror="alert(2)"><p style="color:red">hi</p><a href="javascript:alert(3)">x</a>');
  assert.equal(root.querySelector('script'), null);
  assert.equal(root.querySelector('img').getAttribute('onerror'), null);
  assert.equal(root.querySelector('p').getAttribute('style'), null);
  assert.equal(root.querySelector('a')?.getAttribute('href') ?? null, null);
});

test('heading ids match the table of contents, title and own TOC removed', () => {
  const md = `# My App

## Table of Contents
- [Install](#install)
- [Usage](#usage)

## Install
### Install
## Usage
See [install](#install-1).`;
  const { root } = render(md);
  assert.equal(root.querySelector('h1'), null);
  assert.deepEqual([...root.querySelectorAll('h2, h3')].map(h => h.id), ['h-install', 'h-install-1', 'h-usage']);
  assert.ok(!root.textContent.includes('Table of Contents'));
  // Every TOC entry points at a heading that exists.
  for (const item of buildToc(md)) assert.ok(root.querySelector(`#h-${item.id}`), item.id);
  // An in-page link is handled by the reader, not by the router.
  const a = root.querySelector('a[data-anchor]');
  assert.equal(a.dataset.anchor, 'h-install-1');
  assert.equal(a.getAttribute('href'), '#');
});

test('long code blocks are folded, short ones stay open', () => {
  const { root } = render('```bash\nnpm install app\n```\n\n```js\na\nb\nc\nd\n```');
  const boxes = [...root.querySelectorAll('details.code-fold')];
  assert.equal(boxes.length, 2);
  assert.equal(boxes[0].open, true);
  assert.equal(boxes[1].open, false);
  assert.equal(boxes[1].querySelector('summary').textContent, 'js · 4');
});

test('gallery keeps pictures and drops logos and small icons', () => {
  const { gallery } = render(`<img src="logo.png" width="120">
![logo](assets/logo.png)
![Screenshot](assets/screen.png)
![QR code](qr.png)`);
  assert.deepEqual(gallery.map(g => g.url), ['https://raw.githubusercontent.com/me/app/main/assets/screen.png']);
});

test('resolveLink', () => {
  assert.deepEqual(resolveLink('#Getting-Started', ctx), { type: 'anchor', id: 'h-getting-started' });
  assert.deepEqual(resolveLink('#user-content-faq', ctx), { type: 'anchor', id: 'h-faq' });
  assert.deepEqual(resolveLink('#%E5%AE%89%E8%A3%85', ctx), { type: 'anchor', id: 'h-安装' });
  assert.deepEqual(resolveLink('docs/guide.md#setup', ctx), { type: 'external', url: 'https://github.com/me/app/blob/main/docs/guide.md#setup' });
  assert.deepEqual(resolveLink('../LICENSE', { ...ctx, readmePath: 'docs/README.md' }), { type: 'external', url: 'https://github.com/me/app/blob/main/LICENSE' });
  assert.deepEqual(resolveLink('https://x.com', ctx), { type: 'external', url: 'https://x.com' });
  assert.equal(resolveLink('javascript:alert(1)', ctx), null);
});

test('a sponsor ad above the first heading goes; the intro after it stays', () => {
  const { root } = render(`<div align="center">
<sup>Special thanks to:</sup>
<a href="https://ad.example"><img src="ad.png"><b>Check out our product!</b></a>
</div>

A simple app.

## Use

Special thanks to everyone.`);
  assert.ok(!root.textContent.includes('Check out our product'));
  assert.ok(root.textContent.includes('A simple app.'));
  assert.ok(root.textContent.includes('Special thanks to everyone.'));
});

test('videos keep controls and load only their first frame', () => {
  const { root } = render('<video src="demo.mp4" width="1920"></video>');
  const v = root.querySelector('video');
  assert.equal(v.getAttribute('src'), 'https://raw.githubusercontent.com/me/app/main/demo.mp4');
  assert.equal(v.preload, 'metadata');
  assert.ok(v.controls);
  assert.equal(v.getAttribute('width'), null);
});
