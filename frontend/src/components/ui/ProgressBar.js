import { cx } from '../../utils/cx.js';
import { el } from './dom.js';

const FILL_CLASS = {
  success: 'progress-bar__fill--success',
  info: 'progress-bar__fill--info',
  warning: 'progress-bar__fill--warning',
  critical: 'progress-bar__fill--critical',
};

export function createProgressBar({ value = 0, tone = 'success', label, className = '' } = {}) {
  const clamped = Math.min(100, Math.max(0, Number(value) || 0));
  return el(
    'div',
    {
      role: 'progressbar',
      'aria-label': label,
      'aria-valuenow': Math.round(clamped),
      'aria-valuemin': 0,
      'aria-valuemax': 100,
      className: cx('progress-bar', className),
    },
    el('div', {
      className: cx('progress-bar__fill', FILL_CLASS[tone] ?? FILL_CLASS.success),
      style: { width: `${clamped}%` },
    }),
  );
}
