// Statistics page (#/stats): what the home feed's interest list is built
// from. The same profile as src/web/feed.js: saves and likes (signed in), opened
// pages (kept in this browser), plus the channels picked by hand, which can be
// changed here.
import { onUser } from './auth.js';
import { reactedTimes } from './reactions.js';
import { categoryHref, searchHref } from './router.js';
import { openedTimes, seenTimes } from './history.js';
import { loadIndex, signalsFrom } from './feed.js';
import { interestSummary, skippedFeatures, topicIdf } from '../rank/mix.js';
import { CATEGORIES } from './categories.js';
import { donut } from './donut.js';
import { pickedChannels, setPickedChannels, channelTiles } from './interests.js';
import { t, contentLang } from './i18n.js';

export function createInterestsPage() {
  const view = document.getElementById('interests');
  const interests = document.getElementById('interests-panel');
  const status = document.getElementById('interests-status');
  let loadId = 0;
  let stop = null;

  async function load(user) {
    const n = ++loadId;
    // Statistics are for signed-in readers only; the profile asks to sign in.
    if (!user) {
      interests.hidden = true;
      status.textContent = '';
      location.replace('#/me');
      return;
    }
    if (interests.hidden) status.textContent = t('loading');
    try {
      const [savedAt, likedAt] = await Promise.all([
        reactedTimes(user.uid, 'saves'),
        reactedTimes(user.uid, 'likes'),
      ]);
      if (n !== loadId) return;
      await paintInterests({ saves: savedAt, likes: likedAt, opened: openedTimes() }, n);
      if (n === loadId) status.textContent = '';
    } catch (e) {
      console.error(e);
      if (n === loadId) status.textContent = t('error');
    }
  }

  async function paintInterests(lists, n) {
    const entries = await loadIndex();
    if (n !== loadId) return;
    if (!entries) { interests.hidden = true; status.textContent = t('error'); return; }

    const byId = new Map(entries.map(e => [e.id, e]));
    const idf = topicIdf(entries);
    const signals = signalsFrom(lists);
    const seen = seenTimes();
    const engaged = new Set(['opened', 'saves', 'likes'].flatMap(k => (lists[k] || []).map(([id]) => id)));
    const skipped = skippedFeatures(seen.keys(), engaged, byId).slice(0, 6);

    const title = document.createElement('h1');
    title.textContent = t('interestsTitle');
    const intro = el('div', 'int-intro');
    intro.append(title);
    // The numbers behind it, as small tiles.
    const stats = el('div', 'int-stats');
    for (const [key, count] of [['statSaves', lists.saves?.length || 0], ['statLikes', lists.likes?.length || 0],
      ['statOpened', lists.opened?.length || 0], ['statSeen', seen.size]]) {
      const tile = el('div', 'int-stat');
      tile.append(el('span', 'int-stat-n', String(count)), el('span', 'int-stat-label', t(key)));
      stats.append(tile);
    }
    const head = el('div', 'int-head');
    head.append(intro, stats);
    const body = el('div', 'int-body');

    const draw = () => {
      const s = interestSummary(signals, byId, pickedChannels() || [], idf);
      if (!s.channels.length && !s.topics.length) {
        body.replaceChildren(el('p', 'int-empty', t('interestsEmpty')));
        return;
      }
      const lang = contentLang();
      const channelName = id => CATEGORIES.find(x => x.id === id)?.label[lang] ?? id;

      // Channels: a donut of each one's share of the reader's channel interest, the
      // six largest and the rest as "Other", with a legend that names each part.
      // Hovering a part or its legend row shows it in the middle.
      const known = s.channels.filter(c => CATEGORIES.some(x => x.id === c.id));
      const shown = known.slice(0, 6);
      const restShare = known.slice(6).reduce((x, c) => x + c.share, 0);
      const parts = shown.map(c => ({ key: c.id, value: c.share, className: `ch-${c.id}` }));
      if (restShare > 0) parts.push({ key: 'other', value: restShare, className: 'ch-other' });

      const channels = el('div', 'int-channels');
      if (parts.length) {
        const center = el('div', 'donut-center');
        const centerN = el('span', 'donut-n');
        const centerLabel = el('span', 'donut-label');
        center.append(centerN, centerLabel);
        const showCenter = key => {
          const c = shown.find(x => x.id === key);
          const [share, name] = c ? [c.share, channelName(c.id)] : key === 'other' ? [restShare, t('interestsOther')] : [shown[0].share, channelName(shown[0].id)];
          centerN.textContent = pct(share);
          centerLabel.textContent = name;
        };
        const legend = el('div', 'int-legend');
        const rows = new Map();
        const hover = key => {
          chart.highlight(key);
          for (const [k, row] of rows) row.classList.toggle('on', k === key);
          legend.classList.toggle('focus', key !== null);
          showCenter(key);
        };
        const chart = donut(parts, {
          onHover: hover,
          onClick: key => { if (key !== 'other') location.hash = categoryHref(key); },
        });
        chart.svg.setAttribute('aria-label', shown.map(c => `${channelName(c.id)} ${pct(c.share)}`).join(', '));
        for (const c of shown) {
          const row = el('a', `int-legend-row ch-${c.id}`);
          row.href = categoryHref(c.id);
          row.title = t(c.picked ? 'interestsChannelTipPicked' : 'interestsChannelTip', { p: pct(c.share), n: c.repos });
          const name = el('span', 'int-legend-name');
          name.append(el('span', 'int-swatch'), el('span', '', channelName(c.id)));
          if (c.picked) name.append(el('span', 'int-picked', t('interestsPicked')));
          row.append(name, el('span', 'int-value', pct(c.share)));
          row.addEventListener('mouseenter', () => hover(c.id));
          row.addEventListener('mouseleave', () => hover(null));
          legend.append(row);
          rows.set(c.id, row);
        }
        if (restShare > 0) {
          const row = el('div', 'int-legend-row ch-other');
          const name = el('span', 'int-legend-name');
          name.append(el('span', 'int-swatch'), el('span', '', t('interestsOther')));
          row.append(name, el('span', 'int-value', pct(restShare)));
          row.addEventListener('mouseenter', () => hover('other'));
          row.addEventListener('mouseleave', () => hover(null));
          legend.append(row);
          rows.set('other', row);
        }
        const ring = el('div', 'donut-wrap');
        ring.append(chart.svg, center);
        channels.append(ring, legend);
        showCenter(null);
      }
      const left = el('div', 'int-card');
      left.append(section(t('interestsChannels'), parts.length ? channels : null));
      if (s.langs.length) {
        const langs = el('div', 'int-langs');
        for (const l of s.langs.slice(0, 4)) {
          const item = el('span', 'int-lang');
          item.append(el('span', '', l.lang), el('span', 'int-value', pct(l.share)));
          langs.append(item);
        }
        const box = section(t('interestsLangs'), langs);
        box.classList.add('int-langs-box');
        left.append(box);
      }

      // Topics: the eight most of the reader's repos have; the bar is that count.
      const topics = el('div', 'int-bars int-topic-bars');
      const top = s.topics.slice(0, 8);
      for (const tp of top) {
        const row = el('a', 'int-row int-topic');
        row.href = searchHref(`topic:${tp.topic}`);
        row.title = t('interestsTopicTip', { n: tp.repos });
        row.append(el('span', 'int-label', `#${tp.topic}`), bar(tp.repos / top[0].repos), el('span', 'int-value', t('interestsRepos', { n: tp.repos })));
        topics.append(row);
      }
      const right = el('div', 'int-card');
      right.append(section(t('interestsTopics'), topics.childElementCount ? topics : null));
      const blocks = [left, right];

      // Scrolled past: what the feed now shows less of (src/rank/mix.js skipFactors).
      if (skipped.length) {
        const chips = el('div', 'int-skipped');
        for (const x of skipped) {
          const id = x.feature.slice(2);
          const name = x.feature.startsWith('c:') ? CATEGORIES.find(c => c.id === id)?.label[contentLang()] ?? id : `#${id}`;
          // A channel keeps its own colour; a topic borrows one of the channel colours, by its name.
          const hue = x.feature.startsWith('c:') ? id : CATEGORIES[hash(id) % CATEGORIES.length].id;
          const rate = x.shown ? x.opened / x.shown : 0;
          const ring = el('span', 'int-skip-ring');
          ring.style.setProperty('--rate', `${Math.max(rate * 100, 3)}%`);
          ring.append(el('span', 'int-skip-pct', pct(rate)));
          const words = el('span', 'int-skip-text');
          words.append(el('span', 'int-skip-name', name), el('span', 'int-skip-n', t('interestsSkippedTip', { shown: x.shown, opened: x.opened })));
          const item = el('div', `int-skip ch-${hue}`);
          item.title = t('interestsSkippedTip', { shown: x.shown, opened: x.opened });
          item.append(ring, words);
          chips.append(item);
        }
        const box = section(t('interestsSkipped'), chips);
        box.classList.add('int-wide');
        blocks.push(box);
      }
      body.replaceChildren(...blocks);
    };
    draw();

    const count = el('span', 'int-pick-count');
    const showCount = ids => { count.textContent = ids.length ? t('pickCount', { n: ids.length }) : ''; };
    showCount(pickedChannels() || []);
    const pick = section(t('interestsPick'), channelTiles(pickedChannels() || [], ids => { setPickedChannels(ids); showCount(ids); draw(); }));
    pick.classList.add('int-pick');
    pick.querySelector('h3').append(count);
    interests.replaceChildren(head, body, pick);
    interests.hidden = false;
  }

  return {
    show() {
      document.title = `${t('interestsTitle')} · RepoFlow`;
      view.hidden = false;
      scrollTo(0, 0);
      stop?.();
      stop = onUser(load);
    },
    hide() {
      view.hidden = true;
      stop?.();
      stop = null;
    },
  };
}

/** A small titled block of the interests panel; empty content shows a dash. */
function section(title, content) {
  const box = document.createElement('div');
  box.className = 'int-col';
  const h = document.createElement('h3');
  h.textContent = title;
  box.append(h, content || Object.assign(document.createElement('p'), { className: 'int-none', textContent: '—' }));
  return box;
}

/** An element with a class and, optionally, text. */
function el(tag, className, textContent) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (textContent != null) node.textContent = textContent;
  return node;
}

/** A small stable number for a string, to pick a colour by name. */
function hash(s) {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return h;
}

/** A share as a percent label: "34%", "<1%". */
const pct = x => (x > 0 && x < 0.005 ? '<1%' : `${Math.round(x * 100)}%`);

/** A horizontal bar, filled to this fraction of its track (at least a sliver). */
function bar(fraction) {
  const track = el('span', 'int-track');
  const fill = el('span', 'int-fill');
  fill.style.width = `${Math.max(4, Math.round(fraction * 100))}%`;
  track.append(fill);
  return track;
}
