import { cx } from '../../utils/cx.js';
import { sanitizeSearch } from '../../utils/sanitize.js';
import { el } from '../../lib/dom.js';
import { createIcon } from './Icon.js';

/** Input pencarian ber-sanitasi dengan hotkey Ctrl/⌘ + K. */
export function createSearchInput({ value = '', onChange, placeholder = '', label = '', className = '' } = {}) {
  const input = el('input', {
    type: 'search',
    value,
    maxLength: 64,
    autoComplete: 'off',
    spellcheck: 'false',
    placeholder,
    className: 'field search-box__input',
  });

  input.addEventListener('input', () => {
    const clean = sanitizeSearch(input.value);
    if (input.value !== clean) {
      const start = input.selectionStart;
      input.value = clean;
      if (typeof start === 'number') {
        const pos = Math.min(start, clean.length);
        input.setSelectionRange(pos, pos);
      }
    }
    onChange?.(clean);
  });

  const onKeyDown = (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      input.focus();
    }
  };
  window.addEventListener('keydown', onKeyDown);

  const root = el(
    'label',
    { className: cx('search-box', className) },
    el('span', { className: 'sr-only' }, label),
    createIcon({ name: 'search', size: 18, className: 'search-box__icon' }),
    input,
    el('kbd', { className: 'search-box__kbd' }, 'Ctrl K'),
  );

  return {
    root,
    input,
    getValue: () => input.value,
    setValue: (nextVal) => {
      input.value = sanitizeSearch(nextVal ?? '');
    },
    focus: () => input.focus(),
    destroy: () => window.removeEventListener('keydown', onKeyDown),
  };
}
