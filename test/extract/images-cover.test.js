import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractImages, resolveUrl } from '../../src/extract/images.js';
import { chooseCover, firstCover, coverSizeOk } from '../../src/extract/cover.js';
import { imageSize } from '../../src/extract/image-size.js';

const ctx = { owner: 'me', repo: 'app', branch: 'main' };
const RAW = 'https://raw.githubusercontent.com/me/app/main/';

test('finds markdown, reference and html images, drops badges', () => {
  const md = `[![CI](https://img.shields.io/badge/x.svg)](y)
<img src="./docs/logo.png" width="100" alt="logo">
![Screenshot](assets/screenshot.png "main window")
![demo][d]
\`\`\`
![not real](inside-code.png)
\`\`\`
[d]: https://github.com/me/app/blob/main/demo.gif
![again](assets/screenshot.png)
<img src='https://example.com/icon.svg'>`;
  const imgs = extractImages(md, ctx);
  assert.deepEqual(imgs.map(i => i.url), [RAW + 'docs/logo.png', RAW + 'assets/screenshot.png', RAW + 'demo.gif']);
  assert.equal(imgs[0].declaredWidth, 100);
  assert.equal(imgs[1].alt, 'Screenshot');
});

test('resolves relative paths from the README folder', () => {
  assert.equal(resolveUrl('../img/a.png', RAW, 'docs/'), RAW + 'img/a.png');
  assert.equal(resolveUrl('/img/a.png', RAW, 'docs/'), RAW + 'img/a.png');
  assert.equal(resolveUrl('//cdn.x.com/a.png', RAW), 'https://cdn.x.com/a.png');
  assert.equal(resolveUrl('mailto:a@b.c', RAW), null);
});

test('prefers a screenshot over a bigger logo', async () => {
  const sizes = {
    [RAW + 'logo.png']: { w: 1200, h: 800 },
    [RAW + 'screenshot.png']: { w: 900, h: 600 },
  };
  const imgs = extractImages('![](logo.png)\n![](screenshot.png)', ctx);
  const cover = await chooseCover(imgs, async url => sizes[url]);
  assert.equal(cover.url, RAW + 'screenshot.png');
  assert.equal(cover.aspectRatio, 1.5);
});

test('rejects small, banner-shaped, QR and unmeasurable images', async () => {
  const sizes = {
    [RAW + 'small.png']: { w: 200, h: 150 },
    [RAW + 'wide.png']: { w: 2000, h: 300 },
    [RAW + 'wechat-qr.png']: { w: 800, h: 800 },
    [RAW + 'video.mp4']: null,
  };
  const imgs = extractImages(Object.keys(sizes).map(u => `![](${u})`).join('\n'), ctx);
  assert.equal(await chooseCover(imgs, async url => sizes[url]), null);
});

test('benchmark charts lose to screenshots and alone get the template', async () => {
  const sizes = { [RAW + 'benchmark-chart.png']: { w: 1600, h: 1000 }, [RAW + 'app.png']: { w: 900, h: 600 } };
  const both = extractImages('![](benchmark-chart.png)\n![](app.png)', ctx);
  assert.equal((await chooseCover(both, async url => sizes[url])).url, RAW + 'app.png');
  const chartOnly = extractImages('![Performance comparison](perf-results.png)', ctx);
  assert.equal(await chooseCover(chartOnly, async () => ({ w: 1600, h: 1000 })), null);
});

test('a lone logo gets the template cover', async () => {
  const imgs = extractImages('<img src="brand-logo.png" width="400">', ctx);
  assert.equal(await chooseCover(imgs, async () => ({ w: 400, h: 400 })), null);
});

test('imageSize reads PNG and GIF headers', () => {
  const png = new Uint8Array(32);
  png.set([0x89, 0x50, 0x4e, 0x47]);
  new DataView(png.buffer).setUint32(16, 1280);
  new DataView(png.buffer).setUint32(20, 720);
  assert.deepEqual(imageSize(png), { w: 1280, h: 720 });

  const gif = new Uint8Array(32);
  gif.set([...'GIF89a'].map(c => c.charCodeAt(0)));
  new DataView(gif.buffer).setUint16(6, 640, true);
  new DataView(gif.buffer).setUint16(8, 480, true);
  assert.deepEqual(imageSize(gif), { w: 640, h: 480 });
});

test('firstCover: the first picture, skipping logos, QR codes and icons', () => {
  const md = [
    '<img src="logo.png" width="120">',
    '![QR code](qq-group.png)',
    '<img src="tiny.png" width="64">',
    '![](docs/main-window.png)',
    '![](docs/second.png)',
  ].join('\n\n');
  const imgs = extractImages(md, { owner: 'o', repo: 'r', branch: 'main' });
  assert.deepEqual(firstCover(imgs), { url: 'https://raw.githubusercontent.com/o/r/main/docs/main-window.png' });
  assert.equal(firstCover(extractImages('![logo](logo.png)', { owner: 'o', repo: 'r' })), null);
});

test('coverSizeOk uses the cover size rules', () => {
  assert.ok(coverSizeOk(1280, 800));
  assert.ok(!coverSizeOk(200, 150));   // too small
  assert.ok(!coverSizeOk(1600, 300));  // banner
  assert.ok(!coverSizeOk(400, 1200));  // long strip
});
