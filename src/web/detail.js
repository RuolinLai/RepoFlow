// Detail page, "magazine" layout:
//   hero      blurred cover behind the site name, cover, title, stars / updated / owner,
//             buttons (download, GitHub, like, save)
//   facts     how hard it is to start, where it runs, programming language
//   stars     the star count over time, once the daily job has two days of it (src/web/star-chart.js)
//   preview   the README's pictures, laid out by count (src/web/gallery.js)
//   reader    the README regrouped into sections (src/reader/sections.js), translated,
//             with the section list on the right
import { renderReadme } from '../reader/render.js';
import { difficulty } from '../extract/difficulty.js';
import { getRepo } from './repos.js';
import { templateCover } from './template-cover.js';
import { formatStars, createCard } from './card.js';
import { loadIndex, fetchRepos } from './feed.js';
import { similarRepos } from '../rank/mix.js';
import { categoriesOf } from './categories.js';
import { masonryGrid } from './masonry-grid.js';
import { remember } from './repos.js';
import { openLightbox } from './lightbox.js';
import { measure, renderGallery } from './gallery.js';
import { setupTranslation } from './reader-translate.js';
import { onUser, requireUser } from './auth.js';
import { reactionsFor, setReaction } from './reactions.js';
import { toast } from './toast.js';
import { markOpened } from './history.js';
import { requestInclusion } from './requests.js';
import { t, relativeTime } from './i18n.js';
import { starChart } from './star-chart.js';

const SPY_OFFSET = 120; // a section counts as "current" once its heading is this close to the top

export function createDetail() {
  const view = document.getElementById('detail');
  let leave = null; // aborts the open page's work and listeners

  /** @param {{ fromHome?: boolean }} [opts] fromHome: the feed is the previous history entry */
  async function show(id, { fromHome = false } = {}) {
    leave?.abort();
    const ac = new AbortController();
    leave = ac;
    const { signal } = ac;

    view.hidden = false;
    view.replaceChildren(hero(null, fromHome), el('p', 'detail-status', t('loading')));
    scrollTo(0, 0);

    let repo;
    try {
      repo = await getRepo(id);
    } catch (e) {
      console.error(e);
      if (!signal.aborted) view.replaceChildren(hero(null, fromHome), el('p', 'detail-status', t('error')));
      return;
    }
    if (signal.aborted) return;
    if (!repo) {
      view.replaceChildren(hero(null, fromHome), notFound(id));
      return;
    }
    document.title = `${repo.name} · RepoFlow`;
    if (!repo.external) markOpened(repo.id); // an interest signal for the home feed
    else requestInclusion(repo.id); // not in the pool yet: ask the daily job to add it

    const facts = el('div', 'facts');
    facts.hidden = true;
    const preview = el('section', 'preview');
    preview.hidden = true;
    const gallery = el('div', 'gallery');
    preview.append(el('h2', 'd-h2', t('preview')), gallery);
    const bar = el('div', 'translate-bar');
    bar.hidden = true;
    const holder = el('div', 'readme-holder');
    holder.append(el('p', 'detail-status', t('loading')));
    const reader = el('article', 'reader');
    reader.append(bar, holder);
    const toc = el('nav', 'toc');
    toc.hidden = true;
    const cols = el('div', 'd-cols');
    cols.append(reader, toc);
    const body = el('div', 'wrap d-body');
    const stars = starChart(repo.starHistory, signal);
    body.append(...[facts, stars, preview, cols].filter(Boolean));
    const similar = el('section', 'wrap d-similar');
    similar.hidden = true;
    view.replaceChildren(hero(repo, fromHome, signal), body, similar);
    fillFacts(facts, repo, '');
    fillSimilar(similar, repo, signal).catch(e => console.warn('no similar repos', e));

    // ---------- README ----------
    const [owner, name] = (repo.fullName || `${repo.owner}/${repo.name}`).split('/');
    const ctx = { owner, repo: name, branch: repo.branch || 'HEAD', readmePath: repo.readmePath || 'README.md' };
    let md;
    try {
      md = await fetchReadme(ctx, signal);
      // Outside the pool the README's file name is not known: ask GitHub for it.
      if (!md && repo.external) md = await fetchReadmeFromApi(ctx, signal);
    } catch (e) {
      if (signal.aborted) return;
      console.error(e);
      holder.replaceChildren(el('p', 'detail-status', t('readmeError')));
      return;
    }
    if (signal.aborted) return;
    if (!md.trim()) {
      holder.replaceChildren(el('p', 'detail-status', t('noReadme')));
      return;
    }
    fillFacts(facts, repo, md);

    const opts = {
      codeLabel: (lang, n) => `${lang || t('code')} · ${t('lines', { n })}`,
      sections: { intro: t('intro'), features: t('features'), install: t('install'), devDocs: n => t('devDocs', { n }) },
    };
    const render = text => dropCover(renderReadme(text, ctx, opts).root, repo);
    const { root, gallery: pictures, toc: entries } = renderReadme(md, ctx, opts);
    dropCover(root, repo);
    holder.replaceChildren(root);
    addCopyButtons(root);
    const spy = sectionList(toc, entries, id => scrollToHeading(holder, id));

    // ---------- pictures ----------
    let shown = []; // the pictures the preview kept, for the lightbox
    measure(pictures).then(images => {
      if (signal.aborted || !images.length) return;
      shown = images;
      renderGallery(gallery, images, i => openLightbox(images, i), n => t('morePictures', { n }));
      preview.hidden = false;
      spy.update(holder);
    });

    const refresh = () => {
      addCopyButtons(holder.firstElementChild);
      spy.relabel(holder);
      spy.update(holder);
    };

    // ---------- clicks inside the README ----------
    reader.addEventListener('click', e => {
      const a = e.target.closest('a[data-anchor]');
      if (a) {
        e.preventDefault();
        scrollToHeading(holder, a.dataset.anchor);
        return;
      }
      const img = e.target.closest('.readme img');
      if (img && !img.closest('a')) {
        const i = shown.findIndex(p => p.url === img.src);
        openLightbox(i >= 0 ? shown : [{ url: img.src, alt: img.alt }], Math.max(i, 0));
      }
    }, { signal });

    let frame = 0;
    addEventListener('scroll', () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => spy.update(holder));
    }, { passive: true, signal });
    spy.update(holder);

    // ---------- translation ----------
    setupTranslation({ bar, holder, original: root, md, repoId: repo.id, render, onSwap: refresh, signal })
      .catch(e => console.warn('translation', e));
  }

  return {
    show,
    hide() {
      leave?.abort();
      leave = null;
      view.hidden = true;
      view.replaceChildren();
    },
  };
}

