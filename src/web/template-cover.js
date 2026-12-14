// Template cover (DESIGN.md 2.1): for repos without a good image, a cover
// made from the project name and its language's color. Most ordinary repos
// end up here, so it has to look intentional, not like a placeholder.

// GitHub's colors for common languages (from github-linguist).
export const LANGUAGE_COLORS = {
  JavaScript: '#f1e05a', TypeScript: '#3178c6', Python: '#3572A5', Java: '#b07219', Go: '#00ADD8',
  Rust: '#dea584', 'C++': '#f34b7d', C: '#555555', 'C#': '#178600', Kotlin: '#A97BFF', Swift: '#F05138',
  Dart: '#00B4AB', Shell: '#89e051', HTML: '#e34c26', CSS: '#663399', Vue: '#41b883', Svelte: '#ff3e00',
  Ruby: '#701516', PHP: '#4F5D95', Lua: '#000080', Zig: '#ec915c', Scala: '#c22d40', Elixir: '#6e4a7e',
  Haskell: '#5e5086', R: '#198CE7', Julia: '#a270ba', 'Jupyter Notebook': '#DA5B0B', 'Objective-C': '#438eff',
  PowerShell: '#012456', Nix: '#7e7eff', OCaml: '#ef7a08', Clojure: '#db5855', Perl: '#0298c3',
  GDScript: '#355570', MDX: '#fcb32c', Astro: '#ff5a03', Solidity: '#AA6746', 'Vim Script': '#199f4b',
};
const NO_LANGUAGE = '#6b7280';

// Three shapes so a column of template covers does not look like a grid.
const SHAPES = [4 / 3, 1, 3 / 4];

/** Small stable hash, so the same repo always gets the same cover. */
export function hash(s) {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return h >>> 0;
}

/** Relative luminance (WCAG) of a #rrggbb color. */
export function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map(i => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Everything the template needs, decided from the repo alone. */
export function templateFor(repo) {
  const color = LANGUAGE_COLORS[repo.language] || NO_LANGUAGE;
  const h = hash(repo.fullName || repo.name);
  return {
    color,
    aspectRatio: SHAPES[h % SHAPES.length],
    angle: 120 + (h % 5) * 15,                      // gradient direction
    // Many repos share a language, so each one shifts the hue a little and gets
    // one of three textures: a page of Python repos is not one shade of blue.
    hueShift: ((h >>> 4) % 41) - 20,                // -20..20 degrees
    pattern: ['dots', 'lines', 'plain'][(h >>> 10) % 3],
    darkText: luminance(color) > 0.4,               // yellow JavaScript needs dark text
    monogram: [...(repo.name.replace(/[^\p{L}\p{N}]/gu, '') || '?')][0].toUpperCase(),
  };
}

/** Build the cover element. Text goes in with textContent, never as HTML. */
export function templateCover(repo) {
  const t = templateFor(repo);
  const el = document.createElement('div');
  el.className = `template-cover pattern-${t.pattern}${t.darkText ? ' dark-text' : ''}`;
  el.style.setProperty('--c', t.color);
  el.style.setProperty('--angle', `${t.angle}deg`);
  el.style.setProperty('--hue', `${t.hueShift}deg`);
  el.style.aspectRatio = String(t.aspectRatio);

  const mono = document.createElement('span');
  mono.className = 'monogram';
  mono.textContent = t.monogram;
  const name = document.createElement('span');
  name.className = 'name';
  name.textContent = repo.name;
  const meta = document.createElement('span');
  meta.className = 'meta';
  meta.textContent = [repo.owner, repo.language].filter(Boolean).join(' · ');

  el.append(mono, name, meta);
  return el;
}
