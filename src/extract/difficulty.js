// How hard a project is to start using, and where it runs. Rules only, no AI:
// the release's installers, the store and download links in the README, the
// commands its code blocks ask for, and whether it is a list or a book.
//
//   download  an installer in a release, an app store link, or a "Download" link
//   read      a list, a book or a course: nothing to install, just read it
//   command   installed with a command (brew install, winget install, npx ...)
//   code      for developers: a library to import, or source code to build yourself
//   null      none of these: nothing is shown rather than a guess
//
// Stronger evidence wins, in that order. Between commands and code:
//   - a command for end users (brew, winget, apt, curl | sh, docker) means command,
//     even if the README also shows code: it is a tool with an API as well
//   - otherwise import lines mean code: "pip install rich" then "import rich" is a library
//   - otherwise any install command means command
//   - otherwise git clone or a bare "npm install" means code: it has to be built

import { stripCode } from './markdown.js';

// Installs meant for people who use the program: [pattern, platforms].
const USER_INSTALL = [
  [/\b(?:winget|scoop|choco(?:latey)?)[ \t]+install\b/i, ['windows']],
  [/\bbrew[ \t]+(?:install|tap)\b/i, ['mac']],
  [/\b(?:apt(?:-get)?|dnf|yum|zypper|snap|flatpak|apk)[ \t]+install\b|\bpacman[ \t]+-S\b/i, ['linux']],
  [/\bcurl\b[^\n|]*\|[ \t]*(?:sudo[ \t]+)?(?:ba|z)?sh\b/i, ['mac', 'linux']],
  [/\b(?:iwr|irm|Invoke-WebRequest|Invoke-RestMethod)\b[^\n|]*\|[ \t]*iex\b/i, ['windows']],
  [/\bdocker[ \t]+(?:run|compose[ \t]+up)\b|\bdocker-compose[ \t]+up\b/i, ['cross']],
];

