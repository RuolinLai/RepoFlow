/*
  Translation test, step 1: collect sample paragraphs from real READMEs.

  Picks a few English and Chinese projects, keeps only prose paragraphs
  (no code, tables, images or badges) and writes samples.json.

  Run:  node fetch-samples.mjs
*/
import { writeFile } from 'node:fs/promises';

const REPOS = [
  // English READMEs -> translate to Chinese
  'localsend/localsend',
  'excalidraw/excalidraw',
  'ollama/ollama',
  'jesseduffield/lazygit',
  'AppFlowy-IO/AppFlowy',
  // Chinese READMEs -> translate to English
  'Anduin2017/HowToCook',
  'lyswhut/lx-music-desktop',
  'ruanyf/weekly',
];
const PER_REPO = 5;      // paragraphs per project
const MAX_CHARS = 400;   // cut long paragraphs

const isChinese = s => (s.match(/[一-鿿]/g) || []).length / s.length > 0.2;

// Turn one markdown block into plain text, or null if it is not prose.
function toProse(block) {
  const t = block.trim();
  if (!t) return null;
  if (/^(#|\||>|<|!\[|\[!\[|---|===|\* \* \*)/.test(t)) return null; // heading, table, quote, html, image, badge, rule
  const lines = t.split('\n').filter(l => !/^\s*\[[^\]]+\]:\s*\S+/.test(l)); // drop [ref]: url definitions
  if (!lines.length) return null;
  // Lists of short items are navigation or a table of contents, not prose.
  const items = lines.filter(l => /^\s*([-*+]|\d+\.)\s+/.test(l));
  if (items.length >= 3 && items.join('').length / items.length < 30) return null;
  let s = lines
    .map(l => l.replace(/^\s*([-*+]|\d+\.)\s+/, ''))  // list markers
    .join(' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')              // images
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')           // links -> text
    .replace(/<[^>]+>/g, '')                           // inline html
    .replace(/(\*\*|__|\*|_)(.+?)\1/g, '$2')           // bold / italic
    .replace(/\s+/g, ' ')
    .trim();
  const min = isChinese(s) ? 15 : 40;
  if (s.length < min || /https?:\/\//.test(s)) return null;
  if (!/[.。!！?？,，:：]/.test(s)) return null; // no punctuation: a nav bar or a title row
  return s.length > MAX_CHARS ? s.slice(0, MAX_CHARS) + '…' : s;
}

function paragraphs(md) {
  const noCode = md.replace(/```[\s\S]*?```/g, '\n\n').replace(/~~~[\s\S]*?~~~/g, '\n\n');
  return noCode.split(/\n\s*\n/).map(toProse).filter(Boolean);
}

const samples = [];
for (const repo of REPOS) {
  const res = await fetch(`https://api.github.com/repos/${repo}/readme`, {
    headers: { 'User-Agent': 'translation-test', Accept: 'application/vnd.github.raw' },
  });
  if (!res.ok) { console.warn(`skip ${repo}: ${res.status}`); continue; }
  const paras = paragraphs(await res.text()).slice(0, PER_REPO);
  for (const text of paras) {
    const from = isChinese(text) ? 'zh' : 'en';
    samples.push({ repo, from, to: from === 'zh' ? 'en' : 'zh', text });
  }
  console.log(`${repo}: ${paras.length} paragraphs`);
}

await writeFile(new URL('./samples.json', import.meta.url), JSON.stringify(samples, null, 2));
console.log(`\n${samples.length} samples -> samples.json`);
