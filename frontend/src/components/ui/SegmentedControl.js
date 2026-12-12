import { cx } from '../../utils/cx.js';
import { el, setChildren } from '../../lib/dom.js';

/** Grup tombol pilihan tunggal. */
export function createSegmentedControl({ options = [], value = '', onChange, label = '', className = '' } = {}) {
  let currentValue = value;
  const buttons = new Map();

  const root = el('div', {
    role: 'radiogroup',
    'aria-label': label,
    className: cx('segmented', className),
  });

  const syncSelection = (nextVal) => {
    currentValue = nextVal;
    for (const [optVal, btn] of buttons.entries()) {
      const selected = optVal === currentValue;
      btn.setAttribute('aria-checked', selected ? 'true' : 'false');
      btn.classList.toggle('is-selected', selected);
    }
  };

  const renderOptions = (opts) => {
    buttons.clear();
    const nodes = opts.map((option) => {
      const selected = option.value === currentValue;
      const btn = el(
        'button',
        {
          type: 'button',
          role: 'radio',
          'aria-checked': selected ? 'true' : 'false',
          className: cx('segmented__item', selected && 'is-selected'),
          onClick: () => {
            if (option.value !== currentValue) {
              syncSelection(option.value);
            }
            onChange?.(option.value);
          },
        },
        option.label,
      );
      buttons.set(option.value, btn);
      return btn;
    });
    setChildren(root, nodes);
  };

  renderOptions(options);

  return {
    root,
    getValue: () => currentValue,
    setValue: (nextVal) => syncSelection(nextVal),
    setOptions: (nextOpts) => renderOptions(nextOpts),
  };
}
