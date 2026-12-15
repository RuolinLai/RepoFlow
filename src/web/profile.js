// Profile: who is signed in, and the repos they saved, liked or opened,
// newest first, as the same cards as the home feed. Three tabs: #/me, #/me/likes
// and #/me/history. History needs no sign-in: it is kept in this browser and,
// signed in, on the account too (history.js).
import { createCard } from './card.js';
import { masonryGrid } from './masonry-grid.js';
import { getRepo } from './repos.js';
import { onUser, signIn, signOutUser } from './auth.js';
import { reactedTimes, changeCount } from './reactions.js';
import { meHref } from './router.js';
import { openedIds, historyIds } from './history.js';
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
  const TAB_LABEL = { saves: 'tabSaves', likes: 'tabLikes', history: 'tabHistory' };
  for (const kind of Object.keys(TAB_LABEL)) {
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
    for (const [kind, a] of Object.entries(tabLinks)) {
      const label = t(TAB_LABEL[kind]);
      a.textContent = counts?.[kind] != null ? `${label} ${counts[kind]}` : label;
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

  /** Repo cards for these ids, in order; a repo that has left the pool is skipped rather than shown broken. */
  async function showRepos(ids, n, emptyKey) {
    const repos = (await Promise.all(ids.map(id => getRepo(id).catch(() => null)))).filter(Boolean);
    if (n !== loadId) return false;
    for (const repo of repos) grid.append(createCard(repo, relayout));
    relayout();
    status.replaceChildren(text(repos.length ? '' : t(emptyKey)));
    return true;
  }

  // Every tab shows its count, all the time: the three lists are read together on
  // each load, and the last counts stay up while the next ones load.
  let counts = null;
  let countsFor;

  async function load(user) {
    const history = openedIds();
    const key = tab === 'history' ? `${user?.uid}#history#${history.join()}`
      : user ? `${user.uid}#${tab}#${changeCount()}` : `none#${tab}`;
    if (key === shownFor) {
      // Back from a detail page: the grid stays, but that page is now in the history.
      if (tab !== 'history') {
        const n = loadId;
        historyIds(user).then(ids => {
          if (n !== loadId || !counts) return;
          counts = { ...counts, history: ids.length };
          paintHead(user, counts);
        }).catch(e => console.warn(e));
      }
      return;
    }
    const n = ++loadId;
    shownFor = null;
    savedScroll = 0;
    scrollTo(0, 0);
    grid.replaceChildren();
    grid.style.height = '';
    status.replaceChildren(text(t('loading')));
    if (countsFor !== (user?.uid ?? null)) counts = null; // someone else's counts
    countsFor = user?.uid ?? null;
    paintHead(user, counts);

    try {
      // Signed out there are no saves or likes, but history is kept in this browser.
      const [savedAt, likedAt, opened] = await Promise.all([
        user ? reactedTimes(user.uid, 'saves') : [],
        user ? reactedTimes(user.uid, 'likes') : [],
        historyIds(user),
      ]);
      const [saves, likes] = [savedAt, likedAt].map(pairs => pairs.map(([id]) => id));
      if (n !== loadId) return;
      counts = { saves: saves.length, likes: likes.length, history: opened.length };
      paintHead(user, counts);

      if (tab !== 'history' && !user) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn primary big';
        b.textContent = t('signIn');
        b.addEventListener('click', () => signIn().catch(e => { console.error(e); toast(t('signInFailed')); }));
        status.replaceChildren(text(t('meSignedOut')), b);
        shownFor = key;
        return;
      }
      const [ids, emptyKey] = tab === 'history' ? [opened, 'historyEmpty']
        : tab === 'likes' ? [likes, 'likesEmpty'] : [saves, 'savedEmpty'];
      if (await showRepos(ids, n, emptyKey)) shownFor = key;
    } catch (e) {
      console.error(e);
      if (n === loadId) status.replaceChildren(text(t('error')));
    }
  }

  return {
    /** @param {'saves'|'likes'|'history'} next */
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
