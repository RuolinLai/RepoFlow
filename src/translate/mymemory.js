// MyMemory translation (DESIGN.md section 5). The only file that knows about
// MyMemory: swapping in a paid service later means replacing this file.
//
// Limits: about 5,000 characters a day without an email, about 50,000 with one.
// The email is for the daily job only, never in website code.

// MyMemory takes ISO codes; Chinese needs the region to mean Simplified.
const code = lang => (lang === 'zh' ? 'zh-CN' : lang);
const MAX_CHARS = 500; // MyMemory rejects longer requests

export class QuotaError extends Error {}

/**
 * @param {string} text  plain text, no code or links
 * @param {string} from  ISO 639-1 code, as src/extract/language.js names it
 * @param {'en' | 'zh'} to
 * @param {{ email?: string }} [opts]
 * @returns {Promise<string>}
 */
let emailRejected = false; // set once MyMemory refuses the email, so we stop sending it

/** True if MyMemory refused the email and requests now go without it (lower daily limit). */
export const emailWasRejected = () => emailRejected;

export async function translate(text, from, to, { email } = {}) {
  if (from === to || !text.trim()) return text;
  email = (email || '').trim();
  const parts = splitForLimit(text, MAX_CHARS);
  const out = [];
  for (const part of parts) {
    let data = await request(part, from, to, emailRejected ? '' : email);
    if (data.responseStatus === 403 && /EMAIL/i.test(data.responseDetails || '') && email && !emailRejected) {
      emailRejected = true; // a bad email must not stop all translation: retry without it
      data = await request(part, from, to, '');
    }
    if (data.responseStatus === 429 || /QUOTA|LIMIT/i.test(data.responseDetails || '')) throw new QuotaError(data.responseDetails);
    if (data.responseStatus !== 200) throw new Error(`MyMemory: ${data.responseStatus} ${data.responseDetails}`);
    out.push(data.responseData.translatedText);
  }
  return out.join(to === 'zh' || to === 'ja' || to === 'th' ? '' : ' ');
}

async function request(q, from, to, email) {
  const params = new URLSearchParams({ q, langpair: `${code(from)}|${code(to)}` });
  if (email) params.set('de', email);
  const res = await fetch(`https://api.mymemory.translated.net/get?${params}`, { signal: AbortSignal.timeout(15000) });
  return res.json();
}

/** Split on sentence ends so each piece is under the limit. */
export function splitForLimit(text, max) {
  if (text.length <= max) return [text];
  const sentences = text.match(/[^.!?。！？]+[.!?。！？]*\s*/g) || [text];
  const parts = [];
  let cur = '';
  for (const s of sentences) {
    if ((cur + s).length > max && cur) { parts.push(cur.trim()); cur = ''; }
    if (s.length > max) { for (let i = 0; i < s.length; i += max) parts.push(s.slice(i, i + max)); continue; }
    cur += s;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}
