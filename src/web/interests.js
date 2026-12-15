// The channels a reader picked themselves: on their first visit (home.js) and on
// the interests page (#/interests). Kept in this browser; the home feed's interest list starts
// from them before there are any likes, saves or opened pages (src/rank/mix.js).
import { CATEGORIES } from './categories.js';
import { channelIcon } from './template-cover.js';
import { contentLang, t } from './i18n.js';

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

/**
 * The same choice as larger tiles, for the interests page: each channel with its
 * icon, what is in it, and a tick that shows it is picked.
 * @param {string[]} selected ids picked now
 * @param {(ids: string[]) => void} onChange called with the new picks after each click
 */
export function channelTiles(selected, onChange) {
  const picked = new Set(selected);
  const grid = document.createElement('div');
  grid.className = 'pick-tiles';
  for (const c of CATEGORIES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `pick-tile ch-${c.id}`;
    b.setAttribute('aria-pressed', String(picked.has(c.id)));
    const icon = document.createElement('span');
    icon.className = 'pick-tile-icon';
    icon.append(channelIcon(c.id, 'pick-icon'));
    const words = document.createElement('span');
    words.className = 'pick-tile-text';
    const name = document.createElement('span');
    name.className = 'pick-tile-name';
    name.textContent = c.label[contentLang()];
    const desc = document.createElement('span');
    desc.className = 'pick-tile-desc';
    desc.textContent = t(`chDesc_${c.id}`);
    words.append(name, desc);
    const tick = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    tick.setAttribute('viewBox', '0 0 24 24');
    tick.setAttribute('class', 'pick-tile-tick');
    tick.setAttribute('aria-hidden', 'true');
    tick.innerHTML = '<path class="plus" d="M12 7v10M7 12h10"/><path class="check" d="m7 12.5 3.2 3.2L17 9"/>';
    b.append(icon, words, tick);
    b.addEventListener('click', () => {
      if (picked.has(c.id)) picked.delete(c.id); else picked.add(c.id);
      b.setAttribute('aria-pressed', String(picked.has(c.id)));
      onChange(CATEGORIES.map(x => x.id).filter(id => picked.has(id)));
    });
    grid.append(b);
  }
  return grid;
}
