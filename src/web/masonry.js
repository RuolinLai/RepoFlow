// Masonry layout (DESIGN.md section 7, greedy algorithm):
// each card goes into the column that is currently shortest.
// Pure functions, no DOM, so they can be unit-tested.

/** How many columns fit: 3 to 5 on a desktop, fewer on narrow windows. */
export function columnCount(width) {
  if (width < 560) return 1;
  if (width < 860) return 2;
  if (width < 1180) return 3;
  if (width < 1520) return 4;
  return 5;
}

/**
 * Place cards of known heights into columns, greedily.
 * @param {number[]} heights  card heights in order
 * @param {number} columns
 * @param {number} columnWidth
 * @param {number} gap  space between cards, horizontally and vertically
 * @returns {{ positions: { x: number, y: number, column: number }[], height: number }}
 */
export function layoutMasonry(heights, columns, columnWidth, gap) {
  const columnHeights = new Array(columns).fill(0);
  const positions = heights.map(h => {
    // The shortest column; on a tie the leftmost, so rows fill left to right.
    let shortest = 0;
    for (let c = 1; c < columns; c++) if (columnHeights[c] < columnHeights[shortest]) shortest = c;
    const pos = { x: shortest * (columnWidth + gap), y: columnHeights[shortest], column: shortest };
    columnHeights[shortest] += h + gap;
    return pos;
  });
  const height = Math.max(0, ...columnHeights.map(h => h - gap));
  return { positions, height };
}
