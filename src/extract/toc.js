// Table of contents (DESIGN.md 2.2): the README's headings become the
// "chapter list" in the detail page's left column.

import { stripCode, toPlainText, headingIds } from './markdown.js';

// The README's own table of contents is hidden in the reader, so it gets no entry.
export const OWN_TOC = /^(table of contents|contents|toc|目录|目錄)$/i;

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

  // Ids first, over every heading, so they match the reader's heading ids.
  const texts = headings.map(h => toPlainText(h.raw));
  const ids = headingIds(texts);
  let items = headings
    .map((h, i) => ({ depth: h.depth, text: texts[i], id: ids[i] }))
    .filter(h => h.text && !OWN_TOC.test(h.text));

  // The first h1 is the project name, which the page already shows at the top.
  if (items[0]?.depth === 1 && items.filter(h => h.depth === 1).length === 1) items = items.slice(1);

  // Show at most two levels, starting from the shallowest one that is used.
  const top = Math.min(...items.map(h => h.depth));
  return items
    .filter(h => h.depth <= top + 1)
    .map(h => ({ level: h.depth - top + 1, text: h.text, id: h.id }));
}
