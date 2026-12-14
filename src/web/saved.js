// "My saves" (DESIGN.md 2.3): the repos the signed-in user saved, newest first,
// as the same cards as the home feed.
import { createCard } from './card.js';
import { masonryGrid } from './masonry-grid.js';
import { getRepo } from './repos.js';
import { onUser, signIn } from './auth.js';
import { savedIds, changeCount } from './reactions.js';
import { toast } from './toast.js';
import { t } from './i18n.js';

export function createSaved() {
  const view = document.getElementById('saved');
  const grid = document.getElementById('saved-grid');
  const status = document.getElementById('saved-status');
  const relayout = masonryGrid(grid);

  // What the grid shows now: whose saves, as of which change. Coming back from a
  // detail page with nothing changed keeps the grid and its scroll position.
  let shownFor = null;
  let loadId = 0;
  let stop = null;
  let savedScroll = 0;

  async function load(user) {
    const key = user ? `${user.uid}#${changeCount()}` : 'none';
    if (key === shownFor) return;
    const n = ++loadId;
    shownFor = null;
    savedScroll = 0;
    scrollTo(0, 0);
    grid.replaceChildren();
    grid.style.height = '';
    status.replaceChildren();

    if (!user) {
      shownFor = key;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn primary';
      b.textContent = t('signIn');
      b.addEventListener('click', () => signIn().catch(e => { console.error(e); toast(t('signInFailed')); }));
      status.append(text(t('savedSignedOut')), b);
      return;
    }

    status.append(text(t('loading')));
    try {
      const ids = await savedIds(user.uid);
      // A repo that has left the pool is skipped rather than shown broken.
      const repos = (await Promise.all(ids.map(id => getRepo(id).catch(() => null)))).filter(Boolean);
      if (n !== loadId) return;
      for (const repo of repos) grid.append(createCard(repo, relayout));
      relayout();
      status.replaceChildren(text(repos.length ? '' : t('savedEmpty')));
      shownFor = key;
    } catch (e) {
      console.error(e);
      if (n === loadId) status.replaceChildren(text(t('error')));
    }
  }

  return {
    show() {
      document.title = `${t('mySaves')} · RepoFlow`;
      view.hidden = false;
      scrollTo(0, savedScroll);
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
