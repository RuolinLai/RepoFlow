// Cover selection (DESIGN.md 4.2 steps 3-6): measure the candidate images,
// prefer screenshots and demos, avoid logos and text banners. Returns null
// when nothing is good enough, and the card then gets a template cover.

const MIN_WIDTH = 300;
const MIN_RATIO = 0.5;   // taller than 1:2 is a phone strip or a long infographic
const MAX_RATIO = 3.5;   // wider than 3.5:1 is a banner
const MIN_SCORE = 0;     // below this the template cover looks better
const MAX_PROBES = 8;    // network requests per repo

const GOOD_WORDS = /screen[-_ ]?shot|screenshot|screen|demo|preview|showcase|example|snapshot|overview|usage|interface|\bui\b|\bapp\b|gameplay|in[-_ ]?action|截图|演示|预览|效果/i;
const BAD_WORDS = /logo|icon|banner|header|title|brand|wordmark|avatar|favicon|emblem|mascot|social[-_ ]?preview|og[-_ ]?image/i;
// Charts and diagrams mean nothing to a non-developer at card size.
const CHART_WORDS = /chart|benchmark|(?<!photo)graph|plot|diagram|architecture|comparison|perf(ormance)?[-_]|metrics|stats|flow[-_]?chart|性能|对比|架构/i;
const NEVER = /qr[-_ ]?code|qr\b|qq[-_ ]?group|qqgroup|wechat|weixin|alipay|donat|sponsor|二维码|赞赏|微信|支付宝|群/i;

/** The words a candidate is judged by: its file name and alt text. */
function words(c) {
  let name = c.url;
  try { name = decodeURIComponent(new URL(c.url).pathname.split('/').pop()); } catch { /* keep the url */ }
  return `${name} ${c.alt || ''}`;
}

/**
 * Whether an image belongs in the reader's gallery (DESIGN.md 2.2). Looser than
 * the cover rules: charts and diagrams are fine to look at on the detail page,
 * but logos, QR codes and small icons are not pictures of the project.
 */
export function isGalleryImage(c) {
  const w = words(c);
  if (NEVER.test(w) || BAD_WORDS.test(w)) return false;
  // A declared width is the display size, not the picture's: phone shots are often shown at 200px.
  // The page measures the real size, so here only icon-sized ones are dropped.
  return !(c.declaredWidth != null && c.declaredWidth < ICON_WIDTH);
}
const ICON_WIDTH = 120;

/**
 * A quick cover for a repo outside the pool (search results, DESIGN.md 2.4): the
 * first picture in the README, skipping logos, QR codes and icons. No size is
 * known yet: the card checks it when the image loads (coverSizeOk).
 * @returns {{ url: string } | null}
 */
export function firstCover(candidates) {
  const c = candidates.find(isGalleryImage);
  return c ? { url: c.url } : null;
}

/** Whether a loaded image is big enough and not a banner or a strip, by the cover rules. */
export function coverSizeOk(w, h) {
  const ratio = w / h;
  return w >= MIN_WIDTH && ratio >= MIN_RATIO && ratio <= MAX_RATIO;
}

/** Score from the name and position only, used to decide which images to measure first. */
export function nameScore(c) {
  const w = words(c);
  if (NEVER.test(w)) return -Infinity;
  let s = 0;
  if (GOOD_WORDS.test(w)) s += 3;
  if (BAD_WORDS.test(w)) s -= 3;
  if (CHART_WORDS.test(w)) s -= 4;
  if (/\.gif(\?|$)/i.test(c.url)) s += 1;  // animated demos
  if (c.index < 3) s += 1;                 // the cover is usually near the top
  if (c.declaredWidth != null && c.declaredWidth < 200) s -= 4; // shown small on purpose: an icon
  return s;
}

/** Full score once the size is known, or -Infinity if the image cannot be a cover. */
export function coverScore(c) {
  const s = nameScore(c);
  if (!c.size || s === -Infinity) return -Infinity;
  const { w, h } = c.size;
  const ratio = w / h;
  if (w < MIN_WIDTH || ratio < MIN_RATIO || ratio > MAX_RATIO) return -Infinity;
  let score = s;
  if (w >= 800) score += 1;
  if (ratio >= 1.2 && ratio <= 2) score += 1;    // fits a card nicely
  if (ratio > 2.4) score -= 2;                   // wide text banner
  return score;
}

/**
 * @param {{ url: string, alt: string, index: number, declaredWidth: number | null }[]} candidates from extractImages
 * @param {(url: string) => Promise<{ w: number, h: number } | null>} probe measures one image
 * @returns {Promise<{ url: string, width: number, height: number, aspectRatio: number } | null>}
 */
export async function chooseCover(candidates, probe) {
  const order = candidates
    .filter(c => nameScore(c) > -Infinity)
    .sort((a, b) => nameScore(b) - nameScore(a) || a.index - b.index)
    .slice(0, MAX_PROBES);

  const sizes = await Promise.all(order.map(c => probe(c.url).catch(() => null)));
  let best = null;
  order.forEach((c, i) => {
    const scored = { ...c, size: sizes[i] };
    const score = coverScore(scored);
    if (score >= MIN_SCORE && (!best || score > best.score)) best = { ...scored, score };
  });
  if (!best) return null;
  const { w, h } = best.size;
  return { url: best.url, width: w, height: h, aspectRatio: Math.round((w / h) * 1000) / 1000 };
}
