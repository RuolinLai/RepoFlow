// Summary extraction (DESIGN.md 4.1): skip the badges, logos, navigation,
// tables of contents and install commands at the top of a README and take the
// first real paragraph. Fall back to the repo's About line.

import { stripCode, splitBlocks, toPlainText } from './markdown.js';
import { detectLang, TRANSLATABLE, NO_SPACES } from './language.js';

const MAX_LENGTH = { zh: 120, other: 240 }; // characters shown on a card
const MIN_LENGTH = { zh: 12, other: 40 };

// Blocks that open with these are never the description.
const NOT_PROSE_START = [
  /^#{1,6}\s/,           // heading
  /^(=+|-+)$/m,          // setext underline (the block is a heading)
  /^\|/,                 // table
  /^\s*([-*+]|\d+\.)\s/, // list: features, table of contents, links
  /^\[!\[/,              // linked badge
  /^!\[/,                // image
  /^\s*\[[^\]]+\]:\s/,   // reference definition
  /^(\$|>\s*\$|npm |npx |yarn |pnpm |pip |brew |cargo |go (get|install) |curl |wget |git clone |docker )/i, // command
  /^>\s*\[!/,            // GitHub alert: > [!NOTE]
  /^(-{3,}|\*{3,}|_{3,})$/, // horizontal rule
];

// Sentences that are notices about the repo rather than a description of it.
const NOTICE = /\b(sponsor(ed|s)?|star (this|the|us)|give (us|it) a star|translations?:|read this in|this readme|work in progress|wip|deprecated|no longer maintained|you are looking at|(now )?inactive|end of life|no longer (receives|supported)|archived|has moved|moved to|looking for maintainers|we('| a)re hiring|join our (discord|slack)|table of contents|copyright|all rights reserved|licensed under|disclaimer|before you (download|install|use|start))\b|\b(important|note|warning|caution|attention):|⚠|🚧|©|赞助|求 ?star|点个 ?star|目录|版权所有|免责声明|声明[:：]|性质声明|注意：|警告：|交流群|加群|[qQ]{2}群|购买/i;

// Sections whose text is about installing or using the project, not what it is.
const HOW_TO_SECTION = /^(install(ation|ing)?|setup|set up|getting started|get started|quick ?start|usage|how to (use|install|run)|build(ing)?|requirements|prerequisites|configuration|development|contributing|license|faq|安装|使用(方法|说明)?|快速(开始|上手)|部署|编译|构建|配置|开发|贡献|许可(证)?|常见问题)\b/i;

// Language switchers: "English | 简体中文 | 日本語"
const LANGUAGE_NAMES = /\b(english|español|français|deutsch|русский|português|italiano)\b|简体中文|繁體中文|中文|日本語|한국어/gi;

const NAV_SEPARATORS = /\s[|•·⋅∙\/]\s|\s-\s/g;

function linkCount(block) {
  return (block.match(/\]\(|\]\[|<a\s/gi) || []).length;
}

/** Plain text of a block if it reads like a description, else null. */
export function proseOf(block) {
  if (NOT_PROSE_START.some(re => re.test(block))) return null;
  // An image gallery: the text is captions.
  if ((block.match(/<img\b|!\[/gi) || []).length >= 2) return null;
  // A paragraph directly followed by a list (no blank line): keep only the paragraph.
  const lines = block.split('\n');
  const listAt = lines.findIndex(l => /^\s*([-*+]|\d+\.)\s/.test(l));
  let raw = (listAt > 0 ? lines.slice(0, listAt) : lines).join('\n');
  if (/^>/.test(raw)) raw = raw.replace(/^>\s?/gm, ''); // a quoted tagline is fine
  // HTML headings and centered <p> often hold the tagline, but <h1> is the title.
  if (/^<h1[\s>]/i.test(raw)) return null;

  const text = toPlainText(raw);
  if (!text) return null;
  // Chinese, Japanese and Thai have no spaces between words, so they are measured the same way.
  const lang = cjkOrOther(detectLang(text));
  if (text.length < MIN_LENGTH[lang]) return null;
  if (/https?:\/\//.test(text)) return null; // a bare link: an ad, a citation or a mirror notice

  // Navigation bars: several links and separators, few real words.
  const links = linkCount(block);
  const separators = (text.match(NAV_SEPARATORS) || []).length;
  if (links >= 3 && separators >= 2) return null;
  if (links >= 3 && text.split(/\s+/).length / links < 4) return null;

  if (NOTICE.test(text)) return null;
  if (new Set((text.match(LANGUAGE_NAMES) || []).map(s => s.toLowerCase())).size >= 2) return null;
  // Real sentences have spaces between words (or CJK punctuation).
  if (lang === 'other' && text.split(/\s+/).length < 6) return null;
  return text;
}

/** "10 levels, 50 formulas. For every formula you get:" -> drop the sentence that introduces a list. */
export function dropDanglingSentence(text) {
  if (!/[:：]$/.test(text)) return text;
  const end = Math.max(...['. ', '。', '！', '! ', '？', '? '].map(p => text.lastIndexOf(p)));
  return end > 0 ? text.slice(0, end + 1).trim() : null;
}

/** Cut text to the card length, ending on a sentence boundary when one is close. */
export function shorten(text, max) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = Math.max(...['. ', '。', '！', '!', '？', '?', '；'].map(p => cut.lastIndexOf(p)));
  if (end > max * 0.5) return cut.slice(0, end + 1).trim();
  const space = cut.lastIndexOf(' ');
  return (space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[,，、;；:：\s]+$/, '') + '…';
}

/**
 * @param {string} readme  README Markdown
 * @param {string} [about] the repo's About line (GitHub "description")
 * @returns {{ text: string, source: 'readme' | 'about' | 'none', lang: string }}
 */
export function extractSummary(readme, about = '') {
  const fromAbout = aboutSummary(about);
  let section = '';
  for (let block of splitBlocks(stripCode(readme || '')).slice(0, 40)) {
    // Peel heading lines off the top of the block and remember the section we are in.
    const lines = block.split('\n');
    while (lines.length) {
      const h = lines[0].match(/^ {0,3}#{1,6}\s+(.*)$/) || lines[0].match(/^ {0,3}<h[1-6][^>]*>(.*?)<\/h[1-6]>\s*$/i);
      if (!h) break;
      section = toPlainText(h[1]).replace(/^[^\p{L}\p{N}]+/u, ''); // drop leading emoji
      lines.shift();
    }
    block = lines.join('\n').trim();
    if (!block || HOW_TO_SECTION.test(section)) continue;

    let text = proseOf(block);
    if (text) text = dropDanglingSentence(text);
    if (text) {
      const lang = detectLang(text);
      // A paragraph in a third language (Persian, Russian, ...) must be translated,
      // which loses some meaning. An About line already in Chinese or English is
      // better, as long as it says enough: "Billing panel" loses to a translated paragraph.
      if (!READ_DIRECTLY.has(lang) && fromAbout && READ_DIRECTLY.has(fromAbout.lang) && fromAbout.text.length >= MIN_ABOUT) return fromAbout;
      if (!TRANSLATABLE.has(lang) && fromAbout && TRANSLATABLE.has(fromAbout.lang)) return fromAbout;
      return { text: shorten(text, MAX_LENGTH[cjkOrOther(lang)]), source: 'readme', lang };
    }
  }
  return fromAbout || { text: '', source: 'none', lang: 'other' };
}

// Languages without spaces between words are measured like Chinese.
const cjkOrOther = lang => (NO_SPACES.has(lang) ? 'zh' : 'other');

export { TRANSLATABLE };
const READ_DIRECTLY = new Set(['zh', 'en']); // the site's two languages
const MIN_ABOUT = 40;

function aboutSummary(about) {
  const text = (about || '').trim();
  if (!text) return null;
  const lang = detectLang(text);
  return { text: shorten(text, MAX_LENGTH[cjkOrOther(lang)]), source: 'about', lang };
}
