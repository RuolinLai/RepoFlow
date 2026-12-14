/*
  Translation test, step 4: build compare.html from samples.json.

  The page shows each paragraph with the Argos (LibreTranslate) and MyMemory
  translations, runs Chrome's built-in Translator API in the browser, and lets
  the reader pick the best translation for each row.

  Run:  node make-compare.mjs
  Then: python -m http.server 8000   and open http://localhost:8000/compare.html in desktop Chrome
*/
import { readFile, writeFile } from 'node:fs/promises';

const samples = JSON.parse(await readFile(new URL('./samples.json', import.meta.url), 'utf8'));
const data = JSON.stringify(samples).replace(/</g, '\\u003c');

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>翻译方案对比</title>
<style>
  :root { --line: #e3e3e0; --muted: #6b6b66; --pick: #e8f1ff; --pick-line: #3b82f6; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 15px/1.6 system-ui, "Microsoft YaHei", sans-serif; color: #1f1f1d; background: #fafaf8; }
  header { position: sticky; top: 0; z-index: 1; background: #fff; border-bottom: 1px solid var(--line); padding: 16px 32px; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  .sub { color: var(--muted); margin: 0 0 12px; }
  .bar { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
  button { font: inherit; padding: 6px 14px; border: 1px solid var(--line); border-radius: 8px; background: #fff; cursor: pointer; }
  button.primary { background: #1f1f1d; color: #fff; border-color: #1f1f1d; }
  button:disabled { opacity: .5; cursor: default; }
  #status { color: var(--muted); }
  #tally { margin-left: auto; font-variant-numeric: tabular-nums; }
  main { padding: 16px 32px 64px; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; background: #fff; }
  th, td { border: 1px solid var(--line); padding: 10px 12px; vertical-align: top; text-align: left; }
  th { background: #f3f3f0; font-weight: 600; position: sticky; top: 117px; }
  td.src .repo { display: block; font-size: 12px; color: var(--muted); margin-bottom: 4px; }
  td.cand { cursor: pointer; }
  td.cand:hover { background: #f6f9ff; }
  td.cand.picked { background: var(--pick); outline: 2px solid var(--pick-line); outline-offset: -2px; }
  td.cand.empty { color: var(--muted); font-style: italic; cursor: default; }
  .dir { display: inline-block; font-size: 12px; padding: 0 6px; border-radius: 4px; background: #f3f3f0; margin-left: 6px; }
</style>
</head>
<body>
<header>
  <h1>翻译方案对比</h1>
  <p class="sub">点击你觉得翻得最好的那一格，每行选一个。全部选完后点“复制结果”，粘贴给 Claude。</p>
  <div class="bar">
    <button class="primary" id="run">运行 Chrome 内置翻译</button>
    <span id="status">需要电脑版 Chrome 138 或更新的版本</span>
    <span id="tally"></span>
    <button id="copy">复制结果</button>
  </div>
</header>
<main>
  <table>
    <colgroup><col style="width:25%"><col><col><col></colgroup>
    <thead><tr><th>原文</th><th>Argos（LibreTranslate）</th><th>MyMemory</th><th>Chrome 内置翻译</th></tr></thead>
    <tbody id="rows"></tbody>
  </table>
</main>
<script>
const samples = ${data};
const COLS = ['argos', 'mymemory', 'chrome'];
const NAMES = { argos: 'Argos', mymemory: 'MyMemory', chrome: 'Chrome' };
const rows = document.getElementById('rows');
const status = document.getElementById('status');

function cell(s, i, key) {
  const td = document.createElement('td');
  td.className = 'cand';
  td.dataset.i = i; td.dataset.key = key;
  const text = s[key];
  if (text) td.textContent = text;
  else { td.textContent = key === 'chrome' ? '尚未运行' : '翻译失败'; td.classList.add('empty'); }
  return td;
}

function render() {
  rows.replaceChildren(...samples.map((s, i) => {
    const tr = document.createElement('tr');
    const src = document.createElement('td');
    src.className = 'src';
    const repo = document.createElement('span');
    repo.className = 'repo';
    repo.textContent = s.repo;
    const dir = document.createElement('span');
    dir.className = 'dir';
    dir.textContent = s.from === 'en' ? '英 → 中' : '中 → 英';
    repo.append(dir);
    src.append(repo, s.text);
    tr.append(src, ...COLS.map(k => cell(s, i, k)));
    if (s.pick) tr.querySelector('[data-key="' + s.pick + '"]').classList.add('picked');
    return tr;
  }));
  tally();
}

function tally() {
  const n = { argos: 0, mymemory: 0, chrome: 0 };
  samples.forEach(s => s.pick && n[s.pick]++);
  const done = samples.filter(s => s.pick).length;
  document.getElementById('tally').textContent =
    '已选 ' + done + ' / ' + samples.length + '　·　' + COLS.map(k => NAMES[k] + ' ' + n[k]).join('　');
}

rows.addEventListener('click', e => {
  const td = e.target.closest('td.cand');
  if (!td || td.classList.contains('empty')) return;
  const s = samples[td.dataset.i];
  s.pick = s.pick === td.dataset.key ? null : td.dataset.key;
  render();
});

document.getElementById('run').addEventListener('click', async e => {
  const btn = e.currentTarget;
  if (!('Translator' in self)) {
    status.textContent = '这个浏览器没有内置翻译接口（需要电脑版 Chrome 138 或更新的版本）';
    return;
  }
  btn.disabled = true;
  const translators = {};
  try {
    for (const [from, to] of [['en', 'zh'], ['zh', 'en']]) {
      const avail = await Translator.availability({ sourceLanguage: from, targetLanguage: to });
      status.textContent = '准备 ' + from + ' → ' + to + ' 模型（' + avail + '）…';
      if (avail === 'unavailable') throw new Error(from + ' → ' + to + ' 不支持');
      translators[from + to] = await Translator.create({
        sourceLanguage: from, targetLanguage: to,
        monitor(m) { m.addEventListener('downloadprogress', ev => {
          status.textContent = '下载 ' + from + ' → ' + to + ' 模型 ' + Math.round(ev.loaded * 100) + '%';
        }); },
      });
    }
    const t0 = performance.now();
    for (const [i, s] of samples.entries()) {
      status.textContent = '翻译中 ' + (i + 1) + ' / ' + samples.length;
      s.chrome = await translators[s.from + s.to].translate(s.text);
      render();
    }
    status.textContent = 'Chrome 翻译完成，用时 ' + ((performance.now() - t0) / 1000).toFixed(1) + ' 秒';
  } catch (err) {
    status.textContent = '出错了：' + err.message;
    btn.disabled = false;
  }
});

document.getElementById('copy').addEventListener('click', async () => {
  const out = samples.map(s => ({ repo: s.repo, from: s.from, text: s.text.slice(0, 40), chrome: s.chrome || null, pick: s.pick || null }));
  await navigator.clipboard.writeText(JSON.stringify(out));
  status.textContent = '已复制，可以粘贴给 Claude 了';
});

render();
</script>
</body>
</html>`;

await writeFile(new URL('./compare.html', import.meta.url), html);
console.log('compare.html written');
