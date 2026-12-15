// App shell: sidebar (pages, account, language), search bar, and routing between
// the home feed, search results, the profile, the interests page and the detail page (src/web/router.js).
import './style.css';
import { createHome } from './home.js';
import { createSearch } from './search.js';
import { createProfile } from './profile.js';
import { createInterestsPage } from './interests-page.js';
import { parseRoute, searchHref, meHref } from './router.js';
import { onUser, signIn } from './auth.js';
import { toast } from './toast.js';
import { t, contentLang, setLang } from './i18n.js';

// ---------- static text ----------
setLang(contentLang());
const byId = id => document.getElementById(id);
byId('nav-home').textContent = t('explore');
byId('nav-me').textContent = t('me');
byId('nav-stats').textContent = t('statsNav');
byId('data-from').textContent = t('dataFrom');
const langToggle = byId('lang-toggle');
langToggle.setAttribute('aria-label', t('language'));
for (const b of langToggle.querySelectorAll('button')) {
  const on = b.dataset.lang === contentLang();
  b.classList.toggle('on', on);
  b.setAttribute('aria-pressed', String(on));
  b.addEventListener('click', () => {
    if (b.dataset.lang === contentLang()) return;
    setLang(b.dataset.lang);
    location.reload(); // simplest way to redraw everything in the new language; the route is in the URL
  });
}

// ---------- search bar ----------
const searchInput = byId('search-input');
searchInput.placeholder = t('searchPlaceholder');
byId('search-submit').setAttribute('aria-label', t('search'));
byId('search-form').addEventListener('submit', e => {
  e.preventDefault();
  const q = searchInput.value.trim();
  if (q) location.hash = searchHref(q);
  searchInput.blur();
});

// ---------- account (sidebar) ----------
const account = byId('account');
const statsLink = document.querySelector('.side-link[data-route="interests"]');
onUser(user => {
  statsLink.hidden = !user; // Statistics only signed in
  if (!user) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn primary big login';
    b.textContent = t('signIn');
    b.addEventListener('click', () => signIn().catch(e => { console.error(e); toast(t('signInFailed')); }));
    account.replaceChildren(b, Object.assign(document.createElement('p'), { className: 'login-why', textContent: t('loginWhy') }));
    return;
  }
  const a = document.createElement('a');
  a.className = 'who-link';
  a.href = meHref('saves');
  const who = document.createElement('span');
  who.className = 'who';
  if (user.photoURL) {
    const img = document.createElement('img');
    img.src = user.photoURL;
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    who.append(img);
  } else {
    who.textContent = (user.displayName || user.email || '?').slice(0, 1).toUpperCase();
  }
  const name = document.createElement('span');
  name.className = 'who-name';
  name.textContent = user.displayName || user.email || '';
  a.append(who, name);
  account.replaceChildren(a);
});

// ---------- routing ----------
const home = createHome();
const search = createSearch();
const profile = createProfile();
const interests = createInterestsPage();
const lists = { home, search, me: profile, interests };
// The reader (marked, DOMPurify) loads only when a detail page is first opened.
let detail = null;
const loadDetail = async () => (detail ??= (await import('./detail.js')).createDetail());
let previous = null;
let routing = 0;

async function route() {
  const r = parseRoute(location.hash);
  // The previous page is a list, so "back" can return to it with its scroll position.
  const fromHome = previous in lists;
  previous = r.name;
  const n = ++routing;
  // Hide the lists first: each one saves its scroll position as it hides, and that
  // must happen before the layout below changes and the browser resets the scroll.
  for (const [name, view] of Object.entries(lists)) if (name !== r.name) view.hide();

  // The detail page has its own header; the sidebar and search bar make way.
  document.body.classList.toggle('on-detail', r.name === 'repo');
  // The profile's header runs up under the search bar, which stays clear until the page scrolls.
  document.body.classList.toggle('on-me', r.name === 'me');
  for (const a of document.querySelectorAll('.side-link')) a.classList.toggle('active', a.dataset.route === r.name);
  searchInput.value = r.name === 'search' ? r.q : '';
  if (r.name === 'repo') {
    const d = await loadDetail();
    if (n === routing) d.show(r.id, { fromHome });
    return;
  }
  detail?.hide();
  if (r.name === 'home') home.show(r.category, r.level);
  else if (r.name === 'search') search.show(r.q);
  else if (r.name === 'interests') interests.show();
  else profile.show(r.tab);
  requestAnimationFrame(onScroll); // a page that opens at the top fires no scroll event
}

// The search bar over the profile's header: clear at the top, lightly frosted while
// the header is still under it, then the usual white once the tabs reach it.
const topBar = document.querySelector('.top');
// Its height, for the profile's header (which starts under it) and the tabs (which stick below it).
new ResizeObserver(() => document.documentElement.style.setProperty('--top-h', `${topBar.offsetHeight}px`)).observe(topBar);
function onScroll() {
  const head = document.querySelector('#me:not([hidden]) .me-head.on');
  document.body.classList.toggle('scrolled', scrollY > 8);
  // the white sheet covers the header's last 24px
  document.body.classList.toggle('past-head', !head || head.getBoundingClientRect().bottom - 24 <= topBar.offsetHeight);
}
addEventListener('scroll', onScroll, { passive: true });

// Each list restores its own scroll position.
history.scrollRestoration = 'manual';
addEventListener('hashchange', route);
route();
