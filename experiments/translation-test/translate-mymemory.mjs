/*
  Translation test, step 3: translate samples.json with MyMemory,
  the backup service (no sign-up, but a daily character limit).

  Run:  node translate-mymemory.mjs
  Adds a "mymemory" field to each sample in samples.json.
*/
import { readFile, writeFile } from 'node:fs/promises';

const file = new URL('./samples.json', import.meta.url);
const samples = JSON.parse(await readFile(file, 'utf8'));
const code = { en: 'en', zh: 'zh-CN' };

let chars = 0;
for (const [i, s] of samples.entries()) {
  const url = 'https://api.mymemory.translated.net/get?' + new URLSearchParams({
    q: s.text,
    langpair: `${code[s.from]}|${code[s.to]}`,
  });
  const data = await (await fetch(url)).json();
  if (data.responseStatus !== 200) {
    console.warn(`[${i + 1}] failed: ${data.responseDetails}`);
    s.mymemory = null;
    continue;
  }
  s.mymemory = data.responseData.translatedText;
  chars += s.text.length;
  console.log(`[${i + 1}/${samples.length}] ${s.mymemory.slice(0, 60)}`);
  await new Promise(r => setTimeout(r, 300)); // be polite
}

await writeFile(file, JSON.stringify(samples, null, 2));
console.log(`done, ${chars} characters sent`);
