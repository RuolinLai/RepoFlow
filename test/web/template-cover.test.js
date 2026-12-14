import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coverSentence, textWeight, templateFor } from '../../src/web/template-cover.js';

test('a clean first sentence goes on the cover', () => {
  assert.equal(coverSentence('Master programming by recreating your favorite technologies from scratch.'),
    'Master programming by recreating your favorite technologies from scratch');
  // only the first sentence
  assert.equal(coverSentence('AeroSpace is an i3-like tiling window manager for macOS. Videos: see below.'),
    'AeroSpace is an i3-like tiling window manager for macOS');
  // Chinese: no space after the full stop
  assert.equal(coverSentence('一个帮你整理桌面窗口的小工具。支持快捷键。'), '一个帮你整理桌面窗口的小工具');
});

test('a long first sentence is cut to its main clause', () => {
  assert.equal(coverSentence('Superpowers is a complete software development methodology for your coding agents, built on top of a set of composable skills and some initial instructions that make sure your agent uses them.'),
    'Superpowers is a complete software development methodology for your coding agents');
  assert.equal(coverSentence('Superpowers 是一套完整的软件开发方法论，面向你的编程代理，建立在一组可组合的技能和一些初始指令之上，确保你的代理会使用它们。'),
    'Superpowers 是一套完整的软件开发方法论');
  // the part before the comma leans on what follows: keep the name
  assert.equal(coverSentence('If you have ever wanted to run every coding agent you own from one terminal window, this tool lets you do exactly that with a single config file.'), null);
});

test('sentences that would look bad on a cover fall back to the name', () => {
  for (const s of [
    'Read the Wiki for usage guides and configuration details.', // points elsewhere
    'This page is available as an easy-to-read website. Access it by clicking on .',
    'Struggling with Content Caching stuff? We can help.',
    'A Go CLI.',                                                  // too short
    'Install it with `npm i -g foo` and run it from any folder.', // code
    'Documentation lives at https://example.com and in the wiki.', // link
    'AI API 公益站与 Token 中转站导航，整理免费 API：ai.xulas.fun',   // a bare domain
    'For information about the framework itself, please refer to the docs.',
    '有关使用框架本身的信息，请参阅官方文档。',
    '此页面提供易读的网页版本，点击即可访问。',
    'The following features are supported:',                      // leads into a list
    'A list of programming tutorials in which aspiring software developers learn how to build an application from scratch, grouped by language', // too long
    '',
  ]) assert.equal(coverSentence(s), null, s);
});

test('a Chinese character is about two letters wide', () => {
  assert.equal(textWeight('ab'), 2);
  assert.equal(textWeight('中文'), 4);
});

test('the template follows the channel; longer sentences get taller covers', () => {
  const repo = { name: 'cobra', topics: ['cli'], summary: { en: 'A Commander for modern Go CLI interactions.' } };
  assert.equal(templateFor(repo).channel, 'cli');
  assert.equal(templateFor(repo).kind, 'name');
  assert.equal(templateFor(repo).monogram, 'C');
  const short = templateFor(repo, 'A Commander for modern Go CLI interactions');
  const long = templateFor(repo, 'An evolving how-to guide for securing a Linux server that also teaches you why');
  assert.equal(short.kind, 'sentence');
  assert.ok(long.aspectRatio < short.aspectRatio);
  assert.equal(templateFor({ name: 'x', topics: [] }).channel, null);
});
