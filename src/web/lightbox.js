// Full-size picture viewer for the reader's gallery. Arrow keys move,
// Escape or a click outside the picture closes it.
import { t } from './i18n.js';

/** @param {{ url: string, alt: string }[]} images */
export function openLightbox(images, start = 0) {
  if (!images.length) return;
  let index = start;
  const returnFocus = document.activeElement;

  const box = document.createElement('div');
  box.className = 'lightbox';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');

  const img = document.createElement('img');
  img.referrerPolicy = 'no-referrer';
  const caption = document.createElement('p');
  caption.className = 'lightbox-caption';

  const button = (cls, label, text, onClick) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.setAttribute('aria-label', label);
    b.textContent = text;
    b.addEventListener('click', e => { e.stopPropagation(); onClick(); });
    return b;
  };
  const close = button('lightbox-close', t('close'), '×', done);
  const prev = button('lightbox-prev', t('prev'), '‹', () => go(-1));
  const next = button('lightbox-next', t('next'), '›', () => go(1));
  if (images.length < 2) { prev.hidden = true; next.hidden = true; }

  function show() {
    const { url, alt } = images[index];
    img.src = url;
    img.alt = alt || '';
    caption.textContent = [alt, images.length > 1 ? `${index + 1} / ${images.length}` : ''].filter(Boolean).join('  ·  ');
  }
  function go(step) {
    index = (index + step + images.length) % images.length;
    show();
  }
  function onKey(e) {
    if (e.key === 'Escape') done();
    else if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === 'ArrowRight') go(1);
  }
  function done() {
    removeEventListener('keydown', onKey);
    removeEventListener('hashchange', done);
    box.remove();
    document.body.classList.remove('no-scroll');
    returnFocus?.focus?.();
  }

  img.addEventListener('click', e => e.stopPropagation());
  box.addEventListener('click', done);
  addEventListener('keydown', onKey);
  addEventListener('hashchange', done);

  box.append(img, caption, prev, next, close);
  document.body.append(box);
  document.body.classList.add('no-scroll');
  show();
  close.focus();
}
