// Home page: an endless masonry feed of repo cards (DESIGN.md 2.1).
import { createFeed } from './feed.js';
import { createCard } from './card.js';
import { masonryGrid } from './masonry-grid.js';
import { remember } from './repos.js';
import { t } from './i18n.js';

export function createHome() {
  const view = document.getElementById('home');
  const grid = document.getElementById('grid');
  const status = document.getElementById('status');
  const sentinel = document.getElementById('sentinel');

  const relayout = masonryGrid(grid);

  // ---------- endless loading ----------
  const feed = createFeed();
  let loading = false;

  async function loadMore() {
    if (loading || feed.done || view.hidden) return;
    loading = true;
    status.textContent = t('loading');
    try {
      const repos = await feed.next();
      for (const repo of repos) {
        remember(repo);
        grid.append(createCard(repo, relayout));
      }
      relayout();
      status.textContent = feed.done ? t('end') : '';
    } catch (e) {
      console.error(e);
      status.textContent = t('error');
    } finally {
      loading = false;
    }
    // If the page is still not full, keep going.
    if (!feed.done && !view.hidden && sentinel.getBoundingClientRect().top < innerHeight + 800) loadMore();
  }

  new IntersectionObserver(entries => {
    if (entries.some(e => e.isIntersecting)) loadMore();
  }, { rootMargin: '800px 0px' }).observe(sentinel);

  // ---------- showing and hiding ----------
  // The feed stays in the page while a detail page is open, so coming back
  // finds it exactly where it was.
  let savedScroll = 0;
  return {
    show() {
      document.title = 'RepoFlow';
      view.hidden = false;
      scrollTo(0, savedScroll);
      loadMore();
    },
    hide() {
      if (!view.hidden) savedScroll = scrollY;
      view.hidden = true;
    },
  };
}