// ---------- similar repos ----------

/** "Similar projects" under the README: the pool's repos most like this one (src/rank/mix.js). */
async function fillSimilar(box, repo, signal) {
  const entries = await loadIndex();
  if (!entries || signal.aborted) return;
  const entry = entries.find(e => e.id === repo.id)
    ?? { id: repo.id, topics: repo.topics || [], lang: repo.language || null, channels: categoriesOf(repo), score: 0 };
  const repos = await fetchRepos(similarRepos(entry, entries, 8));
  if (signal.aborted || !repos.length) return;
  const grid = el('div', 'grid');
  box.append(el('h2', 'd-h2', t('similar')), grid);
  box.hidden = false;
  const relayout = masonryGrid(grid);
  for (const r of repos) {
    remember(r);
    grid.append(createCard(r, relayout));
  }
  relayout();
}

// ---------- hero ----------

/** The top block. Without a repo (loading, not found) it is only the bar with the site name and the way back. */
function hero(repo, fromHome, signal) {
  const root = el('header', 'hero');
  const bg = el('div', 'hero-bg');
  bg.setAttribute('aria-hidden', 'true');

  const top = el('nav', 'wrap hero-top');
  const logo = el('a', 'hero-logo', 'RepoFlow');
  logo.href = '#/';
  const back = el('a', 'hero-back');
  back.href = '#/';
  back.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
  back.append(el('span', '', t('back')));
  // Going back keeps the feed's place; a page opened from a shared link has no feed behind it.
  back.addEventListener('click', e => {
    if (fromHome) { e.preventDefault(); history.back(); }
  });
  top.append(logo, back);
  root.append(bg, top);
  if (!repo) {
    root.classList.add('bare');
    return root;
  }

  const cover = el('div', 'hero-cover');
  if (repo.cover?.url) {
    const img = document.createElement('img');
    img.src = repo.cover.url;
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    cover.style.aspectRatio = String(clamp(repo.cover.aspectRatio || 1.6, 1.2, 2.4));
    img.addEventListener('error', () => {
      img.replaceWith(templateCover(repo));
      bg.style.backgroundImage = '';
      bg.replaceChildren(templateCover(repo));
    }, { once: true });
    cover.append(img);
    bg.style.backgroundImage = `url(${JSON.stringify(repo.cover.url)})`;
  } else {
    // No picture: the template cover's colors make the background.
    cover.style.aspectRatio = '1.9';
    cover.append(templateCover(repo));
    bg.append(templateCover(repo));
  }

  const info = el('div', 'hero-info');
  info.append(el('h1', 'hero-title', repo.name));
  const meta = el('p', 'hero-meta');
  for (const s of [
    `★ ${formatStars(repo.stars || 0)}`,
    repo.updatedAt && t('updated', { time: relativeTime(repo.updatedAt) }),
    repo.owner,
  ]) if (s) meta.append(el('span', '', s));
  info.append(meta);

  const actions = el('div', 'hero-actions');
  if (repo.hasRelease && repo.releaseUrl) {
    const names = t('platforms');
    const platforms = (repo.downloads || []).map(p => names[p] || p);
    const dl = link(repo.releaseUrl, 'btn primary',
      platforms.length === 1 ? t('downloadFor', { p: platforms[0] }) : t('download'));
    if (platforms.length > 1) dl.append(el('small', '', platforms.join(' / ')));
    actions.append(dl);
  }
  actions.append(link(repo.url, 'btn ghost', t('openGithub')));
  // Likes and saves need the repo in the pool, or a request for it (firestore.rules).
  actions.append(...reactionButtons(repo.id, signal, repo.external));
  info.append(actions);

  const inner = el('div', 'wrap hero-inner');
  inner.append(cover, info);
  root.append(inner);
  return root;
}

