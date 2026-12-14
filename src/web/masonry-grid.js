// Keeps a grid of cards laid out as masonry (src/web/masonry.js) as the window changes.
import { columnCount, layoutMasonry } from './masonry.js';

const GAP = 18;

/** @returns {() => void} lays the cards out again (call after adding cards) */
export function masonryGrid(grid) {
  let frame = 0;
  function relayout() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const width = grid.clientWidth;
      if (!width) return; // hidden: keep the old layout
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
  return relayout;
}
