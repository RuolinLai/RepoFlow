// A feed card (DESIGN.md 2.1): cover, name, summary. Stars and language
// appear on hover.
import { templateCover } from './template-cover.js';
import { t, contentLang } from './i18n.js';

export function formatStars(n) {
  if (n >= 1e6) return `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1).replace(/\.0$/, '')}k`;
  return String(n);
}

/** Summary in the reader's language, falling back to the original. */
export function summaryText(repo, lang = contentLang()) {
  const s = repo.summary || {};
  return s[lang] || s.original || repo.description || '';
}

/**
 * @param {object} repo a repos/{id} document
 * @param {() => void} onResize called when the card's height changes (image failed)
 */
export function createCard(repo, onResize) {
  const card = document.createElement('a');
  card.className = 'card';
  card.href = repo.url; // detail page comes in phase 4
  card.target = '_blank';
  card.rel = 'noopener';

  const coverBox = document.createElement('div');
  coverBox.className = 'cover';
  if (repo.cover?.url) {
    const img = document.createElement('img');
    img.src = repo.cover.url;
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    // The ratio is known before the image loads, so the layout never jumps.
    img.style.aspectRatio = String(Math.min(Math.max(repo.cover.aspectRatio, 0.75), 2.4));
    img.addEventListener('error', () => { img.replaceWith(templateCover(repo)); onResize(); }, { once: true });
    coverBox.append(img);
  } else {
    coverBox.append(templateCover(repo));
  }

  const stats = document.createElement('div');
  stats.className = 'hover-stats';
  stats.textContent = [`★ ${formatStars(repo.stars)}`, repo.language].filter(Boolean).join('  ·  ');
  coverBox.append(stats);

  const body = document.createElement('div');
  body.className = 'card-body';
  const title = document.createElement('h3');
  title.textContent = repo.name;
  const summary = document.createElement('p');
  summary.textContent = summaryText(repo);
  body.append(title, summary);
  if (repo.downloads?.length) {
    const dl = document.createElement('span');
    dl.className = 'badge';
    dl.textContent = t('downloadable');
    body.append(dl);
  }

  card.append(coverBox, body);
  return card;
}
