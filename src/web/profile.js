// Profile (DESIGN.md 2.3): who is signed in, and the repos they saved or liked,
// newest first, as the same cards as the home feed. Two tabs: #/me and #/me/likes.
import { createCard } from './card.js';
import { masonryGrid } from './masonry-grid.js';
import { getRepo } from './repos.js';
import { onUser, signIn, signOutUser } from './auth.js';
import { reactedIds, changeCount } from './reactions.js';
import { meHref } from './router.js';
import { toast } from './toast.js';
import { t } from './i18n.js';

export function createProfile() {
  const view = document.getElementById('me');
  const head = document.getElementById('me-head');
  const tabs = document.getElementById('me-tabs');
  const grid = document.getElementById('me-grid');
  const status = document.getElementById('me-status');
  const relayout = masonryGrid(grid);

  const tabLinks = {};
  for (const kind of ['saves', 'likes']) {
    const a = document.createElement('a');
    a.className = 'tab';
    a.href = meHref(kind);
    tabs.append(a);
    tabLinks[kind] = a;
  }

  let tab = 'saves';
  // What the grid shows now: whose list, which tab, as of which change. Coming back
  // from a detail page with nothing changed keeps the grid and its scroll position.
  let shownFor = null;
  let loadId = 0;
  let stop = null;
  let savedScroll = 0;

  function paintHead(user, counts) {
    tabs.hidden = !user;
    for (const [kind, a] of Object.entries(tabLinks)) {
      const label = t(kind === 'saves' ? 'tabSaves' : 'tabLikes');
      a.textContent = counts ? `${label} ${counts[kind]}` : label;
      a.classList.toggle('active', kind === tab);
    }
    if (!user) {
      head.replaceChildren();
      return;
    }
    const avatar = document.createElement('div');
    avatar.className = 'me-avatar';
    if (user.photoURL) {
      const img = document.createElement('img');
      img.src = user.photoURL;
      img.alt = '';
      img.referrerPolicy = 'no-referrer';
      avatar.append(img);
    } else {
      avatar.textContent = (user.displayName || user.email || '?').slice(0, 1).toUpperCase();
    }
    const info = document.createElement('div');
    info.className = 'me-info';
    const name = document.createElement('h1');
    name.textContent = user.displayName || user.email || '';
    const out = document.createElement('button');
    out.type = 'button';
    out.className = 'btn outline';
    out.textContent = t('signOut');
    out.addEventListener('click', () => signOutUser());
    info.append(name, out);
    head.replaceChildren(avatar, info);
  }

  async function load(user) {
    const key = user ? `${user.uid}#${tab}#${changeCount()}` : `none#${tab}`;
    if (key === shownFor) return;
    const n = ++loadId;
    shownFor = null;
    savedScroll = 0;
    scrollTo(0, 0);
    grid.replaceChildren();
    grid.style.height = '';
    status.replaceChildren();
    paintHead(user, null);

    if (!user) {
      shownFor = key;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn primary big';
      b.textContent = t('signIn');
      b.addEventListener('click', () => signIn().catch(e => { console.error(e); toast(t('signInFailed')); }));
      status.append(text(t('meSignedOut')), b);
      return;
    }

    status.append(text(t('loading')));
    try {
      const [saves, likes] = await Promise.all([reactedIds(user.uid, 'saves'), reactedIds(user.uid, 'likes')]);
      if (n !== loadId) return;
      paintHead(user, { saves: saves.length, likes: likes.length });
      const ids = tab === 'likes' ? likes : saves;
      // A repo that has left the pool is skipped rather than shown broken.
      const repos = (await Promise.all(ids.map(id => getRepo(id).catch(() => null)))).filter(Boolean);
      if (n !== loadId) return;
      for (const repo of repos) grid.append(createCard(repo, relayout));
      relayout();
      status.replaceChildren(text(repos.length ? '' : t(tab === 'likes' ? 'likesEmpty' : 'savedEmpty')));
      shownFor = key;
    } catch (e) {
      console.error(e);
      if (n === loadId) status.replaceChildren(text(t('error')));
    }
  }

  return {
    /** @param {'saves'|'likes'} next */
    show(next = 'saves') {
      document.title = `${t('me')} · RepoFlow`;
      tab = next;
      view.hidden = false;
      scrollTo(0, savedScroll);
      stop?.();
      stop = onUser(load);
    },
    hide() {
      if (!view.hidden) savedScroll = scrollY;
      view.hidden = true;
      stop?.();
      stop = null;
    },
  };
}

function text(s) {
  const p = document.createElement('p');
  p.textContent = s;
  return p;
}
