import { cx } from '../../utils/cx.js';
import { createButton } from './Button.js';
import { el } from './dom.js';

export function createPagination({ page, pageCount, onChange } = {}) {
  if (pageCount <= 1) return null;
  const pages = Array.from({ length: pageCount }, (_, i) => i + 1);

  return el(
    'nav',
    { 'aria-label': 'Navigasi halaman', className: 'pagination' },
    createButton({
      size: 'sm',
      icon: 'chevron_left',
      disabled: page <= 1,
      onClick: () => onChange(page - 1),
      children: 'Sebelumnya',
    }),
    pages.map((n) =>
      el(
        'button',
        {
          type: 'button',
          'aria-current': n === page ? 'page' : undefined,
          className: cx('pagination__page', n === page && 'pagination__page--active'),
          onClick: () => onChange(n),
        },
        String(n),
      ),
    ),
    createButton({
      size: 'sm',
      disabled: page >= pageCount,
      onClick: () => onChange(page + 1),
      children: 'Berikutnya',
    }),
  );
}
