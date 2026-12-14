// "界面预览" (detail page, DESIGN.md 2.2 and §7): lays out the README's pictures
// by how many there are and whether they are mostly phone screenshots.
//
//   0             nothing
//   1             full width, the whole picture (tall ones are scaled down, never cropped)
//   2             one row, same height, widths follow each picture's shape
//   3 or more     mosaic: the first (the cover) large on the left, two stacked on the right;
//                 the block takes the large picture's shape, so it is not cropped;
//                 past 3, the third tile says "+N" and opens the rest
//   mostly tall   (phone screenshots) one row of up to 4, same height, "+N" on the last

const PORTRAIT = 0.9;   // width / height below this is a tall picture
const ROW_MAX = 4;
const MIN_PICTURE = 300; // same limit as covers (src/extract/cover.js)
const MOSAIC_MIN = 1.6;  // the mosaic block's shape stays between these
const MOSAIC_MAX = 3.2;

/**
 * @param {{ ratio: number }[]} images  ratio = width / height, measured
 * @returns {{ kind: 'none' | 'one' | 'row' | 'mosaic', show: number, more: number, ratio?: number }}
 *   show: how many pictures get a tile; more: how many are left for the "+N" tile
 */
export function chooseLayout(images) {
  const n = images.length;
  if (n === 0) return { kind: 'none', show: 0, more: 0 };
  const portrait = images.filter(i => i.ratio < PORTRAIT).length > n / 2;
  if (portrait) {
    const show = Math.min(n, ROW_MAX);
    return { kind: 'row', show, more: n - show };
  }
  if (n === 1) return { kind: 'one', show: 1, more: 0 };
  if (n === 2) return { kind: 'row', show: 2, more: 0 };
  // Large tile: 2/3 of the width, both rows. The block's shape is the large picture's shape × 1.5,
  // so each small tile (1/3 wide, half as tall) has that same shape too.
  // A very wide or square first picture is cropped a little rather than making the block a strip or a wall.
  const ratio = Math.min(Math.max(images[0].ratio * 1.5, MOSAIC_MIN), MOSAIC_MAX);
  return { kind: 'mosaic', show: 3, more: n - 3, ratio };
}

/** Loads the pictures, drops icons and broken links, returns the rest with their shape. */
export async function measure(pictures, { timeout = 8000 } = {}) {
  const sized = await Promise.all(pictures.map(p => new Promise(resolve => {
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    const done = ok => {
      clearTimeout(timer);
      const r = img.naturalWidth / img.naturalHeight;
      resolve(ok && img.naturalWidth >= MIN_PICTURE && r >= 0.4 && r <= 4 ? { ...p, ratio: r } : null);
    };
    const timer = setTimeout(() => done(false), timeout);
    img.onload = () => done(true);
    img.onerror = () => done(false);
    img.src = p.url;
  })));
  return sized.filter(Boolean);
}

/**
 * Fills the section with the chosen layout.
 * @param {HTMLElement} box  the gallery's container
 * @param {{ url: string, alt: string, ratio: number }[]} images
 * @param {(index: number) => void} open  opens the lightbox at a picture
 * @param {(n: number) => string} moreLabel  text of the "+N" tile
 */
export function renderGallery(box, images, open, moreLabel) {
  const layout = chooseLayout(images);
  box.className = `gallery g-${layout.kind}`;
  box.replaceChildren();
  box.style.aspectRatio = layout.ratio ? layout.ratio.toFixed(3) : '';
  images.slice(0, layout.show).forEach((p, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tile';
    b.style.setProperty('--r', p.ratio.toFixed(3));
    const img = document.createElement('img');
    img.src = p.url;
    img.alt = p.alt || '';
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    b.append(img);
    if (layout.more && i === layout.show - 1) {
      const more = document.createElement('span');
      more.className = 'more';
      more.textContent = moreLabel(layout.more);
      b.append(more);
    }
    b.addEventListener('click', () => open(i));
    box.append(b);
  });
  return layout;
}
