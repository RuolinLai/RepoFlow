// Profile: who is signed in, and the repos they saved, liked or opened,
// newest first, as the same cards as the home feed. Three tabs: #/me, #/me/likes
// and #/me/history. History needs no sign-in: it is kept in this browser and,
// signed in, on the account too (history.js).
import { createCard } from './card.js';
import { masonryGrid } from './masonry-grid.js';
import { getRepo } from './repos.js';
import { onUser, signIn, signOutUser } from './auth.js';
import { reactedIds, changeCount } from './reactions.js';
import { meHref } from './router.js';
import { openedIds, historyIds, seenTimes } from './history.js';
import { loadIndex, signalsFrom } from './feed.js';
import { interestProfile, topInterests } from '../rank/mix.js';
import { CATEGORIES } from './categories.js';
import { channelIcon } from './template-cover.js';
import { pickedChannels, setPickedChannels, channelPicker } from './interests.js';
import { toast } from './toast.js';
import { t, contentLang } from './i18n.js';

export function createProfile() {
  const view = document.getElementById('me');
  const head = document.getElementById('me-head');
  const tabs = document.getElementById('me-tabs');
  const interests = document.getElementById('me-interests');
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

  // ---------- "Your interests": what the home feed's interest list is built from ----------
  // The same profile as src/web/feed.js: saves, likes and opened pages, plus the
  // channels picked by hand, which can be changed here.
  async function paintInterests(lists, n) {
    const entries = await loadIndex();
    if (n !== loadId) return;
    if (!entries) { interests.hidden = true; return; }
    const byId = new Map(entries.map(e => [e.id, e]));
    const signals = signalsFrom(lists);

    const title = document.createElement('h2');
    title.textContent = t('interestsTitle');
    const seen = document.createElement('span');
    seen.className = 'int-seen';
    seen.textContent = t('seenCount', { n: seenTimes().size });
    const head = document.createElement('div');
    head.className = 'int-head';
    head.append(title, seen);
    const why = document.createElement('p');
    why.className = 'int-why';
    why.textContent = t('interestsWhy');
    const body = document.createElement('div');
    body.className = 'int-body';

    const draw = () => {
      const top = topInterests(interestProfile(signals, byId, pickedChannels() || []));
      if (!top.channels.length && !top.topics.length) {
        body.replaceChildren(Object.assign(document.createElement('p'), { className: 'int-empty', textContent: t('interestsEmpty') }));
        return;
      }
      const bars = document.createElement('div');
      bars.className = 'int-bars';
      const max = top.channels[0]?.[1] || 1;
      for (const [id, w] of top.channels.slice(0, 5)) {
        const c = CATEGORIES.find(x => x.id === id);
        if (!c) continue;
        const row = document.createElement('div');
        row.className = `int-row ch-${id}`;
        const label = document.createElement('span');
        label.className = 'int-label';
        label.append(channelIcon(id, 'pick-icon'), Object.assign(document.createElement('span'), { textContent: c.label[contentLang()] }));
        const track = document.createElement('span');
        track.className = 'int-track';
        const fill = document.createElement('span');
        fill.className = 'int-fill';
        fill.style.width = `${Math.max(6, Math.round((w / max) * 100))}%`;
        track.append(fill);
        row.append(label, track);
        bars.append(row);
      }
      const chips = document.createElement('div');
      chips.className = 'int-topics';
      for (const [topic] of top.topics.slice(0, 10)) chips.append(Object.assign(document.createElement('span'), { className: 'tag', textContent: `#${topic}` }));
      for (const [lang] of top.langs.slice(0, 3)) chips.append(Object.assign(document.createElement('span'), { className: 'tag lang', textContent: lang }));
      body.replaceChildren(
        section(t('interestsChannels'), bars.childElementCount ? bars : null),
        section(t('interestsTopics'), chips.childElementCount ? chips : null),
      );
    };
    draw();

    const pick = section(t('interestsPick'), channelPicker(pickedChannels() || [], ids => { setPickedChannels(ids); draw(); }));
    pick.classList.add('int-pick');
    interests.replaceChildren(head, why, body, pick);
    interests.hidden = false;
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
      const [saves, likes, opened] = await Promise.all([
        user ? reactedIds(user.uid, 'saves') : [],
        user ? reactedIds(user.uid, 'likes') : [],
        historyIds(user),
      ]);
      if (n !== loadId) return;
      counts = { saves: saves.length, likes: likes.length, history: opened.length };
      paintHead(user, counts);
      paintInterests({ saves, likes, opened: openedIds() }, n).catch(e => console.warn('interests not shown', e));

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

/** A small titled block of the interests panel; empty content shows a dash. */
function section(title, content) {
  const box = document.createElement('div');
  box.className = 'int-col';
  const h = document.createElement('h3');
  h.textContent = title;
  box.append(h, content || Object.assign(document.createElement('p'), { className: 'int-none', textContent: '—' }));
  return box;
}

function text(s) {
  const p = document.createElement('p');
  p.textContent = s;
  return p;
}
