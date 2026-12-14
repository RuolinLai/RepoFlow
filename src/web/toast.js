// A short message at the bottom of the window that goes away by itself.
let box = null;
let timer = 0;

export function toast(text, ms = 3000) {
  if (!box) {
    box = document.createElement('div');
    box.className = 'toast';
    box.setAttribute('role', 'status');
    document.body.append(box);
  }
  box.textContent = text;
  box.classList.add('show');
  clearTimeout(timer);
  timer = setTimeout(() => box.classList.remove('show'), ms);
}
