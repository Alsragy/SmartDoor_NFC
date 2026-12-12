import { cx } from '../../utils/cx.js';
import { el } from './dom.js';
import { createIcon } from './Icon.js';

const ICON_TONE_CLASS = {
  primary: '',
  secondary: 'panel__icon--secondary',
  warning: 'panel__icon--warning',
  critical: 'panel__icon--critical',
};

/** Container permukaan (`panel`) atau kartu telemetri kaca (`glass-card`). */
export function createPanel({ tag = 'section', glass = false, flush = false, className = '', ariaLabel, children } = {}) {
  return el(
    tag,
    {
      className: cx(glass ? 'glass-card' : 'panel', flush && 'panel--flush', className),
      'aria-label': ariaLabel,
    },
    children,
  );
}

export function createPanelHeader({ icon, iconTone = 'primary', title, subtitle, action } = {}) {
  return el(
    'header',
    { className: 'panel__header' },
    el(
      'div',
      { className: 'panel__header-main' },
      icon && createIcon(icon, { size: 22, className: cx('panel__icon', ICON_TONE_CLASS[iconTone]) }),
      el(
        'div',
        { className: 'panel__title-group' },
        el('h2', { className: 'panel__title' }, title),
        subtitle && el('p', { className: 'panel__subtitle' }, subtitle),
      ),
    ),
    action,
  );
}
