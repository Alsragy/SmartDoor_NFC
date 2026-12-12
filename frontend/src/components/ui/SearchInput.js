import { cx } from '../../utils/cx.js';
import { sanitizeSearch } from '../../utils/sanitize.js';
import { el } from './dom.js';
import { createIcon } from './Icon.js';

/**
 * Input pencarian ber-sanitasi dengan hotkey Ctrl/⌘ + K.
 * Komponen persistent: di-mount sekali agar mengetik tidak pernah terhapus/blur saat tick latar belakang.
 */
export function createSearchInput({ value = '', onChange, placeholder = '', label = 'Cari', className = '' } = {}) {
  const input = el('input', {
    type: 'search',
    value,
    maxLength: 64,
    autoComplete: 'off',
    spellcheck: 'false',
    placeholder,
    className: 'field search-input__field',
  });

  input.addEventListener('input', () => {
    const cleaned = sanitizeSearch(input.value);
    if (cleaned !== input.value) {
      const pos = input.selectionStart ?? cleaned.length;
      input.value = cleaned;
      try {
        input.setSelectionRange(Math.min(pos, cleaned.length), Math.min(pos, cleaned.length));
      } catch {
        // Abaikan pada browser yang tidak mendukung setSelectionRange untuk type=search
      }
    }
    onChange?.(cleaned);
  });

  const onKeyDown = (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      input.focus();
    }
  };
  window.addEventListener('keydown', onKeyDown);

  const element = el(
    'label',
    { className: cx('search-input', className) },
    el('span', { className: 'sr-only' }, label),
    createIcon('search', { size: 18, className: 'search-input__icon' }),
    input,
    el('kbd', { className: 'search-input__kbd' }, 'Ctrl K'),
  );

  return {
    element,
    input,
    setValue(next) {
      if (input.value !== next) input.value = next;
    },
    destroy() {
      window.removeEventListener('keydown', onKeyDown);
    },
  };
}
