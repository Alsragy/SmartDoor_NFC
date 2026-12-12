import { cx } from '../../utils/cx.js';
import { el } from './dom.js';

const SIZE_CLASS = {
  12: 'icon-glyph--xs',
  14: 'icon-glyph--sm',
  16: 'icon-glyph--16',
  18: 'icon-glyph--md',
  20: 'icon-glyph--20',
  22: 'icon-glyph--lg',
  24: 'icon-glyph--xl',
  28: 'icon-glyph--28',
  40: 'icon-glyph--2xl',
};

/** Ikon Material Symbols Outlined (dekoratif, disembunyikan dari screen reader). */
export function createIcon(name, { size = 20, filled = false, className = '' } = {}) {
  const sizeMod = SIZE_CLASS[size];
  return el(
    'span',
    {
      'aria-hidden': 'true',
      className: cx('icon-glyph', filled && 'icon-glyph--filled', sizeMod, className),
      style: !sizeMod ? { fontSize: `${size}px` } : undefined,
    },
    name,
  );
}
