// A donut chart in SVG: one ring split into parts, a 2px gap between them, and a
// label in the middle. Used by the interests page's "Your interests" for the
// channel shares. Pure DOM, no library.

const NS = 'http://www.w3.org/2000/svg';
const GAP = 2; // px of surface between parts

/** The path of one ring segment from angle a0 to a1 (radians, 0 at the top, clockwise). */
function arc(cx, cy, r0, r1, a0, a1) {
  const pt = (r, a) => `${(cx + r * Math.sin(a)).toFixed(2)} ${(cy - r * Math.cos(a)).toFixed(2)}`;
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M ${pt(r1, a0)} A ${r1} ${r1} 0 ${large} 1 ${pt(r1, a1)} L ${pt(r0, a1)} A ${r0} ${r0} 0 ${large} 0 ${pt(r0, a0)} Z`;
}

/**
 * @param {{ key: string, value: number, className?: string, title?: string }[]} parts in the order to draw, clockwise from the top
 * @param {{ size?: number, thickness?: number, onHover?: (key: string|null) => void, onClick?: (key: string) => void }} [o]
 * @returns {{ svg: SVGSVGElement, highlight: (key: string|null) => void }}
 */
export function donut(parts, { size = 168, thickness = 22, onHover = () => {}, onClick = null } = {}) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('class', 'donut');
  svg.setAttribute('role', 'img');
  const c = size / 2;
  const r1 = c - 2; // outer radius, a little room for the hover growth
  const r0 = r1 - thickness;
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  const half = GAP / 2 / ((r0 + r1) / 2); // half the gap, as an angle at the ring's middle
  const nodes = new Map();
  let at = 0;
  for (const p of parts) {
    const sweep = (p.value / total) * 2 * Math.PI;
    let node;
    if (parts.length === 1) { // one part: a whole ring, no gap
      node = document.createElementNS(NS, 'circle');
      node.setAttribute('cx', c);
      node.setAttribute('cy', c);
      node.setAttribute('r', (r0 + r1) / 2);
      node.setAttribute('fill', 'none');
      node.setAttribute('stroke-width', thickness);
    } else {
      node = document.createElementNS(NS, 'path');
      const a0 = at + Math.min(half, sweep / 4);
      const a1 = at + sweep - Math.min(half, sweep / 4);
      node.setAttribute('d', arc(c, c, r0, r1, a0, a1));
    }
    node.setAttribute('class', `donut-part ${p.className || ''}`);
    if (p.title) {
      const title = document.createElementNS(NS, 'title');
      title.textContent = p.title;
      node.append(title);
    }
    node.addEventListener('mouseenter', () => onHover(p.key));
    node.addEventListener('mouseleave', () => onHover(null));
    if (onClick) node.addEventListener('click', () => onClick(p.key));
    svg.append(node);
    nodes.set(p.key, node);
    at += sweep;
  }
  return {
    svg,
    /** Fade every part but this one; null shows them all. */
    highlight(key) {
      svg.classList.toggle('focus', key !== null);
      for (const [k, node] of nodes) node.classList.toggle('on', k === key);
    },
  };
}
