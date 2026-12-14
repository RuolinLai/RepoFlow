// Image extraction (DESIGN.md 4.2 steps 1-3): find every image in a README,
// turn relative paths into full URLs and drop badges and icons.

import { stripCode, refDefs } from './markdown.js';

// Hosts and paths that only ever serve badges, counters, stats cards or donation buttons.
const BADGE = new RegExp([
  'shields\\.io', 'badgen\\.net', 'badge', 'travis-ci', 'circleci\\.com', 'codecov\\.io', 'coveralls\\.io',
  'star-history\\.com', 'api\\.star-history', 'contrib\\.rocks', 'contributors-img', 'opencollective\\.com',
  'github-readme-stats', 'readme-typing-svg', 'komarev\\.com', 'visitor', 'hits\\.seeyoufarm', 'profile-counter',
  'buymeacoffee', 'ko-fi\\.com', 'liberapay', 'patreon', 'paypal', 'sponsor', 'trendshift\\.io', 'producthunt\\.com/widgets',
  'repobeats', 'deepwiki\\.com', 'gitter\\.im', 'discord(app)?\\.com/api', 'img\\.youtube\\.com/vi/[^/]+/default',
  'skillicons\\.dev', 'devicons', 'simpleicons',
].join('|'), 'i');
// SVGs are almost always icons or logos, and data: URLs are tiny inline images.
const NOT_A_PICTURE = new RegExp(`${BADGE.source}|\\.svg(\\?|#|$)|^data:`, 'i');

/** Badges, counters and donation buttons: the reader removes these from the README. */
export const isBadge = url => BADGE.test(url);

/**
 * @param {string} readme
 * @param {{ owner: string, repo: string, branch?: string, readmePath?: string }} ctx
 *   readmePath: where the README sits in the repo (relative images resolve from its folder)
 * @returns {{ url: string, alt: string, index: number, declaredWidth: number | null }[]}
 */
export function extractImages(readme, { owner, repo, branch = 'HEAD', readmePath = 'README.md' }) {
  const md = stripCode(readme || '');
  const defs = refDefs(md);
  const found = [];

  // ![alt](url "title")
  for (const m of md.matchAll(/!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^)]*["'])?\s*\)/g))
    found.push({ pos: m.index, alt: m[1], src: m[2], width: null });
  // ![alt][ref]  and  ![alt][]
  for (const m of md.matchAll(/!\[([^\]]*)\]\[([^\]]*)\]/g)) {
    const src = defs.get((m[2] || m[1]).toLowerCase());
    if (src) found.push({ pos: m.index, alt: m[1], src, width: null });
  }
  // <img src="..." width="...">
  for (const m of md.matchAll(/<img\b[^>]*>/gi)) {
    const tag = m[0];
    const src = attr(tag, 'src');
    if (!src) continue;
    const w = parseInt(attr(tag, 'width') || '', 10);
    found.push({ pos: m.index, alt: attr(tag, 'alt') || '', src, width: Number.isFinite(w) && !/%/.test(attr(tag, 'width')) ? w : null });
  }

  found.sort((a, b) => a.pos - b.pos);
  const base = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/`;
  const dir = readmePath.includes('/') ? readmePath.slice(0, readmePath.lastIndexOf('/') + 1) : '';

  const seen = new Set();
  const images = [];
  for (const f of found) {
    const url = resolveUrl(f.src, base, dir);
    if (!url || seen.has(url) || NOT_A_PICTURE.test(url)) continue;
    seen.add(url);
    images.push({ url, alt: f.alt.trim(), index: images.length, declaredWidth: f.width });
  }
  return images;
}

function attr(tag, name) {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return m ? (m[1] ?? m[2] ?? m[3]).trim() : null;
}

/** Make an image path absolute. GitHub "blob" page links become raw file links. */
export function resolveUrl(src, base, dir = '') {
  let u = src.trim().replace(/&amp;/g, '&');
  if (!u || u.startsWith('#')) return null;
  if (u.startsWith('//')) u = 'https:' + u;

  if (/^https?:\/\//i.test(u)) {
    // github.com/owner/repo/blob/branch/path  ->  raw.githubusercontent.com/owner/repo/branch/path
    const blob = u.match(/^https?:\/\/github\.com\/([^/]+\/[^/]+)\/(?:blob|raw)\/(.+?)(\?.*)?$/i);
    if (blob) return `https://raw.githubusercontent.com/${blob[1]}/${blob[2]}`;
    return u;
  }
  if (/^[a-z]+:/i.test(u)) return null; // mailto:, data:, etc.

  // Relative path: resolve against the README's folder; a leading "/" means the repo root.
  const path = u.startsWith('/') ? u.slice(1) : dir + u;
  const parts = [];
  for (const p of path.split('/')) {
    if (p === '..') parts.pop();
    else if (p !== '.' && p !== '') parts.push(p);
  }
  return base + parts.join('/');
}
