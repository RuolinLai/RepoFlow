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

const CJK = /[㐀-鿿豈-﫿]/g;
const KANA = /[぀-ヿ]/g;

/** Rough language guess: 'zh', 'ja', 'en' or 'other'. Good enough to decide whether to translate. */
export function detectLang(text) {
  const letters = text.replace(/[\s\d\p{P}\p{S}]/gu, '');
  if (!letters.length) return 'other';
  const kana = (text.match(KANA) || []).length;
  const cjk = (text.match(CJK) || []).length;
  if (kana / letters.length > 0.1) return 'ja';
  if (cjk / letters.length > 0.3) return 'zh';
  const latin = (letters.match(/[a-z]/gi) || []).length;
  return latin / letters.length > 0.7 ? 'en' : 'other';
}

/** Heading anchor id, close to GitHub's: lowercase, punctuation removed, spaces to dashes. */
export function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, '')
    .trim()
    .replace(/\s/g, '-');
}
