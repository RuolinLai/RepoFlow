// Home page: an endless masonry feed of repo cards.
import './style.css';
import { createFeed } from './feed.js';
import { createCard } from './card.js';
import { columnCount, layoutMasonry } from './masonry.js';
import { t, contentLang, setLang } from './i18n.js';

const GAP = 18;
const grid = document.getElementById('grid');
const status = document.getElementById('status');
const sentinel = document.getElementById('sentinel');

// ---------- static text ----------
function renderText() {
  setLang(contentLang());
  document.getElementById('tagline').textContent = t('tagline');
  document.getElementById('data-from').textContent = t('dataFrom');
  document.getElementById('lang-switch').textContent = t('switchTo');
}
renderText();
document.getElementById('lang-switch').addEventListener('click', () => {
  setLang(contentLang() === 'zh' ? 'en' : 'zh');
  location.reload(); // simplest way to redraw every card in the new language
});

// ---------- layout ----------
let frame = 0;
function relayout() {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    const cards = [...grid.children];
    const width = grid.clientWidth;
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
  if (loading || feed.done) return;
  loading = true;
  status.textContent = t('loading');
  try {
    const repos = await feed.next();
    for (const repo of repos) grid.append(createCard(repo, relayout));
    relayout();
    status.textContent = feed.done ? t('end') : '';
  } catch (e) {
    console.error(e);
    status.textContent = t('error');
  } finally {
    loading = false;
  }
  // If the page is still not full, keep going.
  if (!feed.done && sentinel.getBoundingClientRect().top < innerHeight + 800) loadMore();
}

new IntersectionObserver(entries => {
  if (entries.some(e => e.isIntersecting)) loadMore();
}, { rootMargin: '800px 0px' }).observe(sentinel);
