// Profile: who is signed in, and the repos they saved, liked or opened,
// newest first, as the same cards as the home feed. Three tabs: #/me, #/me/likes
// and #/me/history. Signed out every list shows as empty, though the history is
// still kept in this browser for the home feed (history.js).
import { createCard } from './card.js';
import { masonryGrid } from './masonry-grid.js';
import { getRepo } from './repos.js';
import { loadIndex } from './feed.js';
import { onUser, signIn, signOutUser } from './auth.js';
import { reactedTimes, changeCount } from './reactions.js';
import { meHref } from './router.js';
import { openedIds, historyIds } from './history.js';
import { toast } from './toast.js';
import { t, contentLang } from './i18n.js';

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

  // The header, like a profile in a social app: the avatar, blurred, fills the
  // background; name, email and join date beside the avatar; the three counts
  // below it, each a link to its tab. Signed out it is the same page with a
  // stand-in avatar, every count at 0 and a sign-in button. It is built once per person; after
  // that only the counts and the active tab change.
  let headFor;
  let statNums = {};
  let statLinks = {};

  function paintHead(user, counts) {
    for (const [kind, a] of Object.entries(tabLinks)) {
      a.textContent = t(TAB_LABEL[kind]);
      a.classList.toggle('active', kind === tab);
    }
    const who = user ? `${user.uid}|${user.photoURL}|${user.displayName}` : '';
    if (who !== headFor) {
      headFor = who;
      buildHead(user);
      // the search bar and the tabs' corners follow the header's height (main.js)
      dispatchEvent(new Event('scroll'));
    }
    for (const kind of Object.keys(statNums)) {
      statNums[kind].textContent = counts?.[kind] != null ? String(counts[kind]) : '–';
      statLinks[kind].classList.toggle('active', kind === tab);
    }
  }

  function buildHead(user) {
    head.classList.add('on');
    const bg = el('div', 'me-bg');
    const avatar = el('div', 'me-avatar');
    const info = el('div', 'me-info');
    let action;

    if (user) {
      // Blurred, a small photo looks the same as a large one; the avatar itself
      // asks Google for 400px instead of the 96px it serves by default.
      if (user.photoURL) {
        bg.append(img(user.photoURL));
        avatar.append(img(user.photoURL.replace(/=s\d+-c$/, '=s400-c')));
      } else {
        avatar.textContent = (user.displayName || user.email || '?').slice(0, 1).toUpperCase();
      }
      info.append(el('h1', '', user.displayName || user.email || ''));
      if (user.displayName && user.email) info.append(el('p', 'me-sub', user.email));
      const created = user.metadata?.creationTime && new Date(user.metadata.creationTime);
      if (created && !isNaN(created)) {
        const date = created.toLocaleDateString(contentLang() === 'zh' ? 'zh-CN' : 'en', { year: 'numeric', month: 'long' });
        const chips = el('div', 'me-chips');
        chips.append(el('span', 'me-chip', t('joined', { date })));
        info.append(chips);
      }
      action = el('button', 'me-out', t('signOut'));
      action.addEventListener('click', () => signOutUser());
    } else {
      // Signed out: the same page with every count at 0, and a sign-in button.
      avatar.classList.add('blank');
      avatar.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.5" r="4"/><path d="M4.5 20.5c1.2-3.8 4-5.6 7.5-5.6s6.3 1.8 7.5 5.6"/></svg>';
      info.append(el('h1', '', t('notSignedIn')));
      action = el('button', 'me-out me-in', t('signIn'));
      action.addEventListener('click', () => signIn().catch(e => { console.error(e); toast(t('signInFailed')); }));
    }
    action.type = 'button';

    const top = el('div', 'me-top');
    top.append(avatar, info);
    const stats = el('nav', 'me-stats');
    statNums = {};
    statLinks = {};
    for (const kind of Object.keys(TAB_LABEL)) {
      const a = el('a', 'me-stat');
      a.href = meHref(kind);
      statNums[kind] = el('b', '', '–');
      a.append(statNums[kind], el('span', '', t(TAB_LABEL[kind])));
      statLinks[kind] = a;
      stats.append(a);
    }
    const bar = el('div', 'me-bar');
    bar.append(stats, action);
    head.replaceChildren(bg, top, bar);
  }

  /**
   * Where to stand while another tab loads: no lower than the point where the tabs
   * reach the search bar, so they stay in view. The page is held tall enough to
   * stand there while the grid is empty.
   */
  function scrollForTabs() {
    tabs.style.position = 'static';
    const natural = tabs.getBoundingClientRect().top + scrollY;
    tabs.style.position = '';
    const target = Math.max(0, Math.round(natural - document.querySelector('.top').offsetHeight));
    const y = Math.min(scrollY, target);
    const viewTop = view.getBoundingClientRect().top + scrollY;
    view.style.minHeight = y > 0 ? `${target + innerHeight - viewTop}px` : '';
    return y;
  }

  /** Repo cards for these ids, in order; a repo that has left the pool is skipped rather than shown broken. */
  /** @param {{ poolOnly?: boolean }} [opts] poolOnly: skip repos no longer in the pool, without asking GitHub */
  async function showRepos(ids, n, emptyKey, { poolOnly = false } = {}) {
    const repos = (await Promise.all(ids.map(id => getRepo(id, { poolOnly }).catch(() => null)))).filter(Boolean);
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
    const key = !user ? `none#${tab}`
      : tab === 'history' ? `${user.uid}#history#${history.join()}` : `${user.uid}#${tab}#${changeCount()}`;
    if (key === shownFor) {
      // Back from a detail page: the grid stays, but that page is now in the history.
      if (user && tab !== 'history') {
        const n = loadId;
        poolHistory(user).then(ids => {
          if (n !== loadId || !counts) return;
          counts = { ...counts, history: ids.length };
          paintHead(user, counts);
        }).catch(e => console.warn(e));
      }
      return;
    }
    const n = ++loadId;
    shownFor = null;
    if (!user) {
      // Signed out every list is empty (the history kept in this browser is not shown).
      paintHead(null, { saves: 0, likes: 0, history: 0 });
      const y = scrollForTabs();
      grid.replaceChildren();
      grid.style.height = '';
      scrollTo(0, y);
      savedScroll = y;
      status.replaceChildren(text(t('meSignedOut')));
      shownFor = key;
      return;
    }
    if (countsFor !== (user?.uid ?? null)) counts = null; // someone else's counts
    countsFor = user?.uid ?? null;
    paintHead(user, counts);
    const y = scrollForTabs();
    grid.replaceChildren();
    grid.style.height = '';
    scrollTo(0, y);
    savedScroll = y;
    status.replaceChildren(text(t('loading')));

    try {
      const [savedAt, likedAt, opened] = await Promise.all([
        reactedTimes(user.uid, 'saves'),
        reactedTimes(user.uid, 'likes'),
        poolHistory(user),
      ]);
      const [saves, likes] = [savedAt, likedAt].map(pairs => pairs.map(([id]) => id));
      if (n !== loadId) return;
      counts = { saves: saves.length, likes: likes.length, history: opened.length };
      paintHead(user, counts);

      const [ids, emptyKey] = tab === 'history' ? [opened, 'historyEmpty']
        : tab === 'likes' ? [likes, 'likesEmpty'] : [saves, 'savedEmpty'];
      if (await showRepos(ids, n, emptyKey, { poolOnly: tab === 'history' })) shownFor = key;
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
      // Coming back to the profile restores where it was; switching tabs stays put
      // (load keeps the tabs in view).
      if (view.hidden) {
        view.hidden = false;
        scrollTo(0, savedScroll);
      }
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

/**
 * The History tab's ids, less the repos that have left the pool since they were
 * opened (jobs/expire.js): they would each cost a GitHub call, and the count
 * would not match the cards. Without the feed index, every id is kept (the cards
 * are still read from the pool only).
 */
async function poolHistory(user) {
  const [ids, entries] = await Promise.all([historyIds(user), loadIndex()]);
  if (!entries) return ids;
  const pool = new Set(entries.map(e => e.id));
  return ids.filter(id => pool.has(id));
}

function text(s) {
  const p = document.createElement('p');
  p.textContent = s;
  return p;
}

function el(tag, className, content) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (content != null) e.textContent = content;
  return e;
}

function img(src) {
  const i = document.createElement('img');
  i.src = src;
  i.alt = '';
  i.referrerPolicy = 'no-referrer';
  return i;
}
