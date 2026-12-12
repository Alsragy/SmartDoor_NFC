import { cx } from '../../utils/cx.js';
import { el, nextUid } from './dom.js';
import { createIcon } from './Icon.js';

const ICON_TONE_CLASS = {
  info: '',
  success: 'modal-dialog__icon--success',
  critical: 'modal-dialog__icon--critical',
  warning: 'modal-dialog__icon--warning',
};

/**
 * Membuka modal independen di `#modal-root`.
 * Terisolasi penuh dari re-render `#app-root`, sehingga tick latar belakang
 * tidak pernah menutup modal atau menghilangkan fokus input.
 */
export function openModal({
  modalRoot = document.getElementById('modal-root'),
  title,
  icon,
  iconTone = 'info',
  size = 'md',
  dismissible = true,
  body,
  footer,
  onClose,
} = {}) {
  if (!modalRoot) throw new Error('#modal-root tidak ditemukan di DOM.');

  const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const titleId = nextUid('modal-title');
  let canDismiss = dismissible;
  let closed = false;

  const closeBtn = el(
    'button',
    {
      type: 'button',
      className: 'modal-dialog__close',
      'aria-label': 'Tutup',
      hidden: !canDismiss,
      onClick: () => requestClose(),
    },
    createIcon('close', { size: 20 }),
  );

  const bodyEl = el('div', { className: 'modal-dialog__body' }, body);
  const footerEl = footer ? el('footer', { className: 'modal-dialog__footer' }, footer) : null;

  const dialogEl = el(
    'div',
    {
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': titleId,
      className: cx('modal-dialog', size === 'lg' ? 'modal-dialog--lg' : 'modal-dialog--md'),
    },
    el(
      'div',
      { className: 'modal-dialog__shell' },
      el(
        'header',
        { className: 'modal-dialog__header' },
        icon && createIcon(icon, { size: 24, className: cx('modal-dialog__icon', ICON_TONE_CLASS[iconTone]) }),
        el('h2', { id: titleId, className: 'modal-dialog__title' }, title),
        closeBtn,
      ),
      bodyEl,
      footerEl,
    ),
  );

  const backdrop = el(
    'div',
    {
      className: 'modal-backdrop',
      onClick: (event) => {
        if (event.target === backdrop) requestClose();
      },
    },
    dialogEl,
  );

  const onKeyDown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      requestClose();
    }
  };

  function close() {
    if (closed) return;
    closed = true;
    window.removeEventListener('keydown', onKeyDown);
    backdrop.remove();
    onClose?.();
    if (previouslyFocused && previouslyFocused.isConnected) {
      previouslyFocused.focus();
    }
  }

  function requestClose() {
    if (canDismiss) close();
  }

  function setDismissible(next) {
    canDismiss = Boolean(next);
    closeBtn.hidden = !canDismiss;
  }

  modalRoot.appendChild(backdrop);
  window.addEventListener('keydown', onKeyDown);

  return {
    element: backdrop,
    dialogEl,
    bodyEl,
    footerEl,
    setDismissible,
    close,
  };
}
