// Small Markdown helpers shared by the extractors. No dependencies, so they
// run the same in Node (the daily job) and in the browser (search results).

/** Remove fenced code blocks and HTML comments, which never hold summary text, headings or covers. */
export function stripCode(md) {
  return md
    .replace(/\r\n?/g, '\n')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[ \t]*$/gm, '\n');
}

/** Split Markdown into blocks separated by blank lines. */
export function splitBlocks(md) {
  return md.split(/\n[ \t]*\n/).map(b => b.trim()).filter(Boolean);
}

/** Reference-style link definitions: [name]: url */
export const REF_DEF = /^[ \t]*\[([^\]]+)\]:[ \t]*<?(\S+?)>?(?:[ \t]+["'(].*)?$/gm;

export function refDefs(md) {
  const defs = new Map();
  for (const m of md.matchAll(REF_DEF)) defs.set(m[1].toLowerCase(), m[2]);
  return defs;
}

/** Turn inline Markdown/HTML into plain text. */
export function toPlainText(s) {
  return s
    .replace(REF_DEF, '')
    .replace(/!\[[^\]]*\](\([^)]*\)|\[[^\]]*\])/g, '')     // images
    .replace(/\[([^\]]*)\](\([^)]*\)|\[[^\]]*\])/g, '$1')  // links -> their text
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')                               // other html tags
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/(\*\*|__)(.+?)\1/g, '$2')                    // bold
    .replace(/(^|[^\w*])[*_]([^*_\n]+)[*_](?=[^\w*]|$)/g, '$1$2') // italic
    .replace(/`([^`]+)`/g, '$1')                           // inline code
    .replace(/:[a-z0-9_+-]+:/g, '')                        // :emoji: shortcodes
    .replace(/\s+/g, ' ')
    .trim();
}

// Language detection lives in language.js; re-exported here for older imports.
export { detectLang } from './language.js';

/** Heading anchor id, close to GitHub's: lowercase, punctuation removed, spaces to dashes. */
export function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, '')
    .trim()
    .replace(/\s/g, '-');
}

/**
 * Anchor ids for every heading of a page, in order, numbered on repeats the
 * way GitHub does (install, install-1, ...). The count runs over all headings,
 * including ones a table of contents leaves out, so README links still match.
 */
export function headingIds(texts) {
  const used = new Map();
  return texts.map(text => {
    const base = slugify(text) || 'section';
    const n = used.get(base) || 0;
    used.set(base, n + 1);
    return n ? `${base}-${n}` : base;
  });
}
