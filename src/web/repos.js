// Repo documents seen so far. A card opened from the feed is already here,
// so the detail page needs no second Firestore read.
// A repo found by search but not in the pool is built from GitHub's data
// (external: true): the README's first picture as its cover (withReadmeCover),
// no translation. Opening it asks the daily job to add it to the pool (requests.js).
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase.js';
import { extractImages, firstCover } from '../extract/index.js';

const cache = new Map();

export function remember(repo) {
  // Never let GitHub's copy replace the pool's.
  const old = cache.get(repo.id);
  if (repo.external && old && !old.external) return;
  cache.set(repo.id, repo);
}

/** A GitHub API repository object, in the shape of a repos/{id} document. */
export function fromGitHub(it) {
  const owner = it.owner?.login || it.full_name.split('/')[0];
  return {
    id: `${owner}__${it.name}`.toLowerCase(),
    name: it.name,
    owner,
    fullName: it.full_name,
    url: it.html_url,
    stars: it.stargazers_count || 0,
    language: it.language || null,
    topics: it.topics || [],
    updatedAt: it.pushed_at || it.updated_at || null,
    description: it.description || '',
    summary: { original: it.description || '' },
    cover: null,
    branch: it.default_branch || 'HEAD',
    external: true,
  };
}

/**
 * The repo, or null. Not in the pool: GitHub's data, unless poolOnly.
 * @param {string} id owner__name in lower case
 */
export async function getRepo(id, { poolOnly = false } = {}) {
  const known = cache.get(id);
  if (known && !(poolOnly && known.external)) return known;
  const snap = await getDoc(doc(db, 'repos', id));
  if (snap.exists()) {
    const repo = { id: snap.id, ...snap.data(), external: false };
    remember(repo);
    return repo;
  }
  if (poolOnly) return null;
  return fetchFromGitHub(id);
}

/** A shared link to a repo outside the pool: ask GitHub (60 unsigned calls an hour per visitor). */
async function fetchFromGitHub(id) {
  const cut = id.indexOf('__'); // owner names have no underscores, repo names may
  if (cut < 1) return null;
  const res = await fetch(`https://api.github.com/repos/${encodeURIComponent(id.slice(0, cut))}/${encodeURIComponent(id.slice(cut + 2))}`, {
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  const repo = await withReadmeCover(fromGitHub(await res.json()));
  remember(repo);
  return repo;
}

/**
 * Give a repo outside the pool the first picture of its README as a cover.
 * Reads raw.githubusercontent.com (no API quota); gives up quietly after a few seconds.
 */
export async function withReadmeCover(repo) {
  if (repo.cover) return repo;
  const [owner, name] = repo.fullName.split('/');
  for (const path of ['README.md', 'readme.md']) {
    try {
      const res = await fetch(`https://raw.githubusercontent.com/${owner}/${name}/${encodeURIComponent(repo.branch)}/${path}`, {
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) continue;
      repo.readmePath = path;
      const cover = firstCover(extractImages(await res.text(), { owner, repo: name, branch: repo.branch, readmePath: path }));
      if (cover) repo.cover = { ...cover, source: 'first' };
      break;
    } catch {
      break; // slow or blocked: the template cover is fine
    }
  }
  return repo;
}

/** A README translation the daily job saved earlier (repos/{id}/translations/{lang}), or null. */
export async function cachedTranslation(id, lang) {
  try {
    const snap = await getDoc(doc(db, 'repos', id, 'translations', lang));
    return snap.exists() ? snap.get('readme') || null : null;
  } catch {
    return null; // a missing translation must never break the page
  }
}
