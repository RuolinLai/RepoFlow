import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { renderReadme } from '../../src/reader/render.js';
import { sectionKind } from '../../src/reader/sections.js';

const { window } = new JSDOM('');
const labels = { intro: 'Intro', features: 'Features', install: 'Install', devDocs: n => `Developer docs · ${n}` };
const render = md => renderReadme(md, { owner: 'me', repo: 'app' }, { window, sections: labels });

test('heading kinds', () => {
  assert.equal(sectionKind('✨ Features'), 'features');
  assert.equal(sectionKind('主要功能'), 'features');
  assert.equal(sectionKind('Características'), 'features');
  assert.equal(sectionKind('1.2 新功能'), 'other');
  assert.equal(sectionKind('Installation'), 'install');
  assert.equal(sectionKind('快速开始'), 'install');
  assert.equal(sectionKind('Development setup'), 'dev');
  assert.equal(sectionKind('Build from source'), 'dev');
  assert.equal(sectionKind('License'), 'dev');
  assert.equal(sectionKind('贡献指南'), 'dev');
  assert.equal(sectionKind('About'), 'about');
  assert.equal(sectionKind('Usage'), 'other');
});

const README = `# App

A tool that does things.

## Features

- **Fast** — starts in a second
- **Small**: one file

## Installation

1. Download the zip
2. Run it

> [!WARNING]
> It is not signed.

## Usage

Open it.

## Contributing

PRs welcome.

## License

MIT
`;

test('sections are grouped, renamed and developer parts folded', () => {
  const { root, toc } = render(README);
  assert.deepEqual([...root.children].map(c => c.className), ['rs rs-intro', 'rs rs-features', 'rs rs-install', 'rs rs-other', 'dev-docs']);
  assert.deepEqual(toc.map(e => e.text), ['Intro', 'Features', 'Install', 'Usage', 'Developer docs · 2']);
  // The renamed heading keeps the README's id, so its links still work.
  assert.equal(root.querySelector('.rs-features h2').id, 'h-features');
  assert.equal(root.querySelector('.rs-install h2').title, 'Installation');
  // Feature items split into a name and a description.
  const li = root.querySelector('.feature-list li');
  assert.equal(li.querySelector('.f-name').textContent, 'Fast');
  assert.equal(li.querySelector('.f-desc').textContent, 'starts in a second');
  assert.ok(root.querySelector('.rs-install ol.steps'));
  const note = root.querySelector('blockquote.note-warning');
  assert.ok(note);
  assert.equal(note.textContent.trim(), 'It is not signed.');
  assert.equal(root.querySelectorAll('.dev-docs h2').length, 2);
});

test('an About section joins the text before it; no headings means one intro', () => {
  const { toc } = render('# App\n\nHi.\n\n## About\n\nMore.\n\n## Usage\n\nGo.');
  assert.deepEqual(toc.map(e => e.text), ['Intro', 'Usage']);
  assert.deepEqual(render('Just text.').toc.map(e => e.text), ['Intro']);
});

test('a heading level used once does not swallow the README', () => {
  // gitroomhq/postiz-app: "##" sections with a lone "# Intro" in the middle.
  const { toc } = render('Logo.\n\n## Demo\n\nA.\n\n# Intro\n\nB.\n\n## Usage\n\nC.\n\n## License\n\nD.');
  assert.deepEqual(toc.map(e => e.text), ['Intro', 'Demo', 'Intro', 'Usage', 'Developer docs · 1']);
  assert.equal(new Set(toc.map(e => e.id)).size, toc.length); // the made-up intro id must not clash with "# Intro"
});
