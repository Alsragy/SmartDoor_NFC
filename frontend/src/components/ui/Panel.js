import { cx } from '../../utils/cx.js';
import { el } from '../../lib/dom.js';
import { createIcon } from './Icon.js';

/** Container permukaan (`panel`) atau kartu telemetri kaca (`glass`). */
export function createPanel({
  as = 'section',
  glass = false,
  flush = false,
  className = '',
  children = [],
  ariaLabel,
  ariaLabelledBy,
} = {}) {
  const baseClass = glass
    ? cx('glass-card', !flush && 'glass-card--padded')
    : cx('panel', flush ? 'panel--flush' : 'panel--padded');

  return el(
    as,
    {
      className: cx(baseClass, className),
      'aria-label': ariaLabel ?? null,
      'aria-labelledby': ariaLabelledBy ?? null,
    },
    children,
  );
}

export function createPanelHeader({ icon = null, iconClassName = 'text-primary', title = '', subtitle = '', action = null } = {}) {
  return el(
    'header',
    { className: 'panel-header' },
    el(
      'div',
      { className: 'panel-header__title-wrap' },
      icon ? createIcon({ name: icon, size: 22, className: cx('mt-0.5', iconClassName) }) : null,
      el(
        'div',
        { className: 'min-w-0' },
        el('h2', { className: 'panel-header__title' }, title),
        subtitle ? el('p', { className: 'panel-header__subtitle' }, subtitle) : null,
      ),
    ),
    action,
  );
}
