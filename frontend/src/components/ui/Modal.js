import { cx } from '../../utils/cx.js';
import { el, nextId, setChildren } from '../../lib/dom.js';
import { createIcon } from './Icon.js';

let modalRootEl = null;

export function initModalRoot(container) {
  modalRootEl = container;
}

/**
 * Modal berbasis <dialog> native di #modal-root (terisolasi dari #app-root).
 */
export function openModal({
  title = '',
  icon = null,
  iconTone = 'text-secondary-light',
  dismissible = true,
  size = 'md',
  content = null,
  footer = null,
  onClose = null,
} = {}) {
  if (!modalRootEl) {
    throw new Error('Modal root belum diinisialisasi. Panggil initModalRoot(#modal-root).');
  }

  let canDismiss = Boolean(dismissible);
  let closed = false;
  const titleId = nextId('modal-title');

  const titleEl = el('h2', { id: titleId, className: 'modal__title' }, title);
  const closeBtn = el(
    'button',
    {
      type: 'button',
      className: 'modal__close',
      'aria-label': 'Tutup',
      hidden: !canDismiss,
      onClick: () => requestClose(),
    },
    createIcon({ name: 'close', size: 20 }),
  );

  const headerEl = el(
    'header',
    { className: 'modal__header' },
    icon ? createIcon({ name: icon, size: 24, className: cx('mt-0.5', iconTone) }) : null,
    titleEl,
    closeBtn,
  );

  const bodyEl = el('div', { className: 'modal__body' }, content);
  const footerEl = el('footer', { className: 'modal__footer', hidden: !footer }, footer);

  const frameEl = el('div', { className: 'modal__frame' }, headerEl, bodyEl, footerEl);

  const dialog = el(
    'dialog',
    {
      'aria-labelledby': titleId,
      className: cx('modal', size === 'lg' ? 'modal--lg' : 'modal--md'),
    },
    frameEl,
  );

  const cleanup = () => {
    if (closed) return;
    closed = true;
    if (dialog.open) dialog.close();
    dialog.remove();
    onClose?.();
  };

  const requestClose = () => {
    if (!canDismiss) return;
    cleanup();
  };

  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    requestClose();
  });

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) requestClose();
  });

  modalRootEl.appendChild(dialog);
  dialog.showModal();

  return {
    dialog,
    close: cleanup,
    setDismissible: (next) => {
      canDismiss = Boolean(next);
      closeBtn.hidden = !canDismiss;
    },
    setTitle: (nextTitle) => {
      titleEl.textContent = String(nextTitle ?? '');
    },
    setContent: (nextContent) => {
      setChildren(bodyEl, nextContent);
    },
    setFooter: (nextFooter) => {
      footerEl.hidden = !nextFooter;
      if (nextFooter) setChildren(footerEl, nextFooter);
      else footerEl.replaceChildren();
    },
  };
}
