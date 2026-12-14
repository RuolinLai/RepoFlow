// How hard a project is to start using, and where it runs (detail page facts).
// Rules only: the release's installers and the commands the README asks for.
//
//   download  the latest release has an installer (.exe, .dmg, .apk, ...)
//   command   the README installs it with a command (pip install, brew install, ...)
//   code      the README only shows code to put in your own program (import ..., require(...))
//   null      none of these: nothing is shown rather than a guess

import { stripCode } from './markdown.js';

// Package managers and installers, by the platforms they point to.
const COMMANDS = [
  [/\b(?:winget|scoop|choco(?:latey)?)\s+install\b/i, ['windows']],
  [/\bbrew\s+(?:install|tap)\b/i, ['mac']],
  [/\b(?:apt(?:-get)?|dnf|yum|pacman|zypper|snap|flatpak|apk)\s+(?:-S\s+|install\b)/i, ['linux']],
  [/\b(?:pip3?|pipx|uv(?:\s+tool)?|conda|poetry)\s+(?:install|add)\b/i, ['cross']],
  [/\b(?:npm|pnpm|yarn|bun)\s+(?:i|install|add)\s+(?:-g\s+)?[\w@]/i, ['cross']],
  [/\bnpx\s+[\w@]/i, ['cross']],
  [/\b(?:cargo|go|gem|dotnet\s+tool)\s+install\b/i, ['cross']],
  [/\bdocker\s+(?:run|compose\s+up)\b/i, ['cross']],
  [/\bcurl\b[^\n|]*\|\s*(?:ba|z)?sh\b/i, ['mac', 'linux']],
  [/\b(?:iwr|irm|Invoke-WebRequest|Invoke-RestMethod)\b[^\n|]*\|\s*iex\b/i, ['windows']],
  [/\bgit\s+clone\b/i, ['cross']],
];

// Using it as a library: the README only shows code that goes inside your own program.
const LIBRARY = /^\s*(?:import\s+[\w{*]|from\s+[\w.]+\s+import\b|const\s+\w+\s*=\s*require\(|#include\s*<|use\s+\w+(?:::\w+)+;)/m;

/** The text of every fenced code block and inline `code` span. */
function codeText(readme) {
  const md = (readme || '').replace(/\r\n?/g, '\n');
  const blocks = [...md.matchAll(/^(```|~~~)[^\n]*\n([\s\S]*?)^\1[ \t]*$/gm)].map(m => m[2]);
  const inline = [...stripCode(md).matchAll(/`([^`\n]+)`/g)].map(m => m[1]);
  return [...blocks, ...inline].join('\n');
}

/**
 * @param {{ downloads?: string[], readme?: string }} repo  downloads: installer platforms of the latest release
 * @returns {{ level: 'download' | 'command' | 'code' | null, platforms: string[] }}
 *   platforms: 'windows' | 'mac' | 'linux' | 'android' | 'cross' (any computer with the tool)
 */
export function difficulty({ downloads = [], readme = '' }) {
  if (downloads.length) return { level: 'download', platforms: [...downloads] };

  const code = codeText(readme);
  const found = new Set();
  for (const [re, platforms] of COMMANDS) if (re.test(code)) platforms.forEach(p => found.add(p));
  if (found.size) {
    // "pip install" next to "brew install": the specific platforms say more than "cross".
    if (found.size > 1) found.delete('cross');
    return { level: 'command', platforms: [...found] };
  }
  if (LIBRARY.test(code)) return { level: 'code', platforms: [] };
  return { level: null, platforms: [] };
}
