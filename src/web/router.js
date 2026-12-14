// Hash routes, so the site works as static files on Firebase Hosting:
//   #/              home feed
//   #/saved         the signed-in user's saved repos
//   #/repo/{id}     detail page, id = owner__name in lower case (jobs/filters.js repoId)

export function parseRoute(hash) {
  const path = (hash || '').replace(/^#\/?/, '');
  if (/^saved\/?$/.test(path)) return { name: 'saved' };
  const m = path.match(/^repo\/([^/?#]+)\/?$/);
  if (m) {
    let id = m[1];
    try { id = decodeURIComponent(id); } catch { /* keep as is */ }
    return { name: 'repo', id: id.toLowerCase() };
  }
  return { name: 'home' };
}

export const repoHref = id => `#/repo/${encodeURIComponent(id)}`;
