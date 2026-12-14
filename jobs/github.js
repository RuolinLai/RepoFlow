// GitHub access for the daily job. The token stays on the server side
// (GitHub Actions secret / local .env), never in website code.

const TOKEN = process.env.GITHUB_TOKEN || '';
const headers = {
  'User-Agent': 'repoflow-job',
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  ...(TOKEN && { Authorization: `Bearer ${TOKEN}` }),
};

export const hasToken = Boolean(TOKEN);
export let callsMade = 0;

async function api(path) {
  callsMade++;
  const res = await fetch(`https://api.github.com${path}`, { headers, signal: AbortSignal.timeout(20000) });
  if (res.status === 404) return null;
  if (res.status === 403 || res.status === 429) {
    const reset = Number(res.headers.get('x-ratelimit-reset')) * 1000;
    throw new Error(`GitHub rate limit hit${reset ? `, resets at ${new Date(reset).toLocaleTimeString()}` : ''}`);
  }
  if (!res.ok) throw new Error(`GitHub ${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

// The search API allows 30 calls a minute with a token: keep 2.1 s apart.
const SEARCH_GAP_MS = 2100;
let lastSearch = 0;

export async function searchRepos(q, { sort = 'stars', perPage = 30, page = 1 } = {}) {
  const wait = lastSearch + SEARCH_GAP_MS - Date.now();
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  lastSearch = Date.now();
  const data = await api(`/search/repositories?q=${encodeURIComponent(q)}&sort=${sort}&order=desc&per_page=${perPage}&page=${page}`);
  return data?.items || [];
}

/** README text and its path, read from raw.githubusercontent.com (no API quota). */
export async function fetchReadme(repo) {
  for (const name of ['README.md', 'readme.md', 'Readme.md', 'README.MD', 'README.markdown', 'docs/README.md']) {
    const res = await fetch(`https://raw.githubusercontent.com/${repo.full_name}/${repo.default_branch}/${name}`, {
      signal: AbortSignal.timeout(15000),
    });
    if (res.ok) return { text: await res.text(), path: name };
  }
  return { text: '', path: 'README.md' };
}

/** One repo by "owner/name" (any case), or null if it does not exist. */
export const fetchRepo = fullName => api(`/repos/${fullName.split('/').map(encodeURIComponent).join('/')}`);

export const fetchUser = login => api(`/users/${encodeURIComponent(login)}`);

const INSTALLERS = [
  [/\.(exe|msi|msix)$/i, 'windows'],
  [/\.(dmg|pkg)$/i, 'mac'],
  [/\.(apk|aab)$/i, 'android'],
  [/\.(appimage|deb|rpm|flatpak|snap)$/i, 'linux'],
];

/** Installer platforms among a release's files. */
export function installerPlatforms(assets = []) {
  const platforms = new Set();
  for (const a of assets) {
    for (const [re, p] of INSTALLERS) if (re.test(a.name)) platforms.add(p);
  }
  return [...platforms];
}

/**
 * The newest of the last 5 releases that ships something a normal user can install.
 * Pre-releases count: some apps (FreeTube) only publish betas. One API call.
 */
export async function fetchInstallers(repo) {
  const list = await api(`/repos/${repo.full_name}/releases?per_page=5`);
  for (const rel of list || []) {
    if (rel.draft) continue;
    const platforms = installerPlatforms(rel.assets);
    if (platforms.length) return { url: rel.html_url, tag: rel.tag_name, platforms };
  }
  return null;
}

/** The repo's own social preview image, if the owner uploaded one. Needs a token (GraphQL). */
export async function fetchSocialPreview(repo) {
  if (!TOKEN) return null;
  callsMade++;
  const [owner, name] = repo.full_name.split('/');
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: 'query($o:String!,$n:String!){repository(owner:$o,name:$n){openGraphImageUrl usesCustomOpenGraphImage}}',
      variables: { o: owner, n: name },
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) return null;
  const r = (await res.json())?.data?.repository;
  return r?.usesCustomOpenGraphImage ? r.openGraphImageUrl : null;
}
