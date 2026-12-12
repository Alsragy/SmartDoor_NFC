import { el } from '../../lib/dom.js';
import { cx } from '../../utils/cx.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const RADIUS = 52;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

function svgEl(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, val] of Object.entries(attrs)) {
    node.setAttribute(key, String(val));
  }
  return node;
}

/** Cincin hitung mundur untuk jendela tunggu reader NFC. */
export function createCountdownRing({ remaining, total }) {
  const trackCircle = svgEl('circle', {
    cx: 60,
    cy: 60,
    r: RADIUS,
    'stroke-width': 6,
    class: 'countdown-ring__track',
  });

  const arcCircle = svgEl('circle', {
    cx: 60,
    cy: 60,
    r: RADIUS,
    'stroke-width': 6,
    'stroke-linecap': 'round',
    'stroke-dasharray': CIRCUMFERENCE,
    'stroke-dashoffset': 0,
    class: 'countdown-ring__arc',
  });

  const svg = svgEl('svg', {
    viewBox: '0 0 120 120',
    class: 'countdown-ring__svg',
  });
  svg.append(trackCircle, arcCircle);

  const valueEl = el('span', { className: 'countdown-ring__value' });
  const unitEl = el('span', { className: 'countdown-ring__unit' }, 'detik');

  const root = el(
    'div',
    {
      className: 'countdown-ring',
      role: 'timer',
      'aria-live': 'off',
    },
    svg,
    el('div', { className: 'countdown-ring__center' }, valueEl, unitEl),
  );

  const update = (nextRemaining, nextTotal = total) => {
    const ratio = nextTotal > 0 ? nextRemaining / nextTotal : 0;
    const urgent = nextRemaining <= 10;

    root.setAttribute('aria-label', `Sisa waktu ${nextRemaining} detik`);
    arcCircle.setAttribute('stroke-dashoffset', String(CIRCUMFERENCE * (1 - ratio)));
    arcCircle.setAttribute('class', cx('countdown-ring__arc', urgent && 'countdown-ring__arc--urgent'));
    valueEl.textContent = String(nextRemaining);
    valueEl.className = cx('countdown-ring__value', urgent && 'countdown-ring__value--urgent');
  };

  update(remaining, total);

  return { root, update };
}
