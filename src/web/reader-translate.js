// README translation on the detail page (DESIGN.md section 5), tried in order:
//   1. a translation the daily job already saved in Firestore
//   2. Chrome's built-in Translator (on the user's computer, no limit)
//   3. MyMemory (other browsers; limited per IP, so only the first part)
//   4. the original, with a hint to use the browser's own translation
// The original is always one click away ("Show original").
import { stripCode, toPlainText } from '../extract/markdown.js';
import { detectLang } from '../extract/language.js';
import { chromeAvailability, chromeTranslator, chromeDetect } from '../translate/chrome.js';
import { translate as myMemory, QuotaError } from '../translate/mymemory.js';
import { collectSegments, translateSegments } from '../translate/segments.js';
import { cachedTranslation } from './repos.js';
import { t, contentLang } from './i18n.js';

// MyMemory allows about 5,000 characters a day per IP without an email:
// one README may use part of it, so a reader can still open a few more.
const MYMEMORY_MAX_CHARS = 2500;

/**
 * @param {object} p
 * @param {HTMLElement} p.bar      the translation bar above the README
 * @param {HTMLElement} p.holder   where the README element is shown
 * @param {HTMLElement} p.original the rendered README in its own language
 * @param {string} p.md            the README text
 * @param {string} p.repoId
 * @param {(md: string) => HTMLElement} p.render  renders a cached translated README
 * @param {() => void} p.onSwap    called after the shown README element changes
 * @param {AbortSignal} p.signal   aborted when the user leaves the page
 */
export async function setupTranslation({ bar, holder, original, md, repoId, render, onSwap, signal }) {
  // Which language the README is in: our rules first, then Chrome's detector
  // for the languages they cannot name (Armenian, Georgian, ...).
  const sample = toPlainText(stripCode(md)).slice(0, 8000);
  let source = detectLang(sample);
  if (source === 'other') source = await chromeDetect(sample);
  if (signal.aborted) return;
  const target = contentLang();
  if (!source || source === target) return; // unknown, or nothing to do

  const msg = document.createElement('span');
  msg.className = 'msg';
  const action = button('');
  const toggle = button('');
  action.hidden = toggle.hidden = true;
  bar.replaceChildren(msg, action, toggle);
  bar.hidden = false;
  const say = text => { msg.textContent = text; };
  const langName = languageName(source);

  let translated = null;
  let showing = original;
  function showView(el) {
    showing = el;
    holder.replaceChildren(el);
    toggle.textContent = el === original ? t('showTranslation') : t('showOriginal');
    onSwap();
  }
  toggle.addEventListener('click', () => showView(showing === original ? translated : original));

  // 1. Saved translation
  const saved = await cachedTranslation(repoId, target);
  if (signal.aborted) return;
  if (saved) {
    translated = render(saved);
    showView(translated);
    say(t('byCache'));
    toggle.hidden = false;
    return;
  }

  // Translate a copy of the original in place, top first, so reading can start right away.
  async function run(translateFn, by, opts) {
    action.hidden = true;
    translated = original.cloneNode(true);
    showView(translated);
    const segments = collectSegments(translated, target);
    say(t('translating', { done: 0, total: segments.length }));
    const r = await translateSegments(segments, translateFn, {
      ...opts,
      signal,
      onProgress: (done, total) => say(t('translating', { done, total })),
    });
    if (signal.aborted) return;
    onSwap(); // headings changed language: refresh the table of contents
    toggle.hidden = false;
    if (r.stopped instanceof Error && r.done === 0) {
      console.warn('translation failed', r.stopped);
      showView(original);
      toggle.hidden = true;
      say(t('translateFailed'));
    } else if (r.stopped) {
      say(t('partial'));
    } else {
      say(t(by));
    }
  }

  // 2. Chrome's built-in Translator
  const chrome = await chromeAvailability(source, target);
  if (signal.aborted) return;
  if (chrome === 'available') {
    return run(await chromeTranslator(source, target), 'byChrome', { concurrency: 4 });
  }
  if (chrome === 'downloadable' || chrome === 'downloading') {
    // Chrome only downloads a language pack right after a click.
    say(t('chromeOffer', { lang: langName }));
    action.textContent = t('chromeButton');
    action.hidden = false;
    action.addEventListener('click', async () => {
      action.disabled = true;
      try {
        const fn = await chromeTranslator(source, target, p => say(t('downloadingPack', { p: Math.round(p * 100) })));
        if (!signal.aborted) await run(fn, 'byChrome', { concurrency: 4 });
      } catch (e) {
        console.warn('Chrome translator', e);
        say(t('translateFailed'));
        action.hidden = true;
      }
    }, { once: true });
    return;
  }

  // 3. MyMemory: it takes most languages, as long as we know which one it is
  if (target === 'en' || target === 'zh') {
    const fn = text => myMemory(text, source, target);
    return run(fn, 'byMyMemory', { concurrency: 2, maxChars: MYMEMORY_MAX_CHARS }).catch(e => {
      if (!(e instanceof QuotaError)) console.warn(e);
    });
  }

  // 4. Original only
  say(t('noTranslator', { lang: langName }));
}

function button(text) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'pill';
  b.textContent = text;
  return b;
}

/** "Russian" / "俄语", in the interface language. */
function languageName(code) {
  try {
    return new Intl.DisplayNames([contentLang() === 'zh' ? 'zh-CN' : 'en'], { type: 'language' }).of(code) || code;
  } catch {
    return code;
  }
}
