// Language detection by rules (DESIGN.md 5): which language a piece of text
// is in, so the translator knows what to translate from. No dependencies, so
// it runs the same in the daily job and in the browser.
//
// Two steps:
//   1. The writing system. Most scripts belong to one language (Hangul is
//      Korean), and a few letters tell close ones apart (Persian vs Arabic).
//   2. For the Latin alphabet, letters only some languages use (ñ, ß, ł, ơ),
//      then the most common short words (the / el / der / le ...).

/** Every language detectLang can name. All of them can be translated by MyMemory. */
export const TRANSLATABLE = new Set([
  'zh', 'ja', 'ko', 'en', 'es', 'fr', 'de', 'pt', 'it', 'vi', 'tr', 'pl',
  'ru', 'uk', 'fa', 'ar', 'th', 'he', 'el', 'hi',
]);

/** Languages written without spaces between words: their length is measured in characters. */
export const NO_SPACES = new Set(['zh', 'ja', 'th']);

const SCRIPTS = {
  kana: /[぀-ヿ]/g,
  han: /[㐀-鿿豈-﫿]/g,
  hangul: /[가-힯ᄀ-ᇿ㄰-㆏]/g,
  cyrillic: /[Ѐ-ӿ]/g,
  arabic: /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/g,
  thai: /[฀-๿]/g,
  hebrew: /[֐-׿]/g,
  greek: /[Ͱ-Ͽ]/g,
  devanagari: /[ऀ-ॿ]/g,
  latin: /[a-zÀ-ɏḀ-ỿ]/gi,
};

const count = (text, re) => (text.match(re) || []).length;

/**
 * @param {string} text
 * @returns {string} an ISO 639-1 code from TRANSLATABLE, or 'other'
 */
export function detectLang(text) {
  const letters = text.replace(/[\s\d\p{P}\p{S}]/gu, '');
  if (!letters.length) return 'other';
  const share = re => count(letters, re) / letters.length;

  // Japanese mixes kana with Chinese characters, so kana is checked first.
  if (share(SCRIPTS.kana) > 0.1) return 'ja';
  if (share(SCRIPTS.han) > 0.3) return 'zh';
  // A Chinese sentence full of English names ("针对 Microsoft IIS + ASP.NET Framework 的漏洞")
  // has more Latin letters than Chinese characters. Compare words instead:
  // about 1.5 Chinese characters make a word, an English word is one run of letters.
  const han = count(letters, SCRIPTS.han);
  const latinWords = (text.match(/[a-z\u00c0-\u024f]+/gi) || []).length;
  if (han >= 8 && han / 1.5 > latinWords) return 'zh';
  if (share(SCRIPTS.hangul) > 0.3) return 'ko';
  if (share(SCRIPTS.cyrillic) > 0.5) return /[іїєґ]/i.test(text) ? 'uk' : 'ru';
  // Persian writes some letters differently from Arabic: ک and ی instead of ك and ي, plus پ چ ژ گ.
  if (share(SCRIPTS.arabic) > 0.5) return /[پچژگکی]/.test(text) ? 'fa' : 'ar';
  if (share(SCRIPTS.thai) > 0.5) return 'th';
  if (share(SCRIPTS.hebrew) > 0.5) return 'he';
  if (share(SCRIPTS.greek) > 0.5) return 'el';
  if (share(SCRIPTS.devanagari) > 0.5) return 'hi';
  if (share(SCRIPTS.latin) > 0.7) return latinLanguage(text);
  return 'other';
}

// Letters that appear (almost) only in one language.
const MARKS = [
  ['vi', /[ơưđạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/gi],
  ['tr', /[ığş]/g],
  ['pl', /[łąęśźżń]/gi],
];

// The most common words of each language. "de", "la" and "en" are shared,
// so a language needs its own words to win.
const COMMON_WORDS = {
  en: 'the and is to of in for with that it this you are on your be can from',
  es: 'el la los las de que y en un una es para con por del se como más su',
  fr: 'le la les des de et est un une pour dans avec qui du en sur vous pas au',
  de: 'der die das und ist mit für ein eine nicht zu auf den von sie dem es sich',
  pt: 'o os as de que e em um uma para com não do da é dos das se mais',
  it: 'il la le di che e è un una per con non del della gli sono si da al',
  pl: 'i w z na do się nie jest że to od dla jak po który która które',
};
const WORD_SETS = Object.fromEntries(Object.entries(COMMON_WORDS).map(([k, v]) => [k, new Set(v.split(' '))]));
// Letters that point to a language without proving it.
const HINTS = { es: /[ñ¿¡]/gi, de: /[ßäöü]/gi, pt: /[ãõç]/gi, fr: /[çœêèàù]/gi, it: /[òìù]/gi };

/** Which Latin-alphabet language: English unless another one clearly wins. */
export function latinLanguage(text) {
  for (const [lang, re] of MARKS) if (count(text, re) >= 2) return lang;

  const words = text.toLowerCase().match(/[\p{L}']+/gu) || [];
  if (words.length < 3) return 'en';
  const scores = {};
  for (const [lang, set] of Object.entries(WORD_SETS)) {
    scores[lang] = words.filter(w => set.has(w)).length + Math.min(count(text, HINTS[lang] || /$^/g), 3) * 0.5;
  }
  let best = 'en';
  for (const lang of Object.keys(scores)) if (scores[lang] > scores[best]) best = lang;
  // Another language must beat English by a clear margin, and on more than a word or two.
  if (best !== 'en' && scores[best] >= 2 && scores[best] >= scores.en * 1.5) return best;
  return 'en';
}
