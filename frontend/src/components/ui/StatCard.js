import { cx } from '../../utils/cx.js';
import { el, setChildren } from '../../lib/dom.js';
import { createIcon } from './Icon.js';

const VALUE_TONES = {
  default: '',
  success: 'stat-card__value--success',
  info: 'stat-card__value--info',
  warning: 'stat-card__value--warning',
  critical: 'stat-card__value--critical',
};

/** Kartu metrik ringkasan: label, badge opsional, nilai utama, dan konten footer. */
export function createStatCard({
  label = '',
  icon = null,
  badge = null,
  value = '',
  unit = '',
  tone = 'default',
  glow = '',
  footer = null,
} = {}) {
  const rightSlot = el('div', { className: 'shrink-0' });
  const setBadge = (nextBadge, nextIcon = icon) => {
    if (nextBadge) {
      setChildren(rightSlot, nextBadge);
    } else if (nextIcon) {
      setChildren(rightSlot, createIcon({ name: nextIcon, size: 22, className: 'text-secondary-light' }));
    } else {
      rightSlot.replaceChildren();
    }
  };
  setBadge(badge, icon);

  const valueEl = el(
    'span',
    { className: cx('stat-card__value', VALUE_TONES[tone]) },
    value,
  );
  const unitEl = el('span', { className: 'stat-card__unit', hidden: !unit }, unit);
  const footerEl = el('div', { className: 'stat-card__footer', hidden: !footer });
  if (footer) setChildren(footerEl, footer);

  const root = el(
    'article',
    { className: cx('panel stat-card', glow) },
    el(
      'div',
      { className: 'stat-card__top' },
      el('p', { className: 'eyebrow stat-card__label' }, label),
      rightSlot,
    ),
    el('p', { className: 'stat-card__metric' }, valueEl, unitEl),
    footerEl,
  );

  const update = (patch = {}) => {
    if (patch.value !== undefined) {
      valueEl.textContent = String(patch.value);
    }
    if (patch.tone !== undefined) {
      valueEl.className = cx('stat-card__value', VALUE_TONES[patch.tone]);
    }
    if (patch.unit !== undefined) {
      unitEl.hidden = !patch.unit;
      unitEl.textContent = patch.unit ?? '';
    }
    if (patch.badge !== undefined || patch.icon !== undefined) {
      setBadge(patch.badge, patch.icon ?? icon);
    }
    if (patch.footer !== undefined) {
      footerEl.hidden = !patch.footer;
      if (patch.footer) setChildren(footerEl, patch.footer);
      else footerEl.replaceChildren();
    }
    if (patch.glow !== undefined) {
      root.className = cx('panel stat-card', patch.glow);
    }
  };

  return { root, update };
}
