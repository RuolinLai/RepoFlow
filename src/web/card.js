// A feed card (DESIGN.md 2.1): cover, name, summary, owner and stars.
// The language appears on hover.
import { templateCover } from './template-cover.js';
import { t, contentLang } from './i18n.js';
import { repoHref } from './router.js';
import { coverSizeOk } from '../extract/cover.js';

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

/** The owner's GitHub avatar, small. */
export function ownerAvatar(owner, size = 40) {
  const img = document.createElement('img');
  img.className = 'avatar';
  img.src = `https://github.com/${encodeURIComponent(owner)}.png?size=${size}`;
  img.alt = '';
  img.loading = 'lazy';
  img.decoding = 'async';
  img.referrerPolicy = 'no-referrer';
  img.addEventListener('error', () => { img.style.visibility = 'hidden'; }, { once: true });
  return img;
}

/**
 * Cover on top; under it the name, two lines of summary, and a row with the
 * owner and the stars.
 * @param {object} repo a repos/{id} document
 * @param {() => void} onResize called when the card's height changes (image failed)
 */
export function createCard(repo, onResize) {
  const card = document.createElement('a');
  card.className = 'card';
  card.href = repoHref(repo.id);

  const coverBox = document.createElement('div');
  coverBox.className = 'cover';
  if (repo.cover?.url) {
    const img = document.createElement('img');
    img.src = repo.cover.url;
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    const fit = ratio => String(Math.min(Math.max(ratio, 0.75), 2.4));
    const giveUp = () => {
      repo.cover = null; // the detail page then uses the template too
      img.replaceWith(templateCover(repo));
      onResize();
    };
    img.addEventListener('error', giveUp, { once: true });
    if (repo.cover.aspectRatio) {
      // The ratio is known before the image loads, so the layout never jumps.
      img.style.aspectRatio = fit(repo.cover.aspectRatio);
    } else {
      // A search result's first README picture: its size is known only once it loads.
      img.style.aspectRatio = '1.6';
      img.addEventListener('load', () => {
        const { naturalWidth: w, naturalHeight: h } = img;
        if (!coverSizeOk(w, h)) return giveUp();
        repo.cover.aspectRatio = Math.round((w / h) * 1000) / 1000;
        img.style.aspectRatio = fit(repo.cover.aspectRatio);
        onResize();
      }, { once: true });
    }
    coverBox.append(img);
  } else {
    coverBox.append(templateCover(repo));
  }
  if (repo.downloads?.length) coverBox.append(span('badge', t('downloadable')));
  if (repo.language) coverBox.append(span('hover-stats', repo.language));

  const body = document.createElement('div');
  body.className = 'card-body';
  const title = document.createElement('h3');
  title.textContent = repo.name;
  body.append(title);
  const text = summaryText(repo);
  if (text) {
    const summary = document.createElement('p');
    summary.textContent = text;
    body.append(summary);
  }

  const meta = document.createElement('div');
  meta.className = 'card-meta';
  const who = span('owner', '');
  who.append(ownerAvatar(repo.owner || ''), span('owner-name', repo.owner || ''));
  meta.append(who, span('stars', `☆ ${formatStars(repo.stars || 0)}`));
  body.append(meta);

  card.append(coverBox, body);
  return card;
}

function span(className, text) {
  const s = document.createElement('span');
  s.className = className;
  s.textContent = text;
  return s;
}
