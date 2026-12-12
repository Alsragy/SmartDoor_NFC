import { cx } from '../../utils/cx.js';
import { el } from './dom.js';

/**
 * Grup tombol pilihan tunggal persistent.
 * Option: `{ value: string, label: string, dotTone?: 'success' | 'warning' }`
 */
export function createSegmentedControl({ options = [], value = '', onChange, label, className = '' } = {}) {
  let current = value;
  const buttons = new Map();

  const container = el(
    'div',
    { role: 'radiogroup', 'aria-label': label, className: cx('segmented-control', className) },
    options.map((option) => {
      const selected = option.value === current;
      const btn = el(
        'button',
        {
          type: 'button',
          role: 'radio',
          'aria-checked': String(selected),
          className: cx('segmented-control__item', selected && 'segmented-control__item--active'),
          onClick: () => {
            if (option.value !== current) {
              setValue(option.value);
              onChange?.(option.value);
            }
          },
        },
        option.dotTone && el('span', { className: cx('segmented-control__dot', `segmented-control__dot--${option.dotTone}`) }),
        option.label,
      );
      buttons.set(option.value, btn);
      return btn;
    }),
  );

  function setValue(next) {
    current = next;
    for (const [optVal, btn] of buttons.entries()) {
      const active = optVal === current;
      btn.setAttribute('aria-checked', String(active));
      btn.classList.toggle('segmented-control__item--active', active);
    }
  }

  return { element: container, setValue };
}
