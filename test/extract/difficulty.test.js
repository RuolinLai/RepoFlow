import { test } from 'node:test';
import assert from 'node:assert/strict';
import { difficulty } from '../../src/extract/difficulty.js';

const level = repo => difficulty(repo).level;
const fence = s => '```sh\n' + s + '\n```';

test('an installer in a release means download, with the platforms of its install commands too', () => {
  const r = difficulty({ downloads: ['windows'], readme: fence('brew install mole\npip install x') });
  assert.equal(r.level, 'download');
  assert.deepEqual(r.platforms, ['windows', 'mac']);
});

test('install commands for end users mean command, with the platforms they point to', () => {
  assert.deepEqual(difficulty({ readme: fence('brew install sleepytoken') }).platforms, ['mac']);
  assert.deepEqual(difficulty({ readme: 'Run `winget install Foo.Bar`' }).platforms, ['windows']);
  assert.deepEqual(difficulty({ readme: fence('curl -fsSL https://x.dev/install.sh | sh') }).platforms, ['mac', 'linux']);
  assert.deepEqual(difficulty({ readme: fence('docker compose up -d') }).platforms, ['cross']);
  // Specific platforms win over "cross".
  assert.deepEqual(difficulty({ readme: fence('brew install x\ndocker run x') }).platforms, ['mac']);
  // A tool that also has an API is still a tool.
  assert.equal(level({ readme: fence('brew install x') + '\n' + fence('import x') }), 'command');
});

test('a language install command alone means command, on any computer', () => {
  assert.deepEqual(difficulty({ readme: fence('pip install aider-chat\naider') }), { level: 'command', platforms: ['cross'], why: 'pip install a' });
  assert.equal(level({ readme: fence('npx create-thing') }), 'command');
  assert.equal(level({ readme: fence('npm install -g thing') }), 'command');
});

test('import lines mean code, even after pip install or npm install', () => {
  assert.equal(level({ readme: fence('pip install rich') + '\n```python\nfrom rich import print\n```' }), 'code');
  assert.equal(level({ readme: fence('pnpm add sketch-svg-match') + '\n```js\nimport { sketch } from "sketch-svg-match"\n```' }), 'code');
  assert.equal(level({ readme: '```kotlin\nimplementation("com.squareup.okhttp3:okhttp:5.5.1")\n```' }), 'code');
  assert.equal(level({ readme: fence('go get charm.land/lipgloss/v2') }), 'code');
  assert.equal(level({ readme: "```ruby\npod 'Hero'\n```" }), 'code');
  assert.equal(level({ readme: fence('dotnet add package HelmSharp') }), 'code');
});

test('only source code to build means code', () => {
  assert.equal(level({ readme: fence('git clone https://github.com/a/b\ncd b') }), 'code');
  assert.equal(level({ readme: fence('npm install\nnpm run dev') }), 'code');
});

test('a bare "npm install" is not read as installing the next line', () => {
  // Used to match "npm install\nnpm run dev" as installing a package called "npm".
  assert.notEqual(difficulty({ readme: fence('npm install\nnpm run dev') }).why, 'npm install\nn');
});

test('lists and courses mean read', () => {
  assert.equal(level({ name: 'awesome-python', readme: '# Awesome Python' }), 'read');
  const links = Array.from({ length: 50 }, (_, i) => `- [Tool ${i}](https://example.com/${i}) - does things.`).join('\n');
  assert.equal(level({ name: 'free-books', readme: `# Books\n\n${links}` }), 'read');
  assert.equal(level({ topics: ['course', 'llm'], readme: fence('pip install -r requirements.txt') }), 'read');
});

test('a tool tagged "books" or "awesome" is still a tool', () => {
  assert.equal(level({ topics: ['ebook', 'books', 'cli'], readme: fence('brew install bindery') }), 'command');
  assert.equal(level({ topics: ['awesome', 'dashboard'], readme: fence('docker run lissy93/dashy') }), 'command');
  // ...but with no other evidence, the broad topic is enough.
  assert.equal(level({ topics: ['books', 'education'], readme: '# Free books\n\nRead online.' }), 'read');
});

test('store links count only for this app', () => {
  const mine = '[Get it on Google Play](https://play.google.com/store/apps/details?id=com.bitchat.droid)';
  assert.deepEqual(difficulty({ name: 'bitchat', readme: mine }), { level: 'download', platforms: ['android'], why: 'store link' });
  const other = 'Connect with the [WireGuard app](https://apps.apple.com/us/app/wireguard/id1441195209).';
  assert.equal(level({ name: 'algo', readme: other }), null);
  assert.deepEqual(difficulty({ name: 'screenity', readme: '[Install](https://chromewebstore.google.com/detail/screenity/kbbdabhdfibnancpjfhlkhafgdilcnji)' }).platforms, ['browser']);
});

test('"Download" links count only to this project, and never in a badge', () => {
  assert.equal(level({ owner: 'warpdotdev', name: 'warp', readme: 'You can [download Warp](https://www.warp.dev/download).' }), 'download');
  assert.equal(level({ owner: 'Caldis', name: 'Mos', readme: '[Download](https://github.com/Caldis/Mos/releases)' }), 'download');
  // Another product's download page.
  assert.equal(level({ owner: 'google-gemini', name: 'gemini-cli', readme: '[Download Antigravity](https://antigravity.google/download)' }), null);
  // A download-count badge.
  assert.equal(level({ owner: 'httpie', name: 'cli', readme: '[![Downloads](https://img.shields.io/pepy/dt/httpie)](https://pepy.tech/projects/httpie)' }), null);
  // A file that only has "download" in its name.
  assert.equal(level({ owner: 'textualize', name: 'rich', readme: '[downloader](https://github.com/textualize/rich/blob/main/examples/downloader.py)' }), null);
});

test('commands mentioned in prose do not count, and no evidence means no label', () => {
  assert.deepEqual(difficulty({ readme: 'You do not need to pip install anything.' }), { level: null, platforms: [], why: '' });
  assert.equal(level({ readme: '# A thing\n\nIt does things.' }), null);
});
