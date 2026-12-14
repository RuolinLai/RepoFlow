// App shell: header, language switch and routing between the home feed and
// the detail page (src/web/router.js).
import './style.css';
import { createHome } from './home.js';
import { parseRoute } from './router.js';
import { t, contentLang, setLang } from './i18n.js';

// ---------- static text ----------
setLang(contentLang());
document.getElementById('tagline').textContent = t('tagline');
document.getElementById('data-from').textContent = t('dataFrom');
document.getElementById('lang-switch').textContent = t('switchTo');
document.getElementById('lang-switch').addEventListener('click', () => {
  setLang(contentLang() === 'zh' ? 'en' : 'zh');
  location.reload(); // simplest way to redraw everything in the new language; the route is in the URL
});

// ---------- routing ----------
const home = createHome();
// The reader (marked, DOMPurify) loads only when a detail page is first opened.
let detail = null;
const loadDetail = async () => (detail ??= (await import('./detail.js')).createDetail());
let previous = null;
let routing = 0;

async function route() {
  const r = parseRoute(location.hash);
  const fromHome = previous === 'home';
  previous = r.name;
  const n = ++routing;
  // The detail page carries the site name in its own header.
  document.body.classList.toggle('on-detail', r.name === 'repo');
  if (r.name === 'repo') {
    home.hide();
    const d = await loadDetail();
    if (n === routing) d.show(r.id, { fromHome });
  } else {
    detail?.hide();
    home.show();
  }
}

// The feed restores its own scroll position.
history.scrollRestoration = 'manual';
addEventListener('hashchange', route);
route();
