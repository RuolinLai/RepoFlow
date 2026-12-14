// Template cover: for repos without a good image. Most ordinary repos end up
// here, so it has to look intentional, not like a placeholder.
//
// Two kinds, both in the colours of the repo's first channel (the same pairs as
// the channel tags, style.css), so a page of them reads as one system and real
// screenshots still stand out:
//   sentence  the summary's first sentence in large type, like a text-only note,
//             when that sentence is a clean one (coverSentence); the card then
//             leaves the summary out instead of saying it twice
//   name      the channel's icon and the project name, for everything else

import { CATEGORIES, categoriesOf } from './categories.js';
import { contentLang } from './i18n.js';

/** Small stable hash, so the same repo always gets the same cover. */
export function hash(s) {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return h >>> 0;
}

const CJK = /[　-〿぀-ヿ㐀-鿿가-힯＀-￯]/u;

/** Width of a text in Latin letters: a Chinese character is about two. */
export function textWeight(s) {
  let w = 0;
  for (const ch of s) w += CJK.test(ch) ? 2 : 1;
  return w;
}

// Sentences that point somewhere else instead of saying what the project is.
const NOT_A_PITCH = /^(?:read|see|this page|struggling|click|check|visit|please|note|warning|welcome|for (?:more|usage|docs)|documentation|install|download|available)\b|^(?:请|详见|查看|点击|注意|文档|安装|下载|欢迎|此页面|本页面)|\b(?:please|refer to)\b|请参阅|请访问|请阅读/i;
// Links, domains and code.
const NOT_PROSE = /https?:|www\.|\b[\w-]+\.(?:com|net|org|io|dev|app|ai|fun|me|cn|so|sh|xyz)\b|`|[{}<>|@]/i;

// A clause that leans on what follows it, so it cannot stand alone on a cover.
const DEPENDENT = /^(?:if|when|while|although|though|because|since|as|unless|whether|after|before|once|until|with|by|for|in|on|from|to)\b|^(?:如果|虽然|尽管|因为|由于|当|除非|无论|为了|通过|在|对于)/i;

/**
 * A long sentence cut at its first comma, semicolon or dash, when the part
 * before it is a whole clause that fits: "X is a methodology for agents, built
 * on top of ..." becomes "X is a methodology for agents". Otherwise null.
 */
function mainClause(s) {
  const head = s.split(/\s*(?:,|;|\s[—–-]\s)\s+|[，；—]/u)[0].trim();
  if (head === s || DEPENDENT.test(head)) return null;
  const w = textWeight(head);
  return w >= 24 && w <= 110 ? head : null;
}

/**
 * The summary's first sentence, if it is clean enough to be the cover: a whole
 * sentence that says what the project is, 24 to 110 letters wide, with no links
 * or code. A longer one is cut to its main clause when that fits. Otherwise
 * null, and the cover shows the name instead.
 * @param {string} text the summary, in the language it is shown in
 */
export function coverSentence(text) {
  const first = (text || '').trim().split(/(?<=[.!?])\s+|(?<=[。！？])/u)[0].trim();
  let s = first.replace(/[.。]$/u, '');
  const w = textWeight(s);
  if (w < 24) return null;
  if (w > 110 && !(s = mainClause(s))) return null;
  if (NOT_A_PITCH.test(s) || NOT_PROSE.test(s) || /[:：]$/u.test(s)) return null;
  return s;
}

/** Everything the template needs, decided from the repo alone. */
export function templateFor(repo, sentence = null) {
  const channel = categoriesOf(repo)[0] || null;
  if (sentence) {
    const w = textWeight(sentence);
    // Just tall enough for the text, so short sentences do not float in empty space.
    const aspectRatio = w > 95 ? 4 / 5 : w > 70 ? 1 : w > 40 ? 5 / 4 : 3 / 2;
    return { kind: 'sentence', channel, sentence, aspectRatio };
  }
  const name = repo.name || '';
  return {
    kind: 'name',
    channel,
    aspectRatio: name.length > 18 ? 1 : 4 / 3,
    monogram: [...(name.replace(/[^\p{L}\p{N}]/gu, '') || '?')][0].toUpperCase(),
  };
}

// Line icons on a 24 x 24 grid, one per channel, and one for repos in none.
const ICONS = {
  ai: ['M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z', 'M18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z'],
  tools: ['M13 3L5 13.5h6l-1 7.5 8-10.5h-6z'],
  cli: ['M5.5 4.5h13A2.5 2.5 0 0121 7v10a2.5 2.5 0 01-2.5 2.5h-13A2.5 2.5 0 013 17V7a2.5 2.5 0 012.5-2.5z', 'M7 10l3 2.5L7 15M12.5 15.5H17'],
  mobile: ['M9 2.5h6A2.5 2.5 0 0117.5 5v14a2.5 2.5 0 01-2.5 2.5H9A2.5 2.5 0 016.5 19V5A2.5 2.5 0 019 2.5z', 'M10.5 18.5h3'],
  desktop: ['M4.5 4h15a2 2 0 012 2v8.5a2 2 0 01-2 2h-15a2 2 0 01-2-2V6a2 2 0 012-2z', 'M8.5 20.5h7M12 16.5v4'],
  security: ['M12 3l7.5 3v5.5c0 4.6-3.2 8.2-7.5 9.5-4.3-1.3-7.5-4.9-7.5-9.5V6z', 'M9 12l2.2 2.2L15.5 10'],
  games: ['M7.5 7.5h9a4.5 4.5 0 014.3 5.8l-1 3.4a2.4 2.4 0 01-4 .9L14 15.8h-4l-1.8 1.8a2.4 2.4 0 01-4-.9l-1-3.4A4.5 4.5 0 017.5 7.5z', 'M8 10.5v3M6.5 12h3M15.5 11h.01M17.5 13h.01'],
  learn: ['M3.5 5.5c2.8-1 5.6-.8 8.5 1 2.9-1.8 5.7-2 8.5-1v13c-2.8-1-5.6-.8-8.5 1-2.9-1.8-5.7-2-8.5-1z', 'M12 6.5v13'],
  none: ['M12 2.8l8 4.5v9.4l-8 4.5-8-4.5V7.3z', 'M4 7.3l8 4.5 8-4.5M12 11.8v9.4'],
};

/** A channel's line icon (or the one for no channel), as an inline SVG. */
export function channelIcon(channel, className = 'tc-icon') {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add(className);
  for (const d of ICONS[channel || 'none']) {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    svg.append(p);
  }
  return svg;
}

function span(className, text) {
  const s = document.createElement('span');
  s.className = className;
  s.textContent = text;
  return s;
}

/**
 * Build the cover element. Text goes in with textContent, never as HTML.
 * @param {object} repo
 * @param {string|null} [sentence] from coverSentence: show it instead of the name
 */
export function templateCover(repo, sentence = null) {
  const t = templateFor(repo, sentence);
  const el = document.createElement('div');
  el.className = `template-cover tc-${t.kind} ch-${t.channel || 'none'}`;
  el.style.aspectRatio = String(t.aspectRatio);

  if (t.kind === 'sentence') {
    const foot = span('tc-foot', '');
    const c = CATEGORIES.find(x => x.id === t.channel);
    foot.append(channelIcon(t.channel), span('', c ? c.label[contentLang()] : repo.owner || ''));
    el.append(span('tc-quote', t.sentence), foot);
  } else {
    const bottom = span('tc-bottom', '');
    bottom.append(span('name', repo.name), span('meta', repo.owner || ''));
    el.append(channelIcon(t.channel), bottom, span('monogram', t.monogram));
  }
  return el;
}
