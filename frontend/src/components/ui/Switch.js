import { cx } from '../../utils/cx.js';
import { el } from './dom.js';

export function createSwitch({ checked = false, onChange, label, tone = 'success', className = '' } = {}) {
  let current = Boolean(checked);

  const button = el(
    'button',
    {
      type: 'button',
      role: 'switch',
      'aria-checked': String(current),
      'aria-label': label,
      className: cx('switch', tone === 'info' && 'switch--info', current && 'switch--checked', className),
      onClick: () => onChange?.(!current),
    },
    el('span', { className: 'switch__thumb' }),
  );

  const setChecked = (next) => {
    current = Boolean(next);
    button.setAttribute('aria-checked', String(current));
    button.classList.toggle('switch--checked', current);
  };

  return { element: button, setChecked };
}
