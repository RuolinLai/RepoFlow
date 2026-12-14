// Masonry layout (greedy algorithm):
// each new card goes into the column that is currently shortest. A card already
// placed keeps its column, so loading more cards, or one card changing height,
// only moves cards up or down, never across.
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
 * @param {(number|undefined)[]} [pinned]  the column a card already has, by index
 * @returns {{ positions: { x: number, y: number, column: number }[], height: number }}
 */
export function layoutMasonry(heights, columns, columnWidth, gap, pinned = []) {
  const columnHeights = new Array(columns).fill(0);
  const positions = heights.map((h, i) => {
    // Its own column, or the shortest one; on a tie the leftmost, so rows fill left to right.
    let shortest = 0;
    if (pinned[i] >= 0 && pinned[i] < columns) shortest = pinned[i];
    else for (let c = 1; c < columns; c++) if (columnHeights[c] < columnHeights[shortest]) shortest = c;
    const pos = { x: shortest * (columnWidth + gap), y: columnHeights[shortest], column: shortest };
    columnHeights[shortest] += h + gap;
    return pos;
  });
  const height = Math.max(0, ...columnHeights.map(h => h - gap));
  return { positions, height };
}