// ---------- like and save ----------

/**
 * Two toggles. Signed out, a click asks to sign in first. The button flips at once
 * and flips back if the write fails.
 */
function reactionButtons(repoId, signal, external = false) {
  const kinds = [
    { kind: 'likes', off: t('like'), on: t('liked'), icon: ['♡', '♥'] },
    { kind: 'saves', off: t('save'), on: t('savedOne'), icon: ['☆', '★'] },
  ];
  let uid = null;
  const state = { likes: false, saves: false };
  const buttons = kinds.map(k => {
    const b = el('button', 'btn ghost react');
    b.type = 'button';
    b.dataset.kind = k.kind;
    return b;
  });
  const paint = () => buttons.forEach((b, i) => {
    const k = kinds[i];
    const on = state[k.kind];
    b.setAttribute('aria-pressed', String(on));
    b.replaceChildren(el('span', 'react-icon', k.icon[on ? 1 : 0]), document.createTextNode(on ? k.on : k.off));
  });
  paint();

  // Whose reactions are shown; a sign-in or sign-out reloads them. A click waits
  // for that load, so a late answer never overwrites the click.
  let loading = Promise.resolve();
  onUser(user => {
    uid = user?.uid ?? null;
    Object.assign(state, { likes: false, saves: false });
    paint();
    const mine = uid;
    loading = !mine ? Promise.resolve() : reactionsFor(mine, repoId).then(found => {
      if (uid === mine && !signal?.aborted) { Object.assign(state, found); paint(); }
    }, e => console.warn('reactions', e));
  }, signal);

  buttons.forEach((b, i) => b.addEventListener('click', async () => {
    const { kind } = kinds[i];
    if (b.disabled) return;
    b.disabled = true;
    try {
      const user = await requireUser();
      if (!user) return; // closed the sign-in window
      await loading;
      if (user.uid !== uid || signal?.aborted) return;
      const on = !state[kind];
      state[kind] = on;
      paint();
      try {
        if (external) await requestInclusion(repoId); // the rules check the request exists
        await setReaction(uid, kind, repoId, on);
      } catch (e) {
        state[kind] = !on;
        paint();
        throw e;
      }
    } catch (e) {
      console.error(e);
      toast(t('actionFailed'));
    } finally {
      b.disabled = false;
    }
  }, { signal }));
  return buttons;
}

// ---------- facts ----------

/** How hard it is to start, where it runs, the language. A fact without evidence is left out. */
function fillFacts(box, repo, md) {
  const names = t('platforms');
  // Before the README arrives: the level the daily job saved. After: the same rules on the README.
  const [owner, name] = (repo.fullName || `${repo.owner}/${repo.name}`).split('/');
  const { level, platforms } = md
    ? difficulty({ downloads: repo.downloads || [], readme: md, owner, name, topics: repo.topics || [] })
    : { level: repo.level ?? null, platforms: repo.platforms || [] };
  const where = platforms.includes('cross') ? t('anyComputer') : platforms.map(p => names[p] || p).join(' / ');
  const cells = [
    [t('factLevel'), level && t(`level_${level}`)],
    [t('factPlatform'), where],
    [t('factLanguage'), repo.language],
  ].filter(([, v]) => v);
  box.replaceChildren(...cells.map(([k, v]) => {
    const cell = el('div', 'fact');
    cell.append(el('p', 'k', k), el('p', 'v', v));
    return cell;
  }));
  box.style.setProperty('--n', cells.length);
  box.hidden = !cells.length;
}

