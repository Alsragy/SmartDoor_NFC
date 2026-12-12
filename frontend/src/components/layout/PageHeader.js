import { cx } from '../../utils/cx.js';
import { el, setChildren } from '../../lib/dom.js';

export function createPageHeader({
  eyebrow = '',
  eyebrowTone = 'success',
  title = '',
  description = '',
  actions = null,
} = {}) {
  const dotEl = el('span', {
    className: cx(
      'status-dot status-dot--md',
      eyebrowTone === 'warning' ? 'status-dot--warning' : 'status-dot--success status-dot--pulse',
    ),
  });
  const eyebrowText = document.createTextNode(eyebrow);
  const eyebrowEl = el(
    'p',
    { className: cx('page-header__eyebrow', eyebrowTone === 'warning' && 'page-header__eyebrow--warning') },
    dotEl,
    eyebrowText,
  );

  const titleEl = el('h1', { className: 'page-header__title' }, title);
  const descEl = el('p', { className: 'page-header__desc', hidden: !description }, description);
  const actionsEl = el('div', { className: 'page-header__actions', hidden: !actions }, actions);

  const root = el(
    'header',
    { className: 'page-header' },
    el('div', { className: 'page-header__main' }, eyebrowEl, titleEl, descEl),
    actionsEl,
  );

  const update = (patch = {}) => {
    if (patch.eyebrow !== undefined) {
      eyebrowText.textContent = String(patch.eyebrow ?? '');
    }
    if (patch.eyebrowTone !== undefined) {
      const warn = patch.eyebrowTone === 'warning';
      eyebrowEl.className = cx('page-header__eyebrow', warn && 'page-header__eyebrow--warning');
      dotEl.className = cx('status-dot status-dot--md', warn ? 'status-dot--warning' : 'status-dot--success status-dot--pulse');
    }
    if (patch.title !== undefined) {
      titleEl.textContent = String(patch.title ?? '');
    }
    if (patch.description !== undefined) {
      descEl.hidden = !patch.description;
      descEl.textContent = patch.description ?? '';
    }
    if (patch.actions !== undefined) {
      actionsEl.hidden = !patch.actions;
      if (patch.actions) setChildren(actionsEl, patch.actions);
      else actionsEl.replaceChildren();
    }
  };

  return { root, update };
}
