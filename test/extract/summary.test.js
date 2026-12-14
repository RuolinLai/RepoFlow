import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractSummary, shorten } from '../../src/extract/summary.js';

test('skips logo, badges, navigation and language switcher', () => {
  const readme = `<p align="center"><img src="logo.png" width="120"></p>

<h1 align="center">LocalSend</h1>

[![CI](https://img.shields.io/badge/ci-passing-green)](x) [![License](https://img.shields.io/badge/license-MIT-blue)](y)

English | [简体中文](README.zh.md) | [日本語](README.ja.md)

[Homepage](https://localsend.org) • [Discord](https://discord.gg/x) • [GitHub](https://github.com/x) • [Codeberg](https://codeberg.org/x)

LocalSend is a free, open-source app that allows you to securely share files and messages with nearby devices over your local network.

## Install`;
  const s = extractSummary(readme, 'An open source AirDrop alternative');
  assert.equal(s.source, 'readme');
  assert.match(s.text, /^LocalSend is a free, open-source app/);
  assert.equal(s.lang, 'en');
});

test('skips table of contents, install commands and code', () => {
  const readme = `# tool

- [Install](#install)
- [Usage](#usage)
- [License](#license)

\`\`\`bash
npm install -g tool
\`\`\`

$ tool --help

> [!NOTE]
> This project moved.

Tool turns your messy notes folder into a searchable personal wiki, right in the terminal.`;
  assert.match(extractSummary(readme).text, /^Tool turns your messy notes/);
});

test('accepts a quoted or centered tagline', () => {
  assert.match(extractSummary('# x\n\n> A tiny, fast and friendly image viewer for every desktop.').text, /^A tiny, fast/);
  assert.match(extractSummary('<p align="center">A <b>hand-drawn</b> style whiteboard that you can share with friends.</p>').text, /^A hand-drawn style/);
});

test('Chinese paragraph', () => {
  const s = extractSummary('# 程序员做饭指南\n\n[![badge](https://img.shields.io/x)](y)\n\n最近宅在家做饭，作为程序员，我偶尔在网上找找菜谱和做法。');
  assert.equal(s.lang, 'zh');
  assert.match(s.text, /^最近宅在家做饭/);
});

test('notices are skipped', () => {
  const s = extractSummary('⚠️ This project is a work in progress and will change a lot.\n\nPixel editor for making game sprites and small animations in the browser.');
  assert.match(s.text, /^Pixel editor/);
});

// Regressions found by running on real repos (scripts/try-extract.mjs).
test('real-repo mistakes are skipped', () => {
  const cases = [
    // smiley-sans: copyright line
    ['# 得意黑\n\nCopyright © 2022–2024 atelierAnchor. All rights reserved.\n\n得意黑是一款在人文观感和几何特征中寻找平衡的中文黑体。', /^得意黑是一款/],
    // OnJava8: ad with a link
    ['# On Java 8\n\n《ON JAVA 中文版》终于上市了！推荐大家去京东购买：https://u.jd.com/x ，新书首发。\n\n本书是 On Java 8 的中文翻译版本，适合有一定基础的 Java 学习者阅读。', /^本书是/],
    // Chinese-LLaMA: citation link with nested brackets
    ['# 中文LLaMA\n\n技术报告（V2）：[[Cui, Yang, and Yao] Efficient Text Encoding](https://arxiv.org/abs/2304.08177)\n\n本项目开源了中文LLaMA模型和指令精调的Alpaca大模型，进一步促进大模型在中文社区的研究。', /^本项目开源了/],
    // ECC: install instructions under a Quick start heading
    ['# ECC\n\n## Quick start\nUse the guided setup or native plugin commands. Both install the same plugin, so choose one.\n\n## What it is\n\nECC is a collection of agent skills and rules that help coding agents follow your team conventions.', /^ECC is a collection/],
    // simbox: warning before download
    ['# simbox\n\n> **Before you download** simbox Apple restricts Xcode and SDK use to Apple hardware running macOS.\n\nsimbox runs the iOS simulator inside a lightweight virtual machine on any Linux desktop computer.', /^simbox runs the iOS/],
    // simbox: captions of an image gallery
    ['# simbox\n\n<table><tr><td><img src="a.png"><br>Foldable iPhone Duo (iOS 27.2, 3D Hinge)</td><td><img src="b.png"><br>iPad Pro 13-inch M5 with 60fps Metal rendering</td></tr></table>\n\nsimbox runs the iOS simulator inside a lightweight virtual machine on any Linux desktop computer.', /^simbox runs the iOS/],
    // vue: archived-repo notice
    ['# Vue 2\n\nYou are looking at the now inactive repository for Vue 2. The actively maintained one is vuejs/core.\n\nVue is a progressive framework for building user interfaces, designed to be adopted step by step.', /^Vue is a progressive/],
  ];
  for (const [md, want] of cases) assert.match(extractSummary(md).text, want);
});

test('a paragraph glued to a list keeps only the paragraph', () => {
  const s = extractSummary('# N_m3u8DL\n\n支持下载m3u8链接或文件为mp4或ts格式，并提供丰富的命令行选项。\n* 不支持优酷视频解密\n* 支持多线程下载');
  assert.equal(s.text, '支持下载m3u8链接或文件为mp4或ts格式，并提供丰富的命令行选项。');
});

test('a sentence that introduces a list is dropped', () => {
  const s = extractSummary('The core math behind quant trading bots, in one repo. 10 levels, 50 formulas. For every formula you get:\n\n- a proof');
  assert.equal(s.text, 'The core math behind quant trading bots, in one repo. 10 levels, 50 formulas.');
});

test('falls back to About, then to nothing', () => {
  assert.deepEqual(extractSummary('# x\n\n![shot](a.png)', 'A tiny tool'), { text: 'A tiny tool', source: 'about', lang: 'en' });
  assert.equal(extractSummary('', '').source, 'none');
});

test('shorten ends on a sentence when it can', () => {
  const long = 'First sentence is here and it is long enough. ' + 'More words follow here. '.repeat(20);
  assert.equal(shorten(long, 80), 'First sentence is here and it is long enough. More words follow here.');
  assert.ok(shorten('word '.repeat(100), 50).endsWith('…'));
});

test('a third-language README paragraph gives way to a full English or Chinese About', () => {
  const fa = '# ConfigV2Ray\n\nکانفیگ‌های V2Ray رایگان با آپدیت خودکار - نسخه آزمایشی';
  const about = 'Automated V2Ray config collector. Scrapes and tests servers every 20 minutes.';
  assert.deepEqual(extractSummary(fa, about), { text: about, source: 'about', lang: 'en' });
  // A short About says less than the translated paragraph would.
  assert.deepEqual(extractSummary(fa, 'V2Ray configs'), { text: 'کانفیگ‌های V2Ray رایگان با آپدیت خودکار - نسخه آزمایشی', source: 'readme', lang: 'fa' });
  // No better About: keep the README paragraph.
  assert.equal(extractSummary(fa, '').lang, 'fa');
  assert.equal(extractSummary(fa, 'Сборщик конфигов V2Ray, который проверяет серверы каждые 20 минут').lang, 'fa');
  // Japanese with a short English About: the README paragraph stays.
  const ja = '# アプリ\n\nこれはとても便利なメモアプリです。毎日の記録を簡単に残せて、写真やリンクも一緒に保存できます。スマートフォンとパソコンの間で自動的に同期されるので、どこでも続きから書けます。';
  assert.equal(extractSummary(ja, 'A note app').lang, 'ja');
});
