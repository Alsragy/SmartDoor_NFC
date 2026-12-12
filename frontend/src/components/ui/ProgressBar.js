import { cx } from '../../utils/cx.js';
import { el } from '../../lib/dom.js';

const TONES = {
  success: 'progress__bar--success',
  info: 'progress__bar--info',
  warning: 'progress__bar--warning',
  critical: 'progress__bar--critical',
};

export function createProgressBar({ value = 0, tone = 'success', label = '', className = '' } = {}) {
  const clamped = Math.min(100, Math.max(0, Number(value) || 0));
  const bar = el('div', {
    className: cx('progress__bar', TONES[tone] ?? TONES.success),
    style: { width: `${clamped}%` },
  });

  const root = el(
    'div',
    {
      role: 'progressbar',
      'aria-label': label,
      'aria-valuenow': String(Math.round(clamped)),
      'aria-valuemin': '0',
      'aria-valuemax': '100',
      className: cx('progress', className),
    },
    bar,
  );

  const update = (nextValue, nextTone = tone) => {
    const nextClamped = Math.min(100, Math.max(0, Number(nextValue) || 0));
    root.setAttribute('aria-valuenow', String(Math.round(nextClamped)));
    bar.style.width = `${nextClamped}%`;
    bar.className = cx('progress__bar', TONES[nextTone] ?? TONES.success);
  };

  return { root, update };
}
