// Rule-based content extraction from a README (DESIGN.md section 4).
// Used by the daily GitHub Actions job and by the website for search results.

export { extractSummary } from './summary.js';
export { extractImages, resolveUrl, isBadge } from './images.js';
export { chooseCover, coverScore, nameScore, isGalleryImage, firstCover, coverSizeOk } from './cover.js';
export { imageSize, probeImage } from './image-size.js';
export { buildToc } from './toc.js';
export { slugify, headingIds } from './markdown.js';
export { detectLang, TRANSLATABLE } from './language.js';

import { extractSummary } from './summary.js';
import { extractImages } from './images.js';
import { chooseCover } from './cover.js';
import { probeImage } from './image-size.js';

/**
 * Everything a card needs, from one README.
 * @param {string} readme
 * @param {{ owner: string, repo: string, branch?: string, readmePath?: string, about?: string }} ctx
 * @param {{ probe?: (url: string) => Promise<{ w: number, h: number } | null> }} [opts]
 */
export async function extractCard(readme, ctx, { probe = probeImage } = {}) {
  const summary = extractSummary(readme, ctx.about);
  const images = extractImages(readme, ctx);
  const cover = await chooseCover(images, probe);
  return { summary, cover, imageCount: images.length };
}
