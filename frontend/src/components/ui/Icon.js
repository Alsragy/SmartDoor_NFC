import { cx } from '../../utils/cx.js';
import { el } from '../../lib/dom.js';

/** Ikon Material Symbols Outlined (dekoratif, disembunyikan dari screen reader). */
export function createIcon({ name, size = 20, filled = false, rot90 = false, className } = {}) {
  return el(
    'span',
    {
      'aria-hidden': 'true',
      className: cx('icon-glyph', filled && 'icon-glyph--filled', rot90 && 'icon-glyph--rot90', className),
      style: {
        fontSize: `${size}px`,
        fontVariationSettings: `'FILL' ${filled ? 1 : 0}, 'wght' 400`,
      },
    },
    name,
  );
}