// ---------- section list (right column) ----------

function sectionList(nav, entries, onPick) {
  const links = new Map();
  if (entries.length > 1) {
    nav.hidden = false;
    nav.append(el('p', 'toc-title', t('contents')));
    const list = el('ol', 'toc-list');
    for (const item of entries) {
      const a = el('a', '', item.text);
      a.href = '#';
      a.addEventListener('click', e => { e.preventDefault(); onPick(item.id); });
      const li = el('li');
      li.append(a);
      list.append(li);
      links.set(item.id, a);
    }
    nav.append(list);
  }
  let current = null;
  return {
    /** Highlight the last section whose heading has scrolled past the top. */
    update(holder) {
      let active = null;
      for (const id of links.keys()) {
        const h = holder.querySelector(`#${CSS.escape(id)}`);
        if (!h) continue;
        if (h.getBoundingClientRect().top < SPY_OFFSET) active = id;
        else break;
      }
      active ??= links.keys().next().value ?? null;
      if (active === current) return;
      links.get(current)?.classList.remove('active');
      current = active;
      links.get(current)?.classList.add('active');
    },
    /** Use the headings' current text, so a translated page gets a translated list. */
    relabel(holder) {
      for (const [id, a] of links) {
        const h = holder.querySelector(`#${CSS.escape(id)}`);
        if (h?.matches('h1, h2, h3, h4, h5, h6') && h.textContent.trim()) a.textContent = h.textContent.trim();
      }
    },
  };
}

function notFound(id) {
  const box = el('div', 'detail-status');
  box.append(el('p', '', t('notFound')));
  const [owner, name] = id.split('__');
  if (owner && name) box.append(link(`https://github.com/${owner}/${name}`, 'btn', t('openGithub')));
  return box;
}

// ---------- README helpers ----------

/** The header already shows the cover: the same picture at the top of the introduction would repeat it. */
function dropCover(root, repo) {
  const url = repo.cover?.url;
  if (!url) return root;
  for (const img of root.querySelectorAll('.rs-intro img')) {
    if (img.src !== url) continue;
    let box = img.closest('a') || img;
    while (box.parentElement && !box.parentElement.matches('section') && box.parentElement.textContent.trim() === box.textContent.trim() && !box.parentElement.querySelectorAll('img')[1]) box = box.parentElement;
    box.remove();
  }
  return root;
}

async function fetchReadme({ owner, repo, branch, readmePath }, signal) {
  const path = readmePath.split('/').map(encodeURIComponent).join('/');
  const res = await fetch(`https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(branch)}/${path}`, { signal });
  if (res.status === 404) return '';
  if (!res.ok) throw new Error(`README ${res.status}`);
  return res.text();
}

async function fetchReadmeFromApi({ owner, repo }, signal) {
  const res = await fetch(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/readme`, {
    headers: { Accept: 'application/vnd.github.raw' }, signal,
  });
  if (res.status === 404) return '';
  if (!res.ok) throw new Error(`README ${res.status}`);
  return res.text();
}

function scrollToHeading(holder, id) {
  const h = holder.querySelector(`#${CSS.escape(id)}`);
  if (!h) return;
  // Open any folded block the heading sits in (the developer docs, a <details> in the README).
  for (let d = h.closest('details'); d; d = d.parentElement?.closest('details')) d.open = true;
  const top = h.getBoundingClientRect().top + scrollY - 24;
  scrollTo({ top, behavior: 'smooth' });
}

function addCopyButtons(root) {
  if (!root) return;
  for (const box of root.querySelectorAll('.code-fold')) {
    if (box.querySelector('.copy')) continue;
    const b = el('button', 'copy', t('copy'));
    b.type = 'button';
    b.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(box.querySelector('pre').textContent);
        b.textContent = t('copied');
        setTimeout(() => { b.textContent = t('copy'); }, 1500);
      } catch { /* clipboard blocked: nothing to do */ }
    });
    box.append(b);
  }
}

// ---------- small helpers ----------

const clamp = (x, lo, hi) => Math.min(Math.max(x, lo), hi);

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text != null) e.textContent = text;
  return e;
}

function link(href, className, text) {
  const a = el('a', className, text);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}
