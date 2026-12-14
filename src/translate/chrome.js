// Chrome's built-in Translator and LanguageDetector APIs (DESIGN.md section 5):
// they run on the user's own computer, with no quota. Desktop Chrome 138+;
// other browsers do not have them. The only file that knows about these APIs.

/**
 * 'available'   ready now
 * 'downloadable' / 'downloading'   the language pack must be downloaded first,
 *               which Chrome only allows right after a click
 * 'unavailable' this browser has no Translator, or not for this pair
 * @param {string} from  ISO 639-1 code
 * @param {string} to
 */
export async function chromeAvailability(from, to) {
  if (!('Translator' in globalThis)) return 'unavailable';
  try {
    return await globalThis.Translator.availability({ sourceLanguage: from, targetLanguage: to });
  } catch {
    return 'unavailable';
  }
}

/**
 * @param {(fraction: number) => void} [onDownload]  language pack download progress, 0..1
 * @returns {Promise<(text: string) => Promise<string>>}
 */
export async function chromeTranslator(from, to, onDownload) {
  const translator = await globalThis.Translator.create({
    sourceLanguage: from,
    targetLanguage: to,
    monitor(m) { m.addEventListener('downloadprogress', e => onDownload?.(e.loaded)); },
  });
  return text => translator.translate(text);
}

/**
 * The language of a text, for the ones our own rules cannot name
 * (src/extract/language.js). Only when the detector is ready without a
 * download, and only when it is fairly sure.
 * @returns {Promise<string | null>}  an ISO 639-1 code such as 'ru', or null
 */
export async function chromeDetect(text) {
  if (!('LanguageDetector' in globalThis)) return null;
  try {
    if (await globalThis.LanguageDetector.availability() !== 'available') return null;
    const detector = await globalThis.LanguageDetector.create();
    const [top] = await detector.detect(text);
    if (!top || top.confidence < 0.6 || top.detectedLanguage === 'und') return null;
    return top.detectedLanguage.split('-')[0];
  } catch {
    return null;
  }
}
