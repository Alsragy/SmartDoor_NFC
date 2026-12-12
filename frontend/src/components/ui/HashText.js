import { cx } from '../../utils/cx.js';
import { truncateMiddle } from '../../utils/format.js';
import { el } from '../../lib/dom.js';
import { createIcon } from './Icon.js';

/** Hash/UID monospace dengan potongan tengah dan tombol salin. */
export function createHashText({ value = '', head = 6, tail = 4, className = '', label = 'hash' } = {}) {
  let timerId = null;
  let copied = false;

  const copyBtn = el(
    'button',
    {
      type: 'button',
      className: 'hash-text__copy',
      'aria-label': `Salin ${label}`,
      title: 'Salin',
    },
    createIcon({ name: 'content_copy', size: 14 }),
  );

  const renderIcon = (isCopied) => {
    copyBtn.setAttribute('aria-label', isCopied ? `${label} tersalin` : `Salin ${label}`);
    copyBtn.setAttribute('title', isCopied ? 'Tersalin' : 'Salin');
    copyBtn.replaceChildren(
      createIcon({
        name: isCopied ? 'check' : 'content_copy',
        size: 14,
        className: isCopied ? 'text-primary-light' : '',
      }),
    );
  };

  copyBtn.addEventListener('click', async () => {
    clearTimeout(timerId);
    try {
      await navigator.clipboard.writeText(value);
      copied = true;
    } catch {
      copied = false;
    }
    renderIcon(copied);
    if (copied) {
      timerId = setTimeout(() => {
        copied = false;
        renderIcon(false);
      }, 1500);
    }
  });

  return el(
    'span',
    { className: cx('hash-text', className) },
    el('span', { title: value }, truncateMiddle(value, head, tail)),
    copyBtn,
  );
}
