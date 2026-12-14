// README sections (detail page): cuts the rendered README into
// its top-level sections and gives the familiar ones a standard place.
//
//   intro     text before the first heading, or an "About" / "Introduction" section
//   features  "Features", "功能特性", ... : its list becomes a feature list
//   install   "Installation", "Getting started", ... : its numbered list becomes steps
//   dev       build, contributing, license, ... : folded into one "Developer docs" block at the end
//   other     everything else, as the README wrote it
//
// Only the heading text is used, so a rule can be wrong but never invents content.

const HEADINGS = 'h1, h2, h3, h4, h5, h6';

/** Heading text without emoji, numbering and trailing punctuation. */
export function cleanHeading(text) {
  return (text || '')
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '')
    .replace(/^\s*(?:\d+[.)、]\s*)+/, '')
    .replace(/[\s:：.!！?？]+$/, '')
    .trim();
}

const DEV = new RegExp([
  /\bbuild(?:ing)?\b|\bcompil|from source|\bdevelop(?:ment|ers?|ing)?\b|\bcontribut|\blicen[cs]e|\btests?\b|\btesting\b/,
  /\backnowledg|\bcredits?\b|\bthanks\b|\bsponsor|\barchitecture\b|project (?:structure|layout)|directory structure|\btech(?:nology)? stack\b/,
  /\bapi(?: reference| docs)?\b|\bchangelog\b|\bstar history\b|\bdeploy(?:ment|ing)?\b|\bself[- ]host|\bdocker\b|\benvironment variables\b/,
  /开发|构建|编译|源码|贡献|许可|协议|授权|致谢|鸣谢|感谢|赞助|技术栈|项目结构|目录结构|架构|测试|部署|更新日志|环境变量/,
  /licencia|licença|lizenz|лицензи|ライセンス|라이선스|desarroll|contribu|разработ|сборк|開発|ビルド/,
].map(r => r.source).join('|'), 'i');

const INSTALL = /\binstall|getting started|quick ?start|\bset ?up\b|^downloads?$|^how to (?:install|run|start)|安装|下载|快速(?:开始|上手|入门)|开始使用|入门|instala[cçt]|установк|インストール|導入|설치/i;

const FEATURES = /^(?:(?:main|key|core|top|notable)\s+)?(?:features?|highlights)$|^what (?:it|can it|does it) do|^(?:主要|核心)?(?:功能|特性|特点|亮点)(?:特性|特点|介绍|列表|一览)?$|^(?:características|funcionalidades|funciones|fonctionnalités|funktionen|merkmale|caratteristiche|funzionalità|возможности|особенности|функции|機能|特徴|主な機能|기능|주요 기능)$/i;

const ABOUT = /^(?:about(?: (?:this|the) (?:project|app))?|introduction|intro|overview|what is (?:this|it)|简介|介绍|项目简介|概述|关于|acerca de|sobre|à propos|über|о проекте|описание|概要|はじめに|소개)$/i;

/** @returns {'about' | 'features' | 'install' | 'dev' | 'other'} */
export function sectionKind(headingText) {
  const h = cleanHeading(headingText);
  if (!h) return 'other';
  if (ABOUT.test(h)) return 'about';
  if (DEV.test(h)) return 'dev';
  if (FEATURES.test(h)) return 'features';
  if (INSTALL.test(h)) return 'install';
  return 'other';
}

const level = h => Number(h.tagName[1]);

/**
 * Regroup the README root in place:
 *   <section class="rs rs-intro|rs-features|rs-install|rs-other"> heading + content </section> ...
 *   <details class="dev-docs" id="h-dev-docs"><summary>..</summary> dev sections </details>
 * @param {HTMLElement} root
 * @param {{ intro: string, features: string, install: string, devDocs: (n: number) => string, idPrefix?: string }} labels
 * @returns {{ id: string, text: string }[]}  the top-level entries, for the table of contents
 */
