// Home page: an endless masonry feed of repo cards (DESIGN.md 2.1).
import { createFeed } from './feed.js';
import { createCard } from './card.js';
import { columnCount, layoutMasonry } from './masonry.js';
import { remember } from './repos.js';
import { t } from './i18n.js';

const GAP = 18;

export function createHome() {
  const view = document.getElementById('home');
  const grid = document.getElementById('grid');
  const status = document.getElementById('status');
  const sentinel = document.getElementById('sentinel');

  // ---------- layout ----------
  let frame = 0;
  function relayout() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const width = grid.clientWidth;
      if (!width) return; // hidden behind the detail page: keep the old layout
      const cards = [...grid.children];
      const cols = columnCount(width);
      const colWidth = (width - GAP * (cols - 1)) / cols;
      for (const c of cards) c.style.width = `${colWidth}px`;
      const heights = cards.map(c => c.offsetHeight); // read all, then write all: one reflow
      const { positions, height } = layoutMasonry(heights, cols, colWidth, GAP);
      cards.forEach((c, i) => {
        c.style.transform = `translate(${positions[i].x}px, ${positions[i].y}px)`;
        c.classList.add('placed');
      });
      grid.style.height = `${height}px`;
    });
  }
  new ResizeObserver(relayout).observe(grid);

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
