import { createButton } from './Button.js';
import { el, setChildren } from './dom.js';
import { createIcon } from './Icon.js';
import { openModal } from './Modal.js';

/**
 * Konfirmasi untuk aksi kritis ("Buka Pintu Jarak Jauh", "Cabut Akses").
 * `onConfirm` boleh async; selama berjalan dialog tidak bisa ditutup dan
 * error ditampilkan langsung di dalam dialog.
 */
export function openConfirmDialog({
  modalRoot,
  title,
  description,
  details,
  confirmLabel = 'Konfirmasi',
  tone = 'primary',
  icon = tone === 'destructive' ? 'gpp_maybe' : 'lock_open',
  onConfirm,
  onClose,
} = {}) {
  let busy = false;

  const errorBox = el('p', { role: 'alert', className: 'confirm-dialog__error', hidden: true });
  const body = el(
    'div',
    null,
    el('p', { className: 'confirm-dialog__desc' }, description),
    details && el('div', { className: 'confirm-dialog__details' }, details),
    errorBox,
  );

  const footerWrap = el('div', { className: 'enrollment-modal__success-actions' });

  let modal = null;

  const setError = (msg) => {
    if (msg) {
      setChildren(errorBox, createIcon('error', { size: 18 }), msg);
      errorBox.hidden = false;
    } else {
      errorBox.textContent = '';
      errorBox.hidden = true;
    }
  };

  const renderFooter = () => {
    const cancelBtn = createButton({
      variant: 'secondary',
      disabled: busy,
      onClick: () => modal?.close(),
      children: 'Batal',
    });
    const confirmBtn = createButton({
      variant: tone,
      loading: busy,
      onClick: handleConfirm,
      children: confirmLabel,
    });
    setChildren(footerWrap, cancelBtn, confirmBtn);
    return confirmBtn;
  };

  async function handleConfirm() {
    if (busy) return;
    busy = true;
    setError('');
    modal?.setDismissible(false);
    renderFooter();
    try {
      await onConfirm?.();
      modal?.close();
    } catch (err) {
      busy = false;
      modal?.setDismissible(true);
      setError(err?.message ?? 'Aksi gagal dijalankan.');
      renderFooter();
    }
  }

  const confirmBtn = renderFooter();

  modal = openModal({
    modalRoot,
    title,
    icon,
    iconTone: tone === 'destructive' ? 'critical' : 'success',
    size: 'md',
    dismissible: true,
    body,
    footer: footerWrap,
    onClose,
  });

  confirmBtn.focus();
  return modal;
}
