// Table of contents (DESIGN.md 2.2): the README's headings become the
// "chapter list" in the detail page's left column.

import { stripCode, toPlainText, slugify } from './markdown.js';

// The README's own table of contents is hidden in the reader, so it gets no entry.
const SKIP = /^(table of contents|contents|toc|目录|目錄)$/i;

/**
 * @param {string} readme
 * @returns {{ level: number, text: string, id: string }[]}
 *   level is 1-based relative depth (1 = top level shown), id is the anchor to scroll to
 */
export function buildToc(readme) {
  const lines = stripCode(readme || '').split('\n');
  const headings = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    let m;
    if ((m = line.match(/^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/))) {
      headings.push({ depth: m[1].length, raw: m[2] });
    } else if ((m = line.match(/^ {0,3}<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/i))) {
      headings.push({ depth: Number(m[1]), raw: m[2] });
    } else if (i > 0 && lines[i - 1].trim() && !/^\s*([-*+]|\d+\.)\s/.test(lines[i - 1]) && /^ {0,3}(=+|-+)\s*$/.test(line)) {
      headings.push({ depth: line.trim()[0] === '=' ? 1 : 2, raw: lines[i - 1] }); // setext: Title\n=====
    }
  }

  let items = headings
    .map(h => ({ depth: h.depth, text: toPlainText(h.raw) }))
    .filter(h => h.text && !SKIP.test(h.text));

  // The first h1 is the project name, which the page already shows at the top.
  if (items[0]?.depth === 1 && items.filter(h => h.depth === 1).length === 1) items = items.slice(1);

  // Show at most two levels, starting from the shallowest one that is used.
  const top = Math.min(...items.map(h => h.depth));
  items = items.filter(h => h.depth <= top + 1);

  // Anchor ids, numbered on repeats the same way GitHub does: install, install-1, ...
  const used = new Map();
  return items.map(h => {
    const base = slugify(h.text) || 'section';
    const n = used.get(base) || 0;
    used.set(base, n + 1);
    return { level: h.depth - top + 1, text: h.text, id: n ? `${base}-${n}` : base };
  });
}
