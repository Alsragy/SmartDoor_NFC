import { cx } from '../../utils/cx.js';
import { el } from '../../lib/dom.js';

export function createSwitch({ checked = false, onChange, label = '', tone = 'success', className = '' } = {}) {
  let isChecked = Boolean(checked);

  const root = el(
    'button',
    {
      type: 'button',
      role: 'switch',
      'aria-checked': isChecked ? 'true' : 'false',
      'aria-label': label,
      className: cx(
        'switch',
        tone === 'info' ? 'switch--info' : 'switch--success',
        isChecked && 'is-checked',
        className,
      ),
      onClick: () => {
        setChecked(!isChecked);
        onChange?.(isChecked);
      },
    },
    el('span', { className: 'switch__thumb' }),
  );

  function setChecked(nextVal) {
    isChecked = Boolean(nextVal);
    root.setAttribute('aria-checked', isChecked ? 'true' : 'false');
    root.classList.toggle('is-checked', isChecked);
  }

  return { root, setChecked };
}
