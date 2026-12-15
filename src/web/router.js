// Hash routes, so the site works as static files on Firebase Hosting:
//   #/                  home feed, every channel
//   #/c/{channel}       home feed, one channel (src/web/categories.js)
//   ...?level={level}   either of them, only repos this easy to start (src/extract/difficulty.js)
//   #/search?q={text}   search results
//   #/me                the signed-in user's profile, saved repos
//   #/me/likes          the same profile, liked repos
//   #/me/history        the same profile, repos opened in this browser
//   #/stats             statistics: what For you is built from, and the channels picked by hand
// #/interests is the old address of #/stats.
//   #/repo/{id}         detail page, id = owner__name in lower case (jobs/filters.js repoId)
// #/saved is the old address of #/me.

const LEVEL = /^(?:download|read|command|code)$/;

const decode = s => {
  try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch { return s; }
};

export function parseRoute(hash) {
  const full = (hash || '').replace(/^#\/?/, '');
  const [path, queryString = ''] = full.split('?');
  const params = new URLSearchParams(queryString);

  let m = path.match(/^repo\/([^/?#]+)\/?$/);
  if (m) return { name: 'repo', id: decode(m[1]).toLowerCase() };

  const level = LEVEL.test(params.get('level')) ? params.get('level') : null;
  m = path.match(/^c\/([a-z-]+)\/?$/);
  if (m) return { name: 'home', category: m[1], level };

  if (/^search\/?$/.test(path)) return { name: 'search', q: (params.get('q') || '').trim() };

  m = path.match(/^me(?:\/(likes|saves|history))?\/?$/);
  if (m) return { name: 'me', tab: m[1] || 'saves' };
  if (/^saved\/?$/.test(path)) return { name: 'me', tab: 'saves' };
  if (/^(?:stats|interests)\/?$/.test(path)) return { name: 'interests' };

  return { name: 'home', category: null, level };
}

export const repoHref = id => `#/repo/${encodeURIComponent(id)}`;
export const categoryHref = (id, level = null) => (id ? `#/c/${id}` : '#/') + (level ? `?level=${level}` : '');
export const searchHref = q => `#/search?q=${encodeURIComponent(q)}`;
export const meHref = tab => (tab === 'likes' || tab === 'history' ? `#/me/${tab}` : '#/me');
