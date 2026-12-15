// Home page: an endless masonry feed of repo cards. The channel and the
// "how hard to start" filter are picked in the filter menu next to the search
// bar; both live in the URL (router.js).
import { createFeed, needsWelcome } from './feed.js';
import { channelPicker, setPickedChannels } from './interests.js';
import { createCard } from './card.js';
import { masonryGrid } from './masonry-grid.js';
import { remember } from './repos.js';
import { CATEGORIES } from './categories.js';
import { LEVELS } from '../extract/difficulty.js';
import { categoryHref } from './router.js';
import { t, contentLang } from './i18n.js';
import { markSeen } from './history.js';

export function createHome() {
  const view = document.getElementById('home');
  const grid = document.getElementById('grid');
  const status = document.getElementById('status');
  const sentinel = document.getElementById('sentinel');

  const relayout = masonryGrid(grid);

  // ---------- seen cards ----------
  // A card at least half on screen for over half a second counts as seen, so
  // cards scrolled past quickly count too: the next visit shows them after the
  // ones not seen yet.
  const timers = new Map();
  const seenObserver = new IntersectionObserver(entries => {
    for (const e of entries) {
      const card = e.target;
      if (e.isIntersecting && e.intersectionRatio >= 0.5 && !view.hidden) {
        if (!timers.has(card)) timers.set(card, setTimeout(() => {
          timers.delete(card);
          seenObserver.unobserve(card);
          markSeen(card.dataset.id);
        }, 500));
      } else {
        clearTimeout(timers.get(card));
        timers.delete(card);
      }
    }
  }, { threshold: 0.5 });

  // ---------- filter menu (right of the search bar) ----------
  // The channel and the "how hard to start" filter, in one menu.
  const filterBox = document.getElementById('filter');
  const filterBtn = document.getElementById('filter-btn');
  const filterMenu = document.getElementById('filter-menu');
  const filterLabel = document.getElementById('filter-label');
  filterLabel.textContent = t('filter');

  function menuGroup(title, items) {
    const group = document.createElement('div');
    group.className = 'filter-group';
    const h = document.createElement('p');
    h.className = 'filter-title';
    h.textContent = title;
    const options = document.createElement('div');
    options.className = 'filter-options';
    const links = new Map();
    for (const [id, text] of items) {
      const a = document.createElement('a');
      a.className = 'filter-option';
      a.textContent = text;
      options.append(a);
      links.set(id, a);
    }
    group.append(h, options);
    filterMenu.append(group);
    return links;
  }
  const channelLinks = menuGroup(t('filterChannel'),
    [[null, t('forYou')], ...CATEGORIES.map(c => [c.id, c.label[contentLang()]])]);
  const levelLinks = menuGroup(t('levelFilter'),
    [[null, t('levelAll')], ...LEVELS.map(id => [id, t(`levelShort_${id}`)])]);

  const setMenu = open => {
    filterMenu.hidden = !open;
    filterBtn.setAttribute('aria-expanded', String(open));
  };
  filterBtn.addEventListener('click', () => setMenu(filterMenu.hidden));
  filterMenu.addEventListener('click', e => { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('click', e => { if (!filterBox.contains(e.target)) setMenu(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') setMenu(false); });

  // ---------- first visit: pick some channels ----------
  // Before any like, save or opened page the interest list is empty. A first
  // visit is asked for a few channels instead, which start it (src/rank/mix.js).
  const welcome = document.getElementById('welcome');
  let wantWelcome = false;
  let welcomeChecked = false;
  const paintWelcome = () => { welcome.hidden = !(wantWelcome && !category && !level); };

  function buildWelcome() {
    let picks = [];
    const h = document.createElement('h2');
    h.textContent = t('welcomeTitle');
    const p = document.createElement('p');
    p.textContent = t('welcomeText');
    const done = document.createElement('button');
    done.type = 'button';
    done.className = 'btn primary';
    done.textContent = t('welcomeDone');
    done.disabled = true;
    const skip = document.createElement('button');
    skip.type = 'button';
    skip.className = 'btn outline';
    skip.textContent = t('welcomeSkip');
    const actions = document.createElement('div');
    actions.className = 'welcome-actions';
    actions.append(skip, done);
    const picker = channelPicker([], ids => { picks = ids; done.disabled = !ids.length; });
    const close = () => { wantWelcome = false; paintWelcome(); };
    done.addEventListener('click', () => {
      setPickedChannels(picks);
      close();
      reset(category, level); // rank again, with the picks
      loadMore();
    });
    skip.addEventListener('click', () => { setPickedChannels([]); close(); });
    welcome.replaceChildren(h, p, picker, actions);
  }

  async function checkWelcome() {
    if (welcomeChecked) return paintWelcome();
    welcomeChecked = true;
    try { wantWelcome = await needsWelcome(); } catch { wantWelcome = false; }
    if (wantWelcome) buildWelcome();
    paintWelcome();
  }

  // ---------- endless loading ----------
  let category;
  let level;
  let feed = null;
  let loading = false;
  let generation = 0; // a channel switch makes a running load drop its result

  function reset(next, nextLevel) {
    category = next;
    level = nextLevel;
    feed = createFeed(next, nextLevel);
    generation++;
    loading = false;
    seenObserver.disconnect();
    for (const tm of timers.values()) clearTimeout(tm);
    timers.clear();
    grid.replaceChildren();
    grid.style.height = '';
    status.textContent = '';
    // A channel keeps the level filter, and the other way round.
    for (const [id, a] of channelLinks) {
      a.href = categoryHref(id, nextLevel);
      a.classList.toggle('active', id === next);
    }
    for (const [id, a] of levelLinks) {
      a.href = categoryHref(next, id);
      a.classList.toggle('active', id === nextLevel);
    }
    // The button names the filters in use, if any.
    const picked = [next && channelLinks.get(next), nextLevel && levelLinks.get(nextLevel)]
      .filter(Boolean).map(a => a.textContent);
    filterLabel.textContent = picked.length ? picked.join(' · ') : t('filter');
    filterBtn.classList.toggle('on', picked.length > 0);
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
        const card = createCard(repo, relayout, { reason: feed.reasonFor?.(repo.id) });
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
    /**
     * @param {string|null} next the channel
     * @param {string|null} nextLevel the "how hard to start" filter
     */
    show(next = null, nextLevel = null) {
      document.title = 'RepoFlow';
      view.hidden = false;
      filterBox.hidden = false;
      if (feed && next === category && nextLevel === level) {
        scrollTo(0, savedScroll);
      } else {
        reset(next, nextLevel);
        scrollTo(0, 0);
      }
      checkWelcome();
      loadMore();
    },
    hide() {
      if (!view.hidden) savedScroll = scrollY;
      view.hidden = true;
      filterBox.hidden = true;
      setMenu(false);
    },
  };
}
