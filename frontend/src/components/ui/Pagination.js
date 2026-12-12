import { cx } from '../../utils/cx.js';
import { el, setChildren } from '../../lib/dom.js';
import { createButton } from './Button.js';

export function createPagination({ page = 1, pageCount = 1, onChange } = {}) {
  const root = el('nav', {
    'aria-label': 'Navigasi halaman',
    className: 'pagination',
  });

  const update = ({ page: nextPage, pageCount: nextCount }) => {
    if (nextCount <= 1) {
      root.hidden = true;
      root.replaceChildren();
      return;
    }

    root.hidden = false;
    const prevBtn = createButton({
      size: 'sm',
      icon: 'chevron_left',
      text: 'Sebelumnya',
      disabled: nextPage <= 1,
      onClick: () => onChange?.(nextPage - 1),
    });

    const pageButtons = Array.from({ length: nextCount }, (_, i) => {
      const n = i + 1;
      const active = n === nextPage;
      return el(
        'button',
        {
          type: 'button',
          'aria-current': active ? 'page' : null,
          className: cx('pagination__page', active && 'is-active'),
          onClick: () => onChange?.(n),
        },
        String(n),
      );
    });

    const nextBtn = createButton({
      size: 'sm',
      text: 'Berikutnya',
      disabled: nextPage >= nextCount,
      onClick: () => onChange?.(nextPage + 1),
    });

    setChildren(root, prevBtn, pageButtons, nextBtn);
  };

  update({ page, pageCount });
  return { root, update };
}
