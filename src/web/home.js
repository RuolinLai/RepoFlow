// Home page (DESIGN.md 2.1): a row of channels, then an endless masonry feed of repo cards.
import { createFeed } from './feed.js';
import { createCard } from './card.js';
import { masonryGrid } from './masonry-grid.js';
import { remember } from './repos.js';
import { CATEGORIES } from './categories.js';
import { categoryHref } from './router.js';
import { t, contentLang } from './i18n.js';
import { markSeen } from './history.js';

export function createHome() {
  const view = document.getElementById('home');
  const grid = document.getElementById('grid');
  const status = document.getElementById('status');
  const sentinel = document.getElementById('sentinel');
  const chips = document.getElementById('chips');

  const relayout = masonryGrid(grid);

  // ---------- seen cards ----------
  // A card fully on screen for over a second counts as seen (DESIGN.md 3.2): the
  // next visit shows it after the ones not seen yet.
  const timers = new Map();
  const seenObserver = new IntersectionObserver(entries => {
    for (const e of entries) {
      const card = e.target;
      if (e.isIntersecting && !view.hidden) {
        if (!timers.has(card)) timers.set(card, setTimeout(() => {
          timers.delete(card);
          seenObserver.unobserve(card);
          markSeen(card.dataset.id);
        }, 1000));
      } else {
        clearTimeout(timers.get(card));
        timers.delete(card);
      }
    }
  }, { threshold: 1 });

  // ---------- channels ----------
  const chipLinks = new Map();
  for (const c of [{ id: null, label: { zh: t('forYou'), en: t('forYou') } }, ...CATEGORIES]) {
    const a = document.createElement('a');
    a.className = 'chip';
    a.href = categoryHref(c.id);
    a.textContent = c.label[contentLang()];
    chips.append(a);
    chipLinks.set(c.id, a);
  }

  // ---------- endless loading ----------
  let category;
  let feed = null;
  let loading = false;
  let generation = 0; // a channel switch makes a running load drop its result

  function reset(next) {
    category = next;
    feed = createFeed(next);
    generation++;
    loading = false;
    seenObserver.disconnect();
    for (const tm of timers.values()) clearTimeout(tm);
    timers.clear();
    grid.replaceChildren();
    grid.style.height = '';
    status.textContent = '';
    for (const [id, a] of chipLinks) a.classList.toggle('active', id === next);
  }

  async function loadMore() {
    if (loading || feed.done || view.hidden) return;
    const g = generation;
    loading = true;
    status.textContent = t('loading');
    try {
      const repos = await feed.next();
      if (g !== generation) return;
      for (const repo of repos) {
        remember(repo);
        const card = createCard(repo, relayout);
        card.dataset.id = repo.id;
        grid.append(card);
        seenObserver.observe(card);
      }
      relayout();
      status.textContent = feed.done ? (grid.children.length ? t('end') : t('emptyChannel')) : '';
    } catch (e) {
      console.error(e);
      if (g === generation) status.textContent = t('error');
    } finally {
      if (g === generation) loading = false;
    }
    // If the page is still not full, keep going.
    if (g === generation && !feed.done && !view.hidden && sentinel.getBoundingClientRect().top < innerHeight + 800) loadMore();
  }

  new IntersectionObserver(entries => {
    if (entries.some(e => e.isIntersecting)) loadMore();
  }, { rootMargin: '800px 0px' }).observe(sentinel);

  // ---------- showing and hiding ----------
  // The feed stays in the page while a detail page is open, so coming back
  // finds it exactly where it was.
  let savedScroll = 0;
  return {
    /** @param {string|null} next the channel */
    show(next = null) {
      document.title = 'RepoFlow';
      view.hidden = false;
      if (feed && next === category) {
        scrollTo(0, savedScroll);
      } else {
        reset(next);
        scrollTo(0, 0);
      }
      loadMore();
    },
    hide() {
      if (!view.hidden) savedScroll = scrollY;
      view.hidden = true;
    },
  };
}
