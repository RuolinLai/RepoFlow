// Search (DESIGN.md 2.4). GitHub's search finds any public repo; the ones already
// in the pool come first, with their cover and translated summary. The others
// get their README's first picture as a cover (or a template cover) and GitHub's
// own description, and open in the detail page straight from GitHub's data
// (src/web/repos.js fromGitHub); opening one asks for it to join the pool.
// Unsigned GitHub search allows 10 searches a minute per visitor.
import { createCard } from './card.js';
import { masonryGrid } from './masonry-grid.js';
import { getRepo, remember, fromGitHub, withReadmeCover } from './repos.js';
import { t } from './i18n.js';

const PER_PAGE = 30;

export function createSearch() {
  const view = document.getElementById('search');
  const title = document.getElementById('search-title');
  const grid = document.getElementById('search-grid');
  const status = document.getElementById('search-status');
  const relayout = masonryGrid(grid);

  let shownFor = null;
  let loadId = 0;
  let savedScroll = 0;

  async function run(q) {
    const n = ++loadId;
    shownFor = q;
    savedScroll = 0;
    scrollTo(0, 0);
    grid.replaceChildren();
    grid.style.height = '';
    title.textContent = q ? t('searchTitle', { q }) : '';
    if (!q) {
      status.textContent = t('searchHint');
      return;
    }
    status.textContent = t('searching');
    try {
      const res = await fetch(`https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&per_page=${PER_PAGE}`, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (res.status === 403 || res.status === 429) throw Object.assign(new Error('rate limit'), { limit: true });
      if (!res.ok) throw new Error(`search ${res.status}`);
      const { items = [] } = await res.json();
      const found = items.filter(it => !it.archived && !it.fork).map(fromGitHub);
      // The pool's copy has the cover and translations.
      const pooled = await Promise.all(found.map(r => getRepo(r.id, { poolOnly: true }).catch(() => null)));
      if (n !== loadId) return;
      const inPool = pooled.filter(Boolean);
      const rest = await Promise.all(found.filter((r, i) => !pooled[i]).map(withReadmeCover));
      if (n !== loadId) return;
      for (const r of rest) remember(r);
      for (const repo of [...inPool, ...rest]) grid.append(createCard(repo, relayout));
      relayout();
      status.textContent = found.length ? '' : t('searchNone');
    } catch (e) {
      if (n !== loadId) return;
      console.error(e);
      shownFor = null; // let the same search be tried again
      status.textContent = e.limit ? t('searchLimit') : t('error');
    }
  }

  return {
    show(q) {
      document.title = `${q || t('search')} · RepoFlow`;
      view.hidden = false;
      if (q === shownFor) scrollTo(0, savedScroll);
      else run(q);
    },
    hide() {
      if (!view.hidden) savedScroll = scrollY;
      view.hidden = true;
    },
  };
}
