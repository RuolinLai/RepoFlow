// The reader: turns a README into a clean page for people who
// are not developers. Markdown goes through marked, then DOMPurify, then a set
// of rules that remove what only developers need.
//
// Takes the window as a parameter so the tests can run it in jsdom.

import { Marked } from 'marked';
import createDOMPurify from 'dompurify';
import { extractImages, resolveUrl, isBadge } from '../extract/images.js';
import { isGalleryImage } from '../extract/cover.js';
import { toPlainText, headingIds } from '../extract/markdown.js';
import { OWN_TOC } from '../extract/toc.js';
import { groupSections } from './sections.js';

/** README heading ids get a prefix so "Status" can never clash with the page's own ids. */
export const ID_PREFIX = 'h-';

const CODE_FOLD_LINES = 3; // longer code blocks start folded; a one-line command stays visible
const HEADINGS = 'h1, h2, h3, h4, h5, h6';

const marked = new Marked({ gfm: true });

/**
 * @param {string} md  the README text
 * @param {{ owner: string, repo: string, branch?: string, readmePath?: string }} ctx
 * @param {{ window?: Window, codeLabel?: (lang: string, lines: number) => string, sections?: object }} [opts]
 *   sections: the labels for src/reader/sections.js; without them the README keeps its own order
 * @returns {{ root: HTMLElement, gallery: { url: string, alt: string }[], toc: { id: string, text: string }[] }}
 */
export function renderReadme(md, ctx, { window = globalThis.window, codeLabel = (l, n) => `${l || 'code'} · ${n}`, sections = null } = {}) {
  const purify = createDOMPurify(window);
  const fragment = purify.sanitize(marked.parse(md || ''), {
    RETURN_DOM_FRAGMENT: true,
    FORBID_TAGS: ['style', 'form', 'button', 'textarea', 'select'],
    FORBID_ATTR: ['style', 'id', 'name'], // ids come from assignHeadingIds only
  });
  const root = window.document.createElement('div');
  root.className = 'readme';
  root.append(fragment);

  assignHeadingIds(root);   // before anything is removed, so the numbering matches GitHub
  removeOwnToc(root);
  removeTitle(root);
  removeSponsorBanner(root);
  fixImages(root, ctx);
  fixLinks(root, ctx);
  removeEmpty(root);
  foldCode(root, codeLabel);
  wrapTables(root);
  const toc = sections ? groupSections(root, { ...sections, idPrefix: ID_PREFIX }) : [];

  const gallery = extractImages(md, ctx)
    .filter(isGalleryImage)
    .map(({ url, alt }) => ({ url, alt }));
  return { root, gallery, toc };
}

// ---------- headings ----------

function assignHeadingIds(root) {
  const hs = [...root.querySelectorAll(HEADINGS)];
  const ids = headingIds(hs.map(h => toPlainText(h.textContent)));
  hs.forEach((h, i) => { h.id = ID_PREFIX + ids[i]; });
}

const level = h => Number(h.tagName[1]);

/** The README's own table of contents: the left column has a better one. */
function removeOwnToc(root) {
  for (const h of root.querySelectorAll(HEADINGS)) {
    if (!root.contains(h) || !OWN_TOC.test(toPlainText(h.textContent))) continue;
    // Remove the heading and everything up to the next heading of the same or a higher level.
    let next = h.nextSibling;
    h.remove();
    while (next && !(next.matches?.(HEADINGS) && level(next) <= level(h))) {
      const after = next.nextSibling;
      next.remove();
      next = after;
    }
  }
  // <details><summary>Table of Contents</summary> ... </details>
  for (const s of root.querySelectorAll('details > summary')) {
    if (OWN_TOC.test(toPlainText(s.textContent))) s.parentElement.remove();
  }
}

/** A single h1 at the top is the project name, which the left column already shows. */
function removeTitle(root) {
  const h1s = root.querySelectorAll('h1');
  if (h1s.length !== 1) return;
  const first = root.querySelector(HEADINGS);
  if (first === h1s[0]) first.remove();
}

/**
 * An ad above the first heading ("Special thanks to: <logo> <pitch>"): it is not about the
 * project, and at the top of the page it reads as the introduction.
 */
const SPONSOR_LEAD = /^\s*(?:special thanks to|sponsored by|supported by|brought to you by|thanks to our sponsors?)\b/i;

function removeSponsorBanner(root) {
  for (const el of [...root.children]) {
    if (el.matches(HEADINGS)) break;
    if (SPONSOR_LEAD.test(el.textContent)) el.remove();
  }
}

// ---------- images ----------