export function groupSections(root, labels) {
  const doc = root.ownerDocument;
  const prefix = labels.idPrefix ?? 'h-';
  // Sections are cut at the largest heading level used at least twice. A level
  // used once, like a lone "# Intro" in the middle of "##" sections, would
  // otherwise swallow the whole README into one section; it still starts one.
  const tops = [...root.children].filter(c => c.matches(HEADINGS)).map(level);
  const repeated = tops.filter(l => tops.indexOf(l) !== tops.lastIndexOf(l));
  const top = repeated.length ? Math.min(...repeated) : tops.length ? Math.min(...tops) : 7;

  // 1. Cut the README into [heading | null, nodes].
  const parts = [];
  let cur = { heading: null, nodes: [] };
  for (const node of [...root.childNodes]) {
    if (node.nodeType === 1 && node.matches(HEADINGS) && level(node) <= top) {
      parts.push(cur);
      cur = { heading: node, nodes: [] };
    } else {
      cur.nodes.push(node);
    }
  }
  parts.push(cur);
  const hasContent = p => p.nodes.some(n => n.nodeType === 1 || n.textContent.trim());

  // 2. Text before the first heading is the introduction; an "About" section right after joins it.
  const lead = parts.shift();
  if (parts[0] && sectionKind(parts[0].heading.textContent) === 'about') {
    const about = parts.shift();
    lead.nodes.push(...about.nodes);
    lead.id = about.heading.id;
  }

  const sections = [];
  const dev = [];
  if (hasContent(lead)) sections.push({ kind: 'intro', heading: null, nodes: lead.nodes, id: lead.id });
  const renamed = new Set();
  for (const p of parts) {
    let kind = sectionKind(p.heading.textContent);
    if (kind === 'about') kind = 'other';
    if (kind === 'dev') { dev.push(p); continue; }
    if (!hasContent(p)) continue;
    sections.push({ kind, ...p });
  }

  // 3. Rebuild. Made-up ids ("h-intro", "h-dev-docs") must not take a heading's id.
  const used = new Set([...root.querySelectorAll('[id]')].map(e => e.id));
  const freshId = base => {
    let id = base;
    for (let n = 1; used.has(id); n++) id = `${base}-${n}`;
    used.add(id);
    return id;
  };
  const toc = [];
  root.replaceChildren();
  for (const s of sections) {
    const box = doc.createElement('section');
    box.className = `rs rs-${s.kind}`;
    let h = s.heading;
    // The first features / install section gets the standard name; the README's own name stays in the tooltip.
    const label = s.kind === 'intro' ? labels.intro : !renamed.has(s.kind) && labels[s.kind];
    if (label) {
      renamed.add(s.kind);
      const original = h?.textContent.trim();
      const id = h?.id || s.id || freshId(prefix + s.kind);
      h = doc.createElement('h2');
      h.id = id;
      if (original) h.title = original;
      h.textContent = label;
      h.dataset.label = '';
    }
    box.append(h, ...s.nodes);
    root.append(box);
    toc.push({ id: h.id, text: h.textContent.trim() });

    if (s.kind === 'features') markFeatures(box);
    if (s.kind === 'install') for (const ol of box.querySelectorAll(':scope > ol')) ol.classList.add('steps');
  }

  if (dev.length) {
    const box = doc.createElement('details');
    box.className = 'dev-docs';
    box.id = freshId(prefix + 'dev-docs');
    const summary = doc.createElement('summary');
    summary.textContent = labels.devDocs(dev.length);
    summary.dataset.label = '';
    box.append(summary);
    for (const p of dev) box.append(p.heading, ...p.nodes);
    root.append(box);
    toc.push({ id: box.id, text: summary.textContent });
  }

  markNotes(root);
  return toc;
}

/**
 * The first list of a features section becomes a feature list. "**Name** — what it does"
 * items are split into a name and a quieter description.
 */
function markFeatures(box) {
  const ul = box.querySelector(':scope > ul');
  if (!ul) return;
  ul.classList.add('feature-list');
  const items = [...ul.children];
  for (const li of items) {
    const strong = [...li.children].find(c => c.matches('strong, b'));
    if (!strong) continue;
    const before = [...li.childNodes].slice(0, [...li.childNodes].indexOf(strong));
    if (before.some(n => n.nodeType === 1 || /[\p{L}\p{N}]/u.test(n.textContent))) continue; // the bold word is mid-sentence
    strong.classList.add('f-name');
    const rest = [];
    for (let n = strong.nextSibling; n; n = n.nextSibling) rest.push(n);
    if (!rest.length) continue;
    const desc = li.ownerDocument.createElement('span');
    desc.className = 'f-desc';
    desc.append(...rest);
    const first = desc.firstChild;
    if (first?.nodeType === 3) first.textContent = first.textContent.replace(/^\s*[-–—:：,，.。]\s*/, '');
    if (desc.textContent.trim()) li.append(desc);
  }
  // Short items (names only) read best in three columns, longer ones in two.
  if (items.every(li => li.textContent.trim().length <= 24)) ul.classList.add('short');
}

/** GitHub alerts: > [!NOTE], > [!TIP], > [!WARNING], > [!IMPORTANT], > [!CAUTION]. */
function markNotes(root) {
  for (const q of root.querySelectorAll('blockquote')) {
    const p = q.querySelector(':scope > p');
    const text = p?.firstChild;
    if (text?.nodeType !== 3) continue;
    const m = text.textContent.match(/^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i);
    if (!m) continue;
    text.textContent = text.textContent.slice(m[0].length);
    if (p.firstChild?.nodeName === 'BR') p.firstChild.remove();
    const kind = m[1].toLowerCase();
    q.className = `note note-${kind === 'caution' ? 'warning' : kind === 'important' ? 'note' : kind}`;
  }
}
