import { cx } from '../../utils/cx.js';
import { el } from './dom.js';
import { createIcon } from './Icon.js';

const TONE_CLASS = {
  success: 'status-chip--success',
  info: 'status-chip--info',
  warning: 'status-chip--warning',
  critical: 'status-chip--critical',
  neutral: 'status-chip--neutral',
};

/** Chip status berbentuk pil (khusus metadata status, bukan tombol). */
export function createStatusChip({ tone = 'neutral', dot = false, pulse = false, icon, className = '', label } = {}) {
  return el(
    'span',
    { className: cx('status-chip', TONE_CLASS[tone] ?? TONE_CLASS.neutral, className) },
    dot && el('span', { className: cx('status-chip__dot', pulse && 'status-chip__dot--pulse') }),
    icon && createIcon(icon, { size: 12 }),
    label,
  );
}