function fixImages(root, ctx) {
  const { owner, repo, branch = 'HEAD', readmePath = 'README.md' } = ctx;
  const base = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/`;
  const dir = readmePath.includes('/') ? readmePath.slice(0, readmePath.lastIndexOf('/') + 1) : '';

  // <picture> switches between light and dark images; the <img> inside is the default one.
  for (const pic of root.querySelectorAll('picture')) {
    const img = pic.querySelector('img');
    if (img) pic.replaceWith(img); else pic.remove();
  }

  for (const img of root.querySelectorAll('img')) {
    const url = resolveUrl(img.getAttribute('src') || '', base, dir);
    // Badges go; so do the dark-theme copies GitHub hides on a light page.
    if (!url || isBadge(url) || /#gh-dark-mode-only$/.test(url)) { img.remove(); continue; }
    img.src = url;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.setAttribute('referrerpolicy', 'no-referrer');
    img.removeAttribute('srcset');
    // Keep a declared width only as an upper limit: CSS makes images fit the column.
    const w = parseInt(img.getAttribute('width') || '', 10);
    img.removeAttribute('height');
    if (Number.isFinite(w) && !/%/.test(img.getAttribute('width'))) img.style.maxWidth = `min(100%, ${w}px)`; // an inline max-width would override CSS's 100%
    img.removeAttribute('width');
  }

  // Demo videos: CSS fits them to the column; only the size and first frame load until played.
  for (const v of root.querySelectorAll('video')) {
    const url = resolveUrl(v.getAttribute('src') || '', base, dir);
    if (url) v.src = url;
    v.preload = 'metadata';
    v.playsInline = true;
    v.controls = true;
    v.removeAttribute('width');
    v.removeAttribute('height');
  }
}

// ---------- links ----------

/**
 * Where a README link should go.
 * @returns {{ type: 'anchor', id: string } | { type: 'external', url: string } | null}
 */
export function resolveLink(href, { owner, repo, branch = 'HEAD', readmePath = 'README.md' }) {
  const h = (href || '').trim();
  if (!h) return null;
  if (h.startsWith('#')) {
    let id = h.slice(1);
    try { id = decodeURIComponent(id); } catch { /* keep as is */ }
    return { type: 'anchor', id: ID_PREFIX + id.toLowerCase().replace(/^user-content-/, '') };
  }
  if (/^(https?:|mailto:)/i.test(h)) return { type: 'external', url: h };
  if (h.startsWith('//')) return { type: 'external', url: 'https:' + h };
  if (/^[a-z][a-z0-9+.-]*:/i.test(h)) return null; // javascript:, data: and friends

  // A file or folder in the repo: open it on GitHub.
  const [path, hash = ''] = h.split('#');
  const dir = readmePath.includes('/') ? readmePath.slice(0, readmePath.lastIndexOf('/') + 1) : '';
  const full = path.startsWith('/') ? path.slice(1) : dir + path;
  const parts = [];
  for (const p of full.split('/')) {
    if (p === '..') parts.pop();
    else if (p !== '.' && p !== '') parts.push(p);
  }
  const url = `https://github.com/${owner}/${repo}/blob/${branch}/${parts.join('/')}`;
  return { type: 'external', url: hash ? `${url}#${hash}` : url };
}

function fixLinks(root, ctx) {
  for (const a of root.querySelectorAll('a')) {
    const to = resolveLink(a.getAttribute('href'), ctx);
    a.removeAttribute('target');
    if (!to) { a.removeAttribute('href'); continue; }
    if (to.type === 'anchor') {
      // The page uses the hash for routing, so in-page links are handled by the reader.
      a.setAttribute('href', '#');
      a.dataset.anchor = to.id;
    } else {
      a.href = to.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    }
  }
}

// ---------- clean-up ----------

/** Paragraphs and links left empty once their badges are gone. */
function removeEmpty(root) {
  const isEmpty = el => !el.textContent.trim() && !el.querySelector('img, video, input');
  for (const a of root.querySelectorAll('a')) if (isEmpty(a)) a.remove();
  for (const el of root.querySelectorAll('p, div, span')) if (isEmpty(el)) el.remove();
}

// ---------- code ----------

function foldCode(root, codeLabel) {
  for (const pre of root.querySelectorAll('pre')) {
    const code = pre.querySelector('code');
    const lines = (code || pre).textContent.replace(/\n$/, '').split('\n').length;
    const lang = (code?.className.match(/language-(\S+)/) || [])[1] || '';
    const box = root.ownerDocument.createElement('details');
    box.className = 'code-fold';
    if (lines <= CODE_FOLD_LINES) box.open = true;
    const summary = root.ownerDocument.createElement('summary');
    summary.textContent = codeLabel(lang, lines);
    pre.replaceWith(box);
    box.append(summary, pre);
  }
}

function wrapTables(root) {
  for (const table of root.querySelectorAll('table')) {
    const box = root.ownerDocument.createElement('div');
    box.className = 'table-scroll';
    table.replaceWith(box);
    box.append(table);
  }
}
