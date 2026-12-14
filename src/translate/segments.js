// Splits a rendered README into pieces of text to translate (DESIGN.md 5:
// only prose; code, commands and link targets are never translated).
//
// A paragraph with only plain text and bold/italic is translated in one piece,
// which gives the best sentences. A paragraph that also holds links or inline
// code is translated one text run at a time, so those stay where they are.

import { detectLang } from '../extract/markdown.js';

const BLOCKS = 'p, li, h1, h2, h3, h4, h5, h6, td, th, dt, dd, summary, figcaption, blockquote';
// Elements that start a new block, so their text belongs to that block, not the one around it.
const NESTED = new Set(['P', 'UL', 'OL', 'LI', 'PRE', 'TABLE', 'DIV', 'BLOCKQUOTE', 'DETAILS', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'DL', 'FIGURE', 'IMG']);
// Inline formatting that can be dropped if the whole block is translated as one piece.
const PLAIN = new Set(['STRONG', 'EM', 'B', 'I', 'BR', 'SPAN', 'DEL', 'S', 'SUB', 'SUP', 'MARK', 'U', 'SMALL']);
const LETTERS = /\p{L}/u;

/**
 * @param {Element} root
 * @param {string} target  'zh' | 'en' | ...  text already in this language is skipped
 * @returns {{ text: string, apply: (translated: string) => void }[]}  in reading order
 */
export function collectSegments(root, target) {
  const out = [];
  for (const block of root.querySelectorAll(BLOCKS)) {
    if (block.closest('pre, code, .code-fold')) continue;
    if (block.matches('summary') && block.parentElement?.classList.contains('code-fold')) continue;
    const own = [...block.childNodes].filter(n => !(n.nodeType === 1 && NESTED.has(n.tagName)));
    if (!own.length) continue;

    const simple = own.every(n => n.nodeType === 3 || (n.nodeType === 1 && PLAIN.has(n.tagName) && plainInside(n)));
    if (simple) {
      const text = own.map(n => n.textContent).join('').replace(/\s+/g, ' ').trim();
      if (worthTranslating(text, target)) out.push({ text, apply: t => replaceWithText(own, t) });
    } else {
      for (const node of textNodes(own)) {
        const text = node.nodeValue.replace(/\s+/g, ' ').trim();
        if (!worthTranslating(text, target)) continue;
        // Keep the spaces around the run, they separate it from the links next to it.
        const lead = /^\s/.test(node.nodeValue) ? ' ' : '';
        const trail = /\s$/.test(node.nodeValue) ? ' ' : '';
        out.push({ text, apply: t => { node.nodeValue = lead + t + trail; } });
      }
    }
  }
  return out;
}

function plainInside(el) {
  return [...el.querySelectorAll('*')].every(c => PLAIN.has(c.tagName));
}

function worthTranslating(text, target) {
  if (!text || !LETTERS.test(text)) return false;
  const lang = detectLang(text);
  return lang !== target;
}

/** Text nodes under these nodes, skipping code and nested blocks. */
function textNodes(nodes) {
  const found = [];
  const walk = n => {
    if (n.nodeType === 3) { found.push(n); return; }
    if (n.nodeType !== 1 || NESTED.has(n.tagName) || n.tagName === 'CODE' || n.tagName === 'KBD') return;
    n.childNodes.forEach(walk);
  };
  nodes.forEach(walk);
  return found;
}

function replaceWithText(nodes, text) {
  const first = nodes[0];
  const node = first.ownerDocument.createTextNode(text);
  first.parentNode.insertBefore(node, first);
  for (const n of nodes) n.remove();
}

/**
 * Translate segments in reading order, a few at a time.
 * Stops early (and says why) when the translator throws or maxChars is reached.
 * @param {{ text: string, apply: (t: string) => void }[]} segments
 * @param {(text: string) => Promise<string>} translate
 * @param {{ concurrency?: number, maxChars?: number, signal?: AbortSignal, onProgress?: (done: number, total: number) => void }} [opts]
 * @returns {Promise<{ done: number, total: number, stopped: null | 'limit' | 'aborted' | Error }>}
 */
export async function translateSegments(segments, translate, { concurrency = 3, maxChars = Infinity, signal, onProgress } = {}) {
  let chars = 0;
  let next = 0;
  let done = 0;
  let stopped = null;

  async function worker() {
    while (next < segments.length && !stopped) {
      if (signal?.aborted) { stopped = 'aborted'; break; }
      const seg = segments[next];
      if (chars + seg.text.length > maxChars) { stopped = 'limit'; break; }
      next++;
      chars += seg.text.length;
      try {
        const t = await translate(seg.text);
        if (signal?.aborted) { stopped = 'aborted'; break; }
        if (t && t.trim()) seg.apply(t.trim());
        done++;
        onProgress?.(done, segments.length);
      } catch (e) {
        stopped ??= e;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, segments.length) }, worker));
  return { done, total: segments.length, stopped };
}
