// A feed card: cover, name, a row of tags (how hard to start, language,
// channels), summary, owner and stars.
import { templateCover, coverSentence } from './template-cover.js';
import { t, contentLang } from './i18n.js';
import { repoHref } from './router.js';
import { coverSizeOk } from '../extract/cover.js';
import { CATEGORIES, categoriesOf } from './categories.js';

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
 * Why the home feed shows a repo, in a few words (src/rank/mix.js explainInterest).
 * @param {{ type: string, id?: string, kind?: string, name?: string, topic?: string } | null} reason
 */
export function reasonText(reason) {
  if (!reason) return '';
  switch (reason.type) {
    case 'repo': return t(`reason_${reason.kind}`, { name: reason.name || '' });
    case 'channel': return t('reason_channel', { name: CATEGORIES.find(c => c.id === reason.id)?.label[contentLang()] || '' });
    case 'topic': return t('reason_topic', { name: reason.topic });
    case 'hot': return t('reason_hot');
    case 'rising': return t('reason_rising');
    default: return '';
  }
}

/**
 * Cover on top; under it why the feed picked it (optional), the name, a row of
 * tags, two lines of summary (left out when a template cover already shows it),
 * and a row with the owner and the stars.
 * @param {object} repo a repos/{id} document
 * @param {() => void} onResize called when the card's height changes (image failed)
 * @param {{ reason?: object | null }} [o] reason: from the home feed (feed.js reasonFor)
 */
export function createCard(repo, onResize, { reason = null } = {}) {
  const card = document.createElement('a');
  card.className = 'card';
  card.href = repoHref(repo.id);

  const coverBox = document.createElement('div');
  coverBox.className = 'cover';
  let sentence = null;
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
    // A clean first sentence goes on the cover, and then not again below it.
    sentence = coverSentence(summaryText(repo));
    coverBox.append(templateCover(repo, sentence));
  }

  const body = document.createElement('div');
  body.className = 'card-body';
  const because = reasonText(reason);
  if (because) body.append(span(`card-reason reason-${reason.type}`, because));
  const title = document.createElement('h3');
  title.textContent = repo.name;
  body.append(title);
  const tags = cardTags(repo);
  if (tags.childElementCount) body.append(tags);
  const text = summaryText(repo);
  if (text && !sentence) {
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

const MAX_CHANNELS = 2;

/** How hard to start, the language, then up to two channels, on one line. */
function cardTags(repo) {
  const row = document.createElement('div');
  row.className = 'tags';
  // Repos saved before the level existed only know their installers.
  if (repo.level) row.append(span(`tag level level-${repo.level}`, t(`levelShort_${repo.level}`)));
  else if (repo.downloads?.length) row.append(span('tag level level-download', t('downloadable')));
  if (repo.language) row.append(span('tag lang', repo.language));
  const lang = contentLang();
  for (const id of categoriesOf(repo).slice(0, MAX_CHANNELS)) {
    const c = CATEGORIES.find(x => x.id === id);
    row.append(span(`tag ch-${id}`, c.label[lang]));
  }
  return row;
}

function span(className, text) {
  const s = document.createElement('span');
  s.className = className;
  s.textContent = text;
  return s;
}
