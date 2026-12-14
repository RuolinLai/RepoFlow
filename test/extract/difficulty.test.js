import { test } from 'node:test';
import assert from 'node:assert/strict';
import { difficulty } from '../../src/extract/difficulty.js';

test('an installer in the release means download', () => {
  assert.deepEqual(difficulty({ downloads: ['windows'], readme: '```\npip install x\n```' }), { level: 'download', platforms: ['windows'] });
});

test('install commands mean command, with the platforms they point to', () => {
  assert.deepEqual(difficulty({ readme: '```bash\nbrew install sleepytoken\n```' }), { level: 'command', platforms: ['mac'] });
  assert.deepEqual(difficulty({ readme: 'Run `winget install Foo.Bar`' }), { level: 'command', platforms: ['windows'] });
  assert.deepEqual(difficulty({ readme: '```\n$ pip install tool\n```' }), { level: 'command', platforms: ['cross'] });
  assert.deepEqual(difficulty({ readme: '```sh\ncurl -fsSL https://x.dev/install.sh | sh\n```' }), { level: 'command', platforms: ['mac', 'linux'] });
  // Specific platforms win over "cross".
  assert.deepEqual(difficulty({ readme: '```\nbrew install x\nnpm i -g x\n```' }).platforms, ['mac']);
});

test('only import lines mean code', () => {
  assert.deepEqual(difficulty({ readme: '```python\nfrom theta import encode\nencode(model)\n```' }), { level: 'code', platforms: [] });
  assert.deepEqual(difficulty({ readme: '```js\nimport { sketch } from "sketch-svg-match"\n```' }).level, 'code');
});

test('commands mentioned in prose do not count, and no evidence means no label', () => {
  assert.deepEqual(difficulty({ readme: 'You do not need to pip install anything.' }), { level: null, platforms: [] });
  assert.deepEqual(difficulty({ readme: '# A guide\n\nRead the chapters below.' }), { level: null, platforms: [] });
});
