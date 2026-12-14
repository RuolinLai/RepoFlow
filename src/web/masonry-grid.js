// Keeps a grid of cards laid out as masonry (src/web/masonry.js) as the window changes.
import { columnCount, layoutMasonry } from './masonry.js';

const GAP = 18;

/** @returns {() => void} lays the cards out again (call after adding cards) */
export function masonryGrid(grid) {
  let frame = 0;
  // Each card's column, kept until the number of columns changes (window resized).
  let columnOf = new WeakMap();
  let lastCols = 0;
  function relayout() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const width = grid.clientWidth;
      if (!width) return; // hidden: keep the old layout
      const cards = [...grid.children];
      const cols = columnCount(width);
      if (cols !== lastCols) columnOf = new WeakMap();
      lastCols = cols;
      const colWidth = (width - GAP * (cols - 1)) / cols;
      for (const c of cards) c.style.width = `${colWidth}px`;
      const heights = cards.map(c => c.offsetHeight); // read all, then write all: one reflow
      const { positions, height } = layoutMasonry(heights, cols, colWidth, GAP, cards.map(c => columnOf.get(c)));
      cards.forEach((c, i) => {
        columnOf.set(c, positions[i].column);
        c.style.transform = `translate(${positions[i].x}px, ${positions[i].y}px)`;
        c.classList.add('placed');
      });
      grid.style.height = `${height}px`;
    });
  }
  new ResizeObserver(relayout).observe(grid);
  return relayout;
}
