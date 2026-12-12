import { cx } from '../../utils/cx.js';
import { el } from '../../lib/dom.js';
import { createIcon } from './Icon.js';

const CHIP_TONES = {
  success: 'status-chip--success',
  info: 'status-chip--info',
  warning: 'status-chip--warning',
  critical: 'status-chip--critical',
  neutral: 'status-chip--neutral',
};

const DOT_TONES = {
  success: 'status-dot--success',
  info: 'status-dot--info',
  warning: 'status-dot--warning',
  critical: 'status-dot--critical',
  neutral: 'status-dot--neutral',
};

/** Chip status berbentuk pil (khusus metadata status, bukan tombol). */
export function createStatusChip({ tone = 'neutral', dot = false, pulse = false, icon = null, text, children, className } = {}) {
  return el(
    'span',
    {
      className: cx('status-chip', CHIP_TONES[tone] ?? CHIP_TONES.neutral, className),
    },
    dot
      ? el('span', {
          className: cx('status-dot status-dot--sm', DOT_TONES[tone] ?? DOT_TONES.neutral, pulse && 'status-dot--pulse'),
        })
      : null,
    icon ? createIcon({ name: icon, size: 12 }) : null,
    text ?? children,
  );
}
