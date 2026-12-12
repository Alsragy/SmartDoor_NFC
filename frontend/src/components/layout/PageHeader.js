import { cx } from '../../utils/cx.js';
import { el, setChildren } from '../ui/dom.js';

export function createPageHeader({ eyebrow, eyebrowTone = 'success', title, description, actions } = {}) {
  const eyebrowText = document.createTextNode(eyebrow ?? '');
  const eyebrowEl = el(
    'p',
    { className: cx('page-header__eyebrow', eyebrowTone === 'warning' && 'page-header__eyebrow--warning') },
    el('span', { className: 'page-header__dot' }),
    eyebrowText,
  );

  const actionsEl = actions ? el('div', { className: 'page-header__actions' }, actions) : null;

  const element = el(
    'header',
    { className: 'page-header' },
    el(
      'div',
      { className: 'page-header__copy' },
      eyebrowEl,
      el('h1', { className: 'page-header__title' }, title),
      description && el('p', { className: 'page-header__desc' }, description),
    ),
    actionsEl,
  );

  return {
    element,
    setEyebrowTone(tone) {
      eyebrowEl.classList.toggle('page-header__eyebrow--warning', tone === 'warning');
    },
    setActions(nextActions) {
      if (actionsEl) setChildren(actionsEl, nextActions);
    },
  };
}
