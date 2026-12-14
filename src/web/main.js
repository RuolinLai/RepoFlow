// App shell: header (account, language switch) and routing between the home
// feed, the saved list and the detail page (src/web/router.js).
import './style.css';
import { createHome } from './home.js';
import { createSaved } from './saved.js';
import { parseRoute } from './router.js';
import { onUser, signIn, signOutUser } from './auth.js';
import { toast } from './toast.js';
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
document.getElementById('saved-title').textContent = t('mySaves');

// ---------- account ----------
const savedLink = document.getElementById('saved-link');
savedLink.textContent = t('mySaves');
const account = document.getElementById('account');

function accountButton(text, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'lang-switch';
  b.textContent = text;
  b.addEventListener('click', onClick);
  return b;
}

onUser(user => {
  savedLink.hidden = !user;
  if (!user) {
    account.replaceChildren(accountButton(t('signIn'), () =>
      signIn().catch(e => { console.error(e); toast(t('signInFailed')); })));
    return;
  }
  const who = document.createElement('span');
  who.className = 'who';
  who.title = user.displayName || user.email || '';
  if (user.photoURL) {
    const img = document.createElement('img');
    img.src = user.photoURL;
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    who.append(img);
  } else {
    who.textContent = (user.displayName || user.email || '?').slice(0, 1).toUpperCase();
  }
  account.replaceChildren(who, accountButton(t('signOut'), () => signOutUser()));
});

// ---------- routing ----------
const home = createHome();
const saved = createSaved();
// The reader (marked, DOMPurify) loads only when a detail page is first opened.
let detail = null;
const loadDetail = async () => (detail ??= (await import('./detail.js')).createDetail());
let previous = null;
let routing = 0;

async function route() {
  const r = parseRoute(location.hash);
  // The previous page is a list, so "back" can return to it with its scroll position.
  const fromHome = previous === 'home' || previous === 'saved';
  previous = r.name;
  const n = ++routing;
  // The detail page carries the site name in its own header.
  document.body.classList.toggle('on-detail', r.name === 'repo');
  if (r.name === 'repo') {
    home.hide();
    saved.hide();
    const d = await loadDetail();
    if (n === routing) d.show(r.id, { fromHome });
  } else if (r.name === 'saved') {
    detail?.hide();
    home.hide();
    saved.show();
  } else {
    detail?.hide();
    saved.hide();
    home.show();
  }
}

// The feed restores its own scroll position.
history.scrollRestoration = 'manual';
addEventListener('hashchange', route);
route();
