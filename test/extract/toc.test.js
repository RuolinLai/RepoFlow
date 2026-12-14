import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildToc } from '../../src/extract/toc.js';

test('two levels, project title dropped, own TOC skipped', () => {
  const md = `# My App

## Table of Contents

## Features
### Fast **sync**
#### too deep
## Install
\`\`\`
## not a heading
\`\`\`
Usage
-----
## Install`;
  assert.deepEqual(buildToc(md), [
    { level: 1, text: 'Features', id: 'features' },
    { level: 2, text: 'Fast sync', id: 'fast-sync' },
    { level: 1, text: 'Install', id: 'install' },
    { level: 1, text: 'Usage', id: 'usage' },
    { level: 1, text: 'Install', id: 'install-1' },
  ]);
});

test('Chinese headings and html headings', () => {
  const md = '<h1 align="center">程序员做饭指南</h1>\n\n## 如何选择现在吃什么\n\n<h2>做菜之前</h2>';
  assert.deepEqual(buildToc(md), [
    { level: 1, text: '如何选择现在吃什么', id: '如何选择现在吃什么' },
    { level: 1, text: '做菜之前', id: '做菜之前' },
  ]);
});

test('a list followed by --- is not a heading', () => {
  assert.deepEqual(buildToc('- item\n---\n## Real'), [{ level: 1, text: 'Real', id: 'real' }]);
});

test('ids count every heading, like GitHub, even ones the list hides', () => {
  // The h4 is too deep for the list, but GitHub still counts it: the h2 is install-1.
  const md = '## Setup\n#### Install\n## Install';
  assert.deepEqual(buildToc(md).map(i => i.id), ['setup', 'install-1']);
});
