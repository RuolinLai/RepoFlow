// Star history chart on the detail page: one line, the star count over time, from
// the repo's starHistory [{ t: 'YYYY-MM-DD', n }] (jobs/stars.js). Hovering, or the
// arrow keys once it has focus, shows the count on the nearest day; a table with
// every point is there for screen readers.
import { formatStars } from './card.js';
import { t, contentLang } from './i18n.js';

const SVG = 'http://www.w3.org/2000/svg';
const DAY = 864e5;
const PAD = { top: 12, right: 12, bottom: 28, left: 48 };

const timeOf = p => Date.parse(`${p.t}T00:00:00Z`);

/** Usable points, oldest first; null when there is no line to draw (fewer than two days). */
export function chartPoints(history) {
  const points = (history || []).filter(p => p?.t && Number.isFinite(p.n) && !Number.isNaN(timeOf(p)))
    .sort((a, b) => a.t.localeCompare(b.t));
  return points.length >= 2 ? points : null;
}

/**
 * Stars gained over the last `days` days: from the last point on or before that
 * day to the newest. Null when the history does not reach back that far.
 */
export function starGrowth(points, days) {
  const end = points.at(-1);
  const from = timeOf(end) - days * DAY;
  const base = points.filter(p => timeOf(p) <= from).at(-1);
  return base ? end.n - base.n : null;
}

/** About `count` round tick values covering lo..hi, and the range they span. */
export function niceTicks(lo, hi, count = 3) {
  if (hi <= lo) hi = lo + 1;
  const raw = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw);
  const start = Math.floor(lo / step) * step;
  const end = Math.ceil(hi / step) * step;
  const ticks = [];
  for (let v = start; v <= end + step / 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return { ticks, lo: start, hi: end };
}

/**
 * The chart section, or null when there is not enough history yet.
 * @param {{ t: string, n: number }[] | undefined} history
 * @param {AbortSignal} signal  stops redrawing on resize once the page is left
 */
