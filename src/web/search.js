// Search. GitHub's search finds any public repo; the ones already
// in the pool come first, with their cover and translated summary. The others
// get their README's first picture as a cover (or a template cover) and GitHub's
// own description, and open in the detail page straight from GitHub's data
// (src/web/repos.js fromGitHub); opening one asks for it to join the pool.
// Results come 30 at a time; scrolling to the end loads the next page, up to
// GitHub's limit of 1000. Unsigned GitHub search allows 10 searches a minute per visitor.
import { createCard } from './card.js';
import { masonryGrid } from './masonry-grid.js';
import { getRepo, remember, fromGitHub, withReadmeCover } from './repos.js';
import { t } from './i18n.js';
import { coverSizeOk } from '../extract/cover.js';

const PER_PAGE = 30;
const MAX_RESULTS = 1000; // GitHub search never goes past the first 1000
const WAIT_MS = 60_000;   // after hitting the rate limit
const MEASURE_MS = 2500;  // how long a cover may take to tell its size
// A page of results takes a few seconds (search, READMEs, cover sizes), so the next
// one starts loading while the reader is still this far from the end.
const AHEAD_PX = 2400;

/**
 * A README picture's size is known only once it loads. Loading it before the card
 * is shown keeps the card from changing height, and the grid from moving, later.
 * Too slow, and the card finds out by itself (card.js).
 */
function measureCover(repo) {
  if (!repo.cover?.url || repo.cover.aspectRatio) return Promise.resolve(repo);
  return new Promise(resolve => {
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    let late = false;
    const timer = setTimeout(() => { late = true; resolve(repo); }, MEASURE_MS);
    const finish = ok => {
      if (late) return; // the card is already showing and measures it itself
      clearTimeout(timer);
      const { naturalWidth: w, naturalHeight: h } = img;
      if (ok && coverSizeOk(w, h)) repo.cover.aspectRatio = Math.round((w / h) * 1000) / 1000;
      else repo.cover = null; // broken or a badge-sized picture: the template cover
      resolve(repo);
    };
    img.onload = () => finish(true);
    img.onerror = () => finish(false);
    img.src = repo.cover.url;
  });
}

export function createSearch() {
  const view = document.getElementById('search');
  const title = document.getElementById('search-title');
  const grid = document.getElementById('search-grid');
  const status = document.getElementById('search-status');
  const sentinel = document.getElementById('search-sentinel');
  const relayout = masonryGrid(grid);

  let shownFor = null;
  let loadId = 0;
  let savedScroll = 0;
  // The search being shown: its next page, and what is already on screen.
  let q = '';
  let page = 0;
  let done = true;
  let loading = false;
  let shownIds = new Set();
  let retry = null;

  function start(next) {
    loadId++;
    clearTimeout(retry);
    retry = null;
    shownFor = next;
    q = next;
    page = 0;
    done = !next;
    loading = false;
    shownIds = new Set();
    savedScroll = 0;
    scrollTo(0, 0);
    grid.replaceChildren();
    grid.style.height = '';
    title.textContent = next ? t('searchTitle', { q: next }) : '';
    status.textContent = next ? t('searching') : t('searchHint');
    loadMore();
  }

  /** The next page of results; scrolling near the end asks for another. */
  async function loadMore() {
    if (loading || done || view.hidden) return;
    const n = loadId;
    loading = true;
    status.textContent = t('searching');
    try {
      const res = await fetch(`https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&per_page=${PER_PAGE}&page=${page + 1}`, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (res.status === 403 || res.status === 429) throw Object.assign(new Error('rate limit'), { limit: true });
      if (!res.ok) throw new Error(`search ${res.status}`);
      const { items = [], total_count: total = 0 } = await res.json();
      if (n !== loadId) return;
      page++;
      done = items.length < PER_PAGE || page * PER_PAGE >= Math.min(total, MAX_RESULTS);
      // Pages can overlap when GitHub's ranking shifts between requests.
      const found = items.filter(it => !it.archived && !it.fork).map(fromGitHub).filter(r => !shownIds.has(r.id));
      for (const r of found) shownIds.add(r.id);
      // The pool's copy has the cover and translations; on each page those come first.
      const pooled = await Promise.all(found.map(r => getRepo(r.id, { poolOnly: true }).catch(() => null)));
      if (n !== loadId) return;
      const inPool = pooled.filter(Boolean);
      const rest = await Promise.all(found.filter((r, i) => !pooled[i]).map(r => withReadmeCover(r).then(measureCover)));
      if (n !== loadId) return;
      for (const r of rest) remember(r);
      for (const repo of [...inPool, ...rest]) grid.append(createCard(repo, relayout));
      relayout();
      status.textContent = !done ? '' : grid.children.length ? t('end') : t('searchNone');
    } catch (e) {
      if (n !== loadId) return;
      console.error(e);
      if (!page) shownFor = null; // nothing shown: let the same search be tried again
      if (e.limit && page) {
        // Results are on screen: wait out the limit, then carry on by itself.
        status.textContent = t('searchLimitMore');
        retry = setTimeout(() => { retry = null; loading = false; loadMore(); }, WAIT_MS);
        return;
      }
      status.textContent = e.limit ? t('searchLimit') : t('error');
    } finally {
      if (n === loadId && !retry) loading = false;
    }
    // If the page is still not full, keep going.
    if (n === loadId && !done && !view.hidden && sentinel.getBoundingClientRect().top < innerHeight + AHEAD_PX) loadMore();
  }

  new IntersectionObserver(entries => {
    if (entries.some(e => e.isIntersecting)) loadMore();
  }, { rootMargin: `${AHEAD_PX}px 0px` }).observe(sentinel);

  return {
    show(next) {
      document.title = `${next || t('search')} · RepoFlow`;
      view.hidden = false;
      if (next === shownFor) {
        scrollTo(0, savedScroll);
        loadMore();
      } else {
        start(next);
      }
    },
    hide() {
      if (!view.hidden) savedScroll = scrollY;
      view.hidden = true;
    },
  };
}
