import { cx } from '../../utils/cx.js';
import { el } from './dom.js';
import { createIcon } from './Icon.js';

const VALUE_TONE_CLASS = {
  default: '',
  success: 'stat-card__value--success',
  info: 'stat-card__value--info',
  warning: 'stat-card__value--warning',
  critical: 'stat-card__value--critical',
};

const GLOW_CLASS = {
  critical: 'stat-card--glow-critical',
  primary: 'stat-card--glow-primary',
  warning: 'stat-card--glow-warning',
};

/** Kartu metrik ringkasan: label, badge opsional, nilai utama, dan konten footer. */
export function createStatCard({ label, icon, badge, value, unit, tone = 'default', glow, children } = {}) {
  return el(
    'article',
    { className: cx('stat-card', glow && GLOW_CLASS[glow]) },
    el(
      'div',
      { className: 'stat-card__top' },
      el('p', { className: 'eyebrow stat-card__label' }, label),
      badge ?? (icon ? createIcon(icon, { size: 22, className: 'text-secondary' }) : null),
    ),
    el(
      'p',
      { className: 'stat-card__metric' },
      el('span', { className: cx('stat-card__value', VALUE_TONE_CLASS[tone]) }, value),
      unit != null && unit !== '' && el('span', { className: 'stat-card__unit' }, unit),
    ),
    children && el('div', { className: 'stat-card__footer' }, children),
  );
}