export function starChart(history, signal) {
  const points = chartPoints(history);
  if (!points) return null;
  const lang = contentLang() === 'zh' ? 'zh-CN' : 'en';

  const section = el('section', 'stars');
  const head = el('div', 'stars-head');
  head.append(el('h2', 'd-h2', t('starsTitle')));
  const sub = subtitle(points, lang);
  if (sub) head.append(el('p', 'stars-sub', sub));

  const plot = el('div', 'stars-plot');
  plot.tabIndex = 0;
  plot.setAttribute('role', 'img');
  plot.setAttribute('aria-label', t('starsAria', { from: formatDate(points[0], lang, true), to: formatDate(points.at(-1), lang, true), a: formatStars(points[0].n), b: formatStars(points.at(-1).n) }));
  const tip = el('div', 'stars-tip');
  tip.hidden = true;
  section.append(head, plot, table(points, lang));

  let svg = null;
  let active = -1;
  let geometry = null;

  function draw() {
    const w = plot.clientWidth;
    const h = plot.clientHeight;
    if (!w || !h) return;
    const span = Math.max(timeOf(points.at(-1)) - timeOf(points[0]), DAY);
    const t0 = timeOf(points[0]);
    const min = Math.min(...points.map(p => p.n));
    const max = Math.max(...points.map(p => p.n));
    // From zero when the count grew a lot, so the shape is honest; otherwise zoom in
    // on the range, without the area fill (which would suggest a zero baseline).
    const fromZero = min <= max * 0.5;
    const { ticks, lo, hi } = niceTicks(fromZero ? 0 : min, max);
    const x = time => PAD.left + (time - t0) / span * (w - PAD.left - PAD.right);
    const y = n => PAD.top + (1 - (n - lo) / (hi - lo)) * (h - PAD.top - PAD.bottom);
    geometry = { xs: points.map(p => x(timeOf(p))), ys: points.map(p => y(p.n)) };

    svg = svgEl('svg', { width: w, height: h, 'aria-hidden': 'true' });
    for (const v of ticks) {
      svg.append(svgEl('line', { class: 'grid', x1: PAD.left, x2: w - PAD.right, y1: y(v), y2: y(v) }));
      const label = svgEl('text', { class: 'axis', x: PAD.left - 8, y: y(v), 'text-anchor': 'end', 'dominant-baseline': 'middle' });
      label.textContent = formatStars(v);
      svg.append(label);
    }
    const crossYear = points[0].t.slice(0, 4) !== points.at(-1).t.slice(0, 4);
    for (const [p, anchor] of [[points[0], 'start'], [points.at(-1), 'end']]) {
      const label = svgEl('text', { class: 'axis', x: x(timeOf(p)), y: h - 8, 'text-anchor': anchor });
      label.textContent = formatDate(p, lang, crossYear);
      svg.append(label);
    }
    const line = geometry.xs.map((px, i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${geometry.ys[i].toFixed(1)}`).join('');
    if (fromZero) {
      const base = y(lo).toFixed(1);
      svg.append(svgEl('path', { class: 'area', d: `${line}L${geometry.xs.at(-1).toFixed(1)},${base}L${geometry.xs[0].toFixed(1)},${base}Z` }));
    }
    svg.append(svgEl('path', { class: 'line', d: line }));
    svg.append(svgEl('circle', { class: 'end', cx: geometry.xs.at(-1), cy: geometry.ys.at(-1), r: 4 }));
    svg.append(svgEl('line', { class: 'cross', y1: PAD.top, y2: h - PAD.bottom, visibility: 'hidden' }));
    svg.append(svgEl('circle', { class: 'dot', r: 4, visibility: 'hidden' }));
    plot.replaceChildren(svg, tip);
    if (active >= 0) show(active);
  }

  function show(i) {
    if (!svg || !geometry) return;
    active = i;
    const px = geometry.xs[i];
    const py = geometry.ys[i];
    const cross = svg.querySelector('.cross');
    cross.setAttribute('x1', px);
    cross.setAttribute('x2', px);
    cross.setAttribute('visibility', 'visible');
    const dot = svg.querySelector('.dot');
    dot.setAttribute('cx', px);
    dot.setAttribute('cy', py);
    dot.setAttribute('visibility', 'visible');
    tip.replaceChildren(el('strong', '', points[i].n.toLocaleString(lang)), el('span', '', formatDate(points[i], lang, true)));
    tip.hidden = false;
    // Beside the crosshair, on whichever side has room.
    const right = px + 12 + tip.offsetWidth <= plot.clientWidth;
    tip.style.left = `${right ? px + 12 : px - 12 - tip.offsetWidth}px`;
    tip.style.top = `${Math.max(0, Math.min(py - tip.offsetHeight / 2, plot.clientHeight - PAD.bottom - tip.offsetHeight))}px`;
  }

  function hide() {
    active = -1;
    tip.hidden = true;
    svg?.querySelector('.cross')?.setAttribute('visibility', 'hidden');
    svg?.querySelector('.dot')?.setAttribute('visibility', 'hidden');
  }

  const nearest = clientX => {
    const px = clientX - plot.getBoundingClientRect().left;
    let best = 0;
    geometry.xs.forEach((gx, i) => { if (Math.abs(gx - px) < Math.abs(geometry.xs[best] - px)) best = i; });
    return best;
  };
  plot.addEventListener('pointermove', e => geometry && show(nearest(e.clientX)), { signal });
  plot.addEventListener('pointerleave', hide, { signal });
  plot.addEventListener('blur', hide, { signal });
  plot.addEventListener('keydown', e => {
    const step = { ArrowLeft: -1, ArrowRight: 1, Home: -Infinity, End: Infinity }[e.key];
    if (step === undefined) return;
    e.preventDefault();
    const from = active < 0 ? points.length - 1 : active;
    show(Math.max(0, Math.min(points.length - 1, from + step)));
  }, { signal });

  const resize = new ResizeObserver(draw);
  resize.observe(plot);
  signal.addEventListener('abort', () => resize.disconnect());
  return section;
}

/** "+1.2k in the last 30 days" (or 7), else "Since 3 Dec 2026". */
function subtitle(points, lang) {
  for (const days of [30, 7]) {
    const gain = starGrowth(points, days);
    if (gain == null) continue;
    const size = Math.abs(gain);
    return t('starsGain', { n: `${gain >= 0 ? '+' : '−'}${size < 1e4 ? size.toLocaleString(lang) : formatStars(size)}`, days });
  }
  return t('starsSince', { date: formatDate(points[0], lang, true) });
}

function formatDate(p, lang, withYear) {
  return new Intl.DateTimeFormat(lang, { month: 'short', day: 'numeric', ...(withYear && { year: 'numeric' }), timeZone: 'UTC' })
    .format(timeOf(p));
}

function table(points, lang) {
  const tbl = el('table', 'sr-only');
  tbl.append(el('caption', '', t('starsTitle')));
  const head = el('tr');
  head.append(el('th', '', t('starsDate')), el('th', '', t('starsCount')));
  tbl.append(head);
  for (const p of points) {
    const row = el('tr');
    row.append(el('td', '', formatDate(p, lang, true)), el('td', '', p.n.toLocaleString(lang)));
    tbl.append(row);
  }
  return tbl;
}

function el(tag, className, content) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (content != null) e.textContent = content;
  return e;
}

function svgEl(tag, attrs) {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}