// Installs through a programming language's tools: a command-line tool, or a library.
const DEV_INSTALL = [
  /\b(?:pipx|uv[ \t]+tool)[ \t]+install[ \t]+\S/i,
  /\b(?:npm|pnpm|yarn|bun)[ \t]+(?:i|install|add)[ \t]+(?:-g|--global)\b/i,
  /\byarn[ \t]+global[ \t]+add\b/i,
  /\bnpx[ \t]+[\w@]/i,
  /\b(?:cargo|go|gem)[ \t]+install[ \t]+\S/i,
  /\bdotnet[ \t]+tool[ \t]+install\b/i,
  /\b(?:pip3?|conda)[ \t]+install[ \t]+(?!-r\b|-e\b|\.)[\w"'[]/i,
  /\b(?:npm|pnpm|bun)[ \t]+(?:i|install|add)[ \t]+(?!-)[\w@]/i,
  /\byarn[ \t]+add[ \t]+[\w@]/i,
];

// Using it from your own program: import lines and dependency declarations.
const LIBRARY = new RegExp([
  /^[ \t]*(?:import[ \t]+[\w{*"']|from[ \t]+[\w.]+[ \t]+import\b)/,           // Python, JS, Swift, Kotlin, Java, Go
  /^[ \t]*(?:const|let|var)[ \t]+[\w{}, ]+=[ \t]*require\(/,                    // Node
  /^[ \t]*#include[ \t]*</,                                                     // C, C++
  /^[ \t]*use[ \t]+\w+(?:::\w+)+;/,                                            // Rust
  /^[ \t]*using[ \t]+[\w.]+;/,                                                 // C#
  /^[ \t]*(?:implementation|api|compile)[ \t]*\(?[ \t]*["']/,                   // Gradle
  /^[ \t]*pod[ \t]+['"]/,                                                       // CocoaPods
  /\.package\([ \t]*(?:name:|url:)/,                                            // Swift Package Manager
  /<dependency>/,                                                               // Maven
  /\bgo[ \t]+get[ \t]+\S/,                                                      // Go
  /\b(?:cargo|uv|poetry)[ \t]+add[ \t]+\S/,                                     // Rust, Python
  /\bdotnet[ \t]+add[ \t]+package\b|\bInstall-Package\b/,                       // .NET
].map(re => re.source).join('|'), 'm');

// Building it from its source code.
const FROM_SOURCE = /\bgit[ \t]+clone\b|^[ \t]*(?:\$[ \t]*)?(?:npm|pnpm|yarn|bun)[ \t]+(?:i|install)[ \t]*$|^[ \t]*(?:\$[ \t]*)?(?:make|cmake|cargo[ \t]+build|go[ \t]+build|\.\/gradlew)\b/m;

// App stores and extension stores: [pattern, platform]. The pattern's group is
// the app's name or id in the link, which must contain the repo's name: READMEs
// also link to other apps ("use it with the WireGuard app").
const STORES = [
  [/play\.google\.com\/store\/apps\/details\?id=([\w.]+)|f-droid\.org\/(?:\w+\/)?packages\/([\w.]+)/gi, 'android'],
  [/(?:apps|itunes)\.apple\.com\/(?:\w+\/)?app\/([\w%-]+)/gi, 'apple'],
  [/apps\.microsoft\.com\/(?:store\/)?detail\/([\w%-]+)/gi, 'windows'],
  [/(?:chromewebstore\.google\.com|chrome\.google\.com\/webstore)\/detail\/([\w%-]+)|addons\.mozilla\.org\/[\w-]+\/firefox\/addon\/([\w%-]+)|microsoftedge\.microsoft\.com\/addons\/detail\/([\w%-]+)/gi, 'browser'],
];

// A link whose words say "download" (not a badge picture), to a releases page or a download page.
const DOWNLOAD_LINK = /(?<!!)\[([^\]!]*(?:download|下载)[^\]]*)\]\((https?:\/\/[^)\s]+)\)|<a[^>]+href="(https?:\/\/[^"]+)"[^>]*>([^<]*(?:download|下载)[^<]*)</gi;
const DOWNLOAD_URL = /\/releases\b|\/downloads?(?:[/?#.]|$)|\/\/downloads?\./i;

// Topics that say "a course or a list", not "a tool about books or interviews".
const READ_TOPICS = new Set(['awesome-list', 'awesome-lists', 'tutorial', 'tutorials', 'course', 'courses', 'curriculum',
  'roadmap', 'roadmaps', 'cheatsheet', 'cheatsheets', 'learning-resources', 'free-books', 'books-list']);
// Broader ones: a tool can carry them too, so they count only when nothing else was found.
const READ_TOPICS_WEAK = new Set(['awesome', 'list', 'lists', 'resources', 'book', 'books', 'ebooks', 'education', 'educational',
  'interview', 'interview-questions', 'guide', 'guides', 'learn', 'learning', 'documentation', 'knowledge-base']);

/** The text of every fenced code block and inline `code` span. */
function codeText(md) {
  const blocks = [...md.matchAll(/^[ \t]*(```|~~~)[^\n]*\n([\s\S]*?)^[ \t]*\1[ \t]*$/gm)].map(m => m[2]);
  const inline = [...stripCode(md).matchAll(/`([^`\n]+)`/g)].map(m => m[1]);
  return [...blocks, ...inline].join('\n');
}

/** A list or a book by its name, or a README that is mostly a list of links. Topics are judged by the caller. */
function isList(name, md) {
  if (/^awesome[-_]|[-_]awesome$/i.test(name)) return true;
  const lines = stripCode(md).split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));
  const linkItems = lines.filter(l => /^(?:[-*+]|\d+\.)[ \t]+.*\]\(https?:/.test(l)).length;
  return linkItems >= 40 && linkItems >= lines.length * 0.5;
}

/** Lower case letters and digits only: "Mos-App" → "mosapp". */
const squash = s => decodeURIComponent(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Store links to this app: the platforms. */
function storePlatforms(prose, name) {
  const want = squash(name).replace(/(?:app|desktop)$/, '');
  if (want.length < 3) return [];
  const out = new Set();
  for (const [re, platform] of STORES) {
    for (const m of prose.matchAll(re)) if (squash(m.slice(1).find(Boolean)).includes(want)) out.add(platform);
  }
  return [...out];
}

/** A "Download" link to this project's releases, or to a site named like the project or its owner. */
function downloadLink(prose, owner, name) {
  const names = [squash(owner), squash(name)].filter(n => n.length >= 3);
  for (const m of prose.matchAll(DOWNLOAD_LINK)) {
    const url = m[2] || m[3];
    if (!DOWNLOAD_URL.test(url)) continue;
    let u;
    try { u = new URL(url); } catch { continue; }
    if (u.hostname === 'github.com') {
      if (u.pathname.toLowerCase().startsWith(`/${owner.toLowerCase()}/`) && /\/releases\b/.test(u.pathname)) return url;
      continue;
    }
    const site = squash(u.hostname.split('.').slice(-2, -1)[0]); // "download.technitium.com" → "technitium"
    if (site.length >= 3 && names.some(n => n.includes(site) || site.includes(n))) return url;
  }
  return null;
}

/** The levels, easiest first: the order of the home page's filter. */
export const LEVELS = ['download', 'read', 'command', 'code'];

const firstHit = (code, list) => list.map(re => code.match(re)?.[0]).filter(Boolean);

/**
 * @param {{ downloads?: string[], readme?: string, owner?: string, name?: string, topics?: string[] }} repo
 *   downloads: installer platforms of the latest releases (jobs/github.js fetchInstallers)
 * @returns {{ level: 'download' | 'read' | 'command' | 'code' | null, platforms: string[], why: string }}
 *   platforms: 'windows' | 'mac' | 'linux' | 'android' | 'apple' (App Store) | 'browser' (extension)
 *              | 'cross' (any computer with the tool)
 *   why: the evidence, for checking the rules by eye
 */
export function difficulty({ downloads = [], readme = '', owner = '', name = '', topics = [] }) {
  const md = (readme || '').replace(/\r\n?/g, '\n');
  const code = codeText(md);
  const found = new Set();
  const user = [];
  for (const [re, platforms] of USER_INSTALL) {
    const m = code.match(re);
    if (m) { platforms.forEach(p => found.add(p)); user.push(m[0]); }
  }
  found.delete('cross'); // "docker run" says nothing about which computer
  // A Windows installer and "brew install" for Macs: both platforms.
  if (downloads.length) return { level: 'download', platforms: [...new Set([...downloads, ...found])], why: 'installer in a release' };
  if (isList(name, md)) return { level: 'read', platforms: [], why: 'list' };

  const prose = stripCode(md);
  const stores = storePlatforms(prose, name);
  if (stores.length) return { level: 'download', platforms: stores, why: 'store link' };
  const link = downloadLink(prose, owner, name);
  if (link) return { level: 'download', platforms: [], why: link };

  // A course's README may pip install its exercises; a tool's says brew install.
  const readTopic = topics.find(t => READ_TOPICS.has(t.toLowerCase()));
  if (readTopic && !user.length) return { level: 'read', platforms: [], why: `topic ${readTopic}` };
  if (user.length) return { level: 'command', platforms: found.size ? [...found] : ['cross'], why: user.join(' · ') };
  const lib = code.match(LIBRARY);
  if (lib) return { level: 'code', platforms: [], why: lib[0].trim() };
  const dev = firstHit(code, DEV_INSTALL);
  if (dev.length) return { level: 'command', platforms: ['cross'], why: dev.join(' · ') };
  const src = code.match(FROM_SOURCE);
  if (src) return { level: 'code', platforms: [], why: src[0].trim() };
  const weak = topics.find(t => READ_TOPICS_WEAK.has(t.toLowerCase()));
  if (weak) return { level: 'read', platforms: [], why: `topic ${weak}` };
  return { level: null, platforms: [], why: '' };
}
