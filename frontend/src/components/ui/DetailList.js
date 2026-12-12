import { el } from '../../lib/dom.js';

/** Daftar pasangan label-nilai untuk isi dialog/kartu. */
export function createDetailList(items = []) {
  return el(
    'dl',
    { className: 'detail-list' },
    items.map(([label, value]) =>
      el(
        'div',
        { className: 'detail-list__row' },
        el('dt', { className: 'detail-list__label' }, label),
        el('dd', { className: 'detail-list__value' }, value),
      ),
    ),
  );
}
