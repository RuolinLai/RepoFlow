// Detail page (DESIGN.md 2.2): a two-column reader, like a comic's detail
// page in Mihon. Left: cover, facts, download, table of contents (stays put).
// Right: the README, cleaned up and translated (scrolls).
import { renderReadme, ID_PREFIX } from '../reader/render.js';
import { buildToc } from '../extract/toc.js';
import { getRepo } from './repos.js';
import { templateCover } from './template-cover.js';
import { formatStars, summaryText } from './card.js';
import { openLightbox } from './lightbox.js';
import { setupTranslation } from './reader-translate.js';
import { t, relativeTime } from './i18n.js';

const MIN_PICTURE = 300;   // same limits as covers (src/extract/cover.js)
const MIN_GALLERY = 2;     // one picture is already in the text: a gallery would only repeat it
const SPY_OFFSET = 120;    // a heading counts as "current" once it is this close to the top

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
    view.replaceChildren(el('p', 'detail-status', t('loading')));
    scrollTo(0, 0);

    let repo;
    try {
      repo = await getRepo(id);
    } catch (e) {
      console.error(e);
      if (!signal.aborted) view.replaceChildren(el('p', 'detail-status', t('error')));
      return;
    }
    if (signal.aborted) return;
    if (!repo) {
      view.replaceChildren(notFound(id));
      return;
    }
    document.title = `${repo.name} · RepoFlow`;

    const side = sideColumn(repo, fromHome);
    const article = el('article', 'reader');
    const bar = el('div', 'translate-bar');
    bar.hidden = true;
    const gallery = el('section', 'gallery');
    gallery.hidden = true;
    const holder = el('div', 'readme-holder');
    holder.append(el('p', 'detail-status', t('loading')));
    article.append(bar, gallery, holder);
    const page = el('div', 'detail-page');
    page.append(side.root, article);
    view.replaceChildren(page);

    // ---------- README ----------
    const [owner, name] = (repo.fullName || `${repo.owner}/${repo.name}`).split('/');
    const ctx = { owner, repo: name, branch: repo.branch || 'HEAD', readmePath: repo.readmePath || 'README.md' };
    let md;
    try {
      md = await fetchReadme(ctx, signal);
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

    const codeLabel = (lang, n) => `${lang || t('code')} · ${t('lines', { n })}`;
    const render = text => renderReadme(text, ctx, { codeLabel }).root;
    const { root, gallery: pictures } = renderReadme(md, ctx, { codeLabel });
    holder.replaceChildren(root);
    addCopyButtons(root);
    fillGallery(gallery, pictures);

    // Table of contents: only entries whose heading is still on the page.
    const toc = buildToc(md).filter(item => root.querySelector(`#${CSS.escape(ID_PREFIX + item.id)}`));
    const spy = side.setToc(toc, id => scrollToHeading(holder, id));

    const refresh = () => {
      addCopyButtons(holder.firstElementChild);
      spy.relabel(holder);
      spy.update(holder);
    };

    // ---------- clicks inside the README ----------
    article.addEventListener('click', e => {
      const a = e.target.closest('a[data-anchor]');
      if (a) {
        e.preventDefault();
        scrollToHeading(holder, a.dataset.anchor);
        return;
      }
      const img = e.target.closest('.readme img');
      if (img && !img.closest('a')) {
        const list = galleryList(gallery);
        const i = list.findIndex(p => p.url === img.src);
        openLightbox(i >= 0 ? list : [{ url: img.src, alt: img.alt }], Math.max(i, 0));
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

// ---------- left column ----------

function sideColumn(repo, fromHome) {
  const root = el('aside', 'side');

  const back = el('a', 'back', t('back'));
  back.href = '#/';
  // Going back keeps the feed's place; a page opened from a shared link has no feed behind it.
  back.addEventListener('click', e => {
    if (fromHome) { e.preventDefault(); history.back(); }
  });

  const cover = el('div', 'side-cover');
  if (repo.cover?.url) {
    const img = document.createElement('img');
    img.src = repo.cover.url;
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    img.style.aspectRatio = String(Math.min(Math.max(repo.cover.aspectRatio || 1.6, 0.75), 2.4));
    img.addEventListener('error', () => img.replaceWith(templateCover(repo)), { once: true });
    cover.append(img);
  } else {
    cover.append(templateCover(repo));
  }

  const title = el('h1', 'side-title', repo.name);
  const owner = el('p', 'side-owner', repo.owner || '');
  const summary = el('p', 'side-summary', summaryText(repo));

  const facts = el('p', 'side-facts');
  facts.textContent = [
    `★ ${formatStars(repo.stars || 0)}`,
    repo.language,
    repo.updatedAt && t('updated', { time: relativeTime(repo.updatedAt) }),
  ].filter(Boolean).join('  ·  ');

  const topics = el('div', 'topics');
  for (const topic of (repo.topics || []).slice(0, 6)) topics.append(el('span', 'topic', topic));

  const actions = el('div', 'side-actions');
  if (repo.hasRelease && repo.releaseUrl) {
    const names = t('platforms');
    const dl = link(repo.releaseUrl, 'btn primary', t('download'));
    if (repo.downloads?.length) dl.append(el('span', 'btn-sub', repo.downloads.map(p => names[p] || p).join(' / ')));
    actions.append(dl);
  }
  actions.append(link(repo.url, 'btn', t('openGithub')));

  const nav = el('nav', 'toc');
  nav.hidden = true;

  root.append(back, cover, title, owner, summary, facts, topics, actions, nav);

  return {
    root,
    /** Show the table of contents; returns the scroll-spy that highlights the current section. */
    setToc(items, onPick) {
      const links = new Map();
      if (items.length) {
        nav.hidden = false;
        nav.append(el('h2', 'toc-title', t('contents')));
        const list = el('ol', 'toc-list');
        for (const item of items) {
          const li = el('li', `toc-item level-${item.level}`);
          const a = el('a', '', item.text);
          a.href = '#';
          a.addEventListener('click', e => { e.preventDefault(); onPick(ID_PREFIX + item.id); });
          li.append(a);
          list.append(li);
          links.set(ID_PREFIX + item.id, a);
        }
        nav.append(list);
      }
      let current = null;
      return {
        /** Highlight the last heading that has scrolled past the top. */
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
          const a = links.get(current);
          if (!a) return;
          a.classList.add('active');
          // Keep the highlighted entry visible inside the list, without moving the page.
          const box = nav.getBoundingClientRect();
          const r = a.getBoundingClientRect();
          if (r.top < box.top || r.bottom > box.bottom) nav.scrollTop += r.top - box.top - box.height / 3;
        },
        /** Use the headings' current text, so a translated page gets a translated list. */
        relabel(holder) {
          for (const [id, a] of links) {
            const h = holder.querySelector(`#${CSS.escape(id)}`);
            if (h?.textContent.trim()) a.textContent = h.textContent.trim();
          }
        },
      };
    },
  };
}

function notFound(id) {
  const box = el('div', 'detail-status');
  box.append(el('p', '', t('notFound')));
  const [owner, name] = id.split('__');
  if (owner && name) box.append(link(`https://github.com/${owner}/${name}`, 'btn', t('openGithub')));
  const home = el('a', 'btn', t('back'));
  home.href = '#/';
  box.append(home);
  return box;
}

// ---------- README helpers ----------

async function fetchReadme({ owner, repo, branch, readmePath }, signal) {
  const path = readmePath.split('/').map(encodeURIComponent).join('/');
  const res = await fetch(`https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(branch)}/${path}`, { signal });
  if (res.status === 404) return '';
  if (!res.ok) throw new Error(`README ${res.status}`);
  return res.text();
}

function scrollToHeading(holder, id) {
  const h = holder.querySelector(`#${CSS.escape(id)}`);
  if (!h) return;
  // Open any folded section the heading sits in.
  for (let d = h.closest('details'); d; d = d.parentElement?.closest('details')) d.open = true;
  const top = h.getBoundingClientRect().top + scrollY - 80; // below the sticky header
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

// ---------- gallery ----------

function fillGallery(section, pictures) {
  if (pictures.length < MIN_GALLERY) return;
  const strip = el('div', 'gallery-strip');
  for (const p of pictures) {
    const b = el('button', 'thumb');
    b.type = 'button';
    b.dataset.url = p.url;
    b.dataset.alt = p.alt;
    const img = document.createElement('img');
    img.src = p.url;
    img.alt = p.alt;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    // Measured for real now: small images and odd strips are icons, not pictures.
    img.addEventListener('load', () => {
      const r = img.naturalWidth / img.naturalHeight;
      if (img.naturalWidth < MIN_PICTURE || r < 0.4 || r > 4) dropThumb(section, b);
    }, { once: true });
    img.addEventListener('error', () => dropThumb(section, b), { once: true });
    b.append(img);
    b.addEventListener('click', () => {
      const list = galleryList(section);
      openLightbox(list, list.findIndex(x => x.url === p.url));
    });
    strip.append(b);
  }
  section.append(el('h2', 'gallery-title', t('pictures')), strip);
  section.hidden = false;
}

function dropThumb(section, thumb) {
  thumb.remove();
  if (section.querySelectorAll('.thumb').length < MIN_GALLERY) section.hidden = true;
}

function galleryList(section) {
  return [...section.querySelectorAll('.thumb')].map(b => ({ url: b.dataset.url, alt: b.dataset.alt }));
}

// ---------- small helpers ----------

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
