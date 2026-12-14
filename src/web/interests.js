// The channels a reader picked themselves: on their first visit (home.js) and on
// the profile page. Kept in this browser; the home feed's interest list starts
// from them before there are any likes, saves or opened pages (src/rank/mix.js).
import { CATEGORIES } from './categories.js';
import { channelIcon } from './template-cover.js';
import { contentLang } from './i18n.js';

const KEY = 'repoflow.channels';

/** The picked channel ids, or null if the reader has never been asked (or never answered). */
export function pickedChannels() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(v) ? v.filter(id => CATEGORIES.some(c => c.id === id)) : null;
  } catch { return null; }
}

/** Save the picks; an empty list means "asked, picked nothing", so the welcome stays away. */
export function setPickedChannels(ids) {
  try { localStorage.setItem(KEY, JSON.stringify(ids)); } catch { /* blocked: picks last this visit only */ }
}

/**
 * A row of channel chips that toggle on click.
 * @param {string[]} selected ids picked now
 * @param {(ids: string[]) => void} onChange called with the new picks after each click
 */
export function channelPicker(selected, onChange) {
  const picked = new Set(selected);
  const row = document.createElement('div');
  row.className = 'picker';
  for (const c of CATEGORIES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `pick ch-${c.id}`;
    b.setAttribute('aria-pressed', String(picked.has(c.id)));
    const label = document.createElement('span');
    label.textContent = c.label[contentLang()];
    b.append(channelIcon(c.id, 'pick-icon'), label);
    b.addEventListener('click', () => {
      if (picked.has(c.id)) picked.delete(c.id); else picked.add(c.id);
      b.setAttribute('aria-pressed', String(picked.has(c.id)));
      onChange(CATEGORIES.map(x => x.id).filter(id => picked.has(id)));
    });
    row.append(b);
  }
  return row;
}
