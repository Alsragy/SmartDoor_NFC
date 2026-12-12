import { cx } from '../../utils/cx.js';
import { el, svgEl } from '../ui/dom.js';

const RADIUS = 52;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** Cincin hitung mundur untuk jendela tunggu reader NFC (update in-place tanpa rebuild SVG). */
export function createCountdownRing({ remaining, total }) {
  const progressCircle = svgEl('circle', {
    cx: 60,
    cy: 60,
    r: RADIUS,
    'stroke-dasharray': CIRCUMFERENCE,
    'stroke-dashoffset': 0,
    className: 'countdown-ring__progress',
  });

  const valueEl = el('span', { className: 'countdown-ring__value' }, String(remaining));

  const element = el(
    'div',
    {
      className: 'countdown-ring',
      role: 'timer',
      'aria-live': 'off',
      'aria-label': `Sisa waktu ${remaining} detik`,
    },
    svgEl(
      'svg',
      { viewBox: '0 0 120 120', className: 'countdown-ring__svg' },
      svgEl('circle', { cx: 60, cy: 60, r: RADIUS, className: 'countdown-ring__track' }),
      progressCircle,
    ),
    el('div', { className: 'countdown-ring__center' }, valueEl, el('span', { className: 'countdown-ring__unit' }, 'detik')),
  );

  function update(nextRemaining) {
    const clamped = Math.max(0, nextRemaining);
    const ratio = total > 0 ? clamped / total : 0;
    const urgent = clamped <= 10;

    element.setAttribute('aria-label', `Sisa waktu ${clamped} detik`);
    progressCircle.setAttribute('stroke-dashoffset', String(CIRCUMFERENCE * (1 - ratio)));
    progressCircle.setAttribute('class', cx('countdown-ring__progress', urgent && 'countdown-ring__progress--urgent'));
    valueEl.textContent = String(clamped);
    valueEl.className = cx('countdown-ring__value', urgent && 'countdown-ring__value--urgent');
  }

  update(remaining);
  return { element, update };
}
