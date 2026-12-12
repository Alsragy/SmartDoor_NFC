import { cx } from '../../utils/cx.js';
import { truncateMiddle } from '../../utils/format.js';
import { el, setChildren } from './dom.js';
import { createIcon } from './Icon.js';

/** Hash/UID monospace dengan potongan tengah dan tombol salin. */
export function createHashText({ value, head = 6, tail = 4, info = false, className = '', label = 'hash' } = {}) {
  let resetTimer = null;
  const copyBtn = el(
    'button',
    {
      type: 'button',
      className: 'hash-text__copy',
      'aria-label': `Salin ${label}`,
      title: 'Salin',
    },
    createIcon('content_copy', { size: 14 }),
  );

  const setCopiedState = (copied) => {
    copyBtn.classList.toggle('hash-text__copy--copied', copied);
    copyBtn.setAttribute('aria-label', copied ? `${label} tersalin` : `Salin ${label}`);
    copyBtn.title = copied ? 'Tersalin' : 'Salin';
    setChildren(copyBtn, createIcon(copied ? 'check' : 'content_copy', { size: 14 }));
  };

  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedState(true);
      clearTimeout(resetTimer);
      resetTimer = setTimeout(() => setCopiedState(false), 1500);
    } catch {
      setCopiedState(false);
    }
  });

  return el(
    'span',
    { className: cx('hash-text', info && 'hash-text--info', className) },
    el('span', { title: value }, truncateMiddle(value, head, tail)),
    copyBtn,
  );
}
