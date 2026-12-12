import { el, setChildren } from '../../lib/dom.js';
import { createButton, updateButton } from './Button.js';
import { createIcon } from './Icon.js';
import { openModal } from './Modal.js';

/**
 * Konfirmasi untuk aksi kritis. `onConfirm` boleh async; selama berjalan
 * dialog tidak bisa ditutup, dan error ditampilkan di dalam dialog.
 */
export function openConfirmDialog({
  title = '',
  description = '',
  details = null,
  confirmLabel = 'Konfirmasi',
  tone = 'primary',
  icon = tone === 'destructive' ? 'gpp_maybe' : 'lock_open',
  onConfirm,
  onClose,
} = {}) {
  let busy = false;

  const errorText = el('span');
  const errorBox = el(
    'p',
    {
      role: 'alert',
      className: 'alert-box alert-box--critical mt-4',
      hidden: true,
    },
    createIcon({ name: 'error', size: 18 }),
    errorText,
  );

  const detailsBox = details
    ? el('div', { className: 'mt-4 inset-well inset-well--p4' }, details)
    : null;

  const bodyContent = el(
    'div',
    {},
    el('p', { className: 'text-sm text-slate-300' }, description),
    detailsBox,
    errorBox,
  );

  const cancelBtn = createButton({
    text: 'Batal',
    onClick: () => modal.close(),
  });

  const confirmBtn = createButton({
    variant: tone,
    text: confirmLabel,
    autofocus: true,
    onClick: async () => {
      if (busy) return;
      busy = true;
      errorBox.hidden = true;
      errorText.textContent = '';
      modal.setDismissible(false);
      updateButton(cancelBtn, { disabled: true });
      updateButton(confirmBtn, { loading: true });

      try {
        await onConfirm?.();
        modal.close();
      } catch (err) {
        errorText.textContent = err?.message ?? 'Aksi gagal dijalankan.';
        errorBox.hidden = false;
      } finally {
        busy = false;
        modal.setDismissible(true);
        updateButton(cancelBtn, { disabled: false });
        updateButton(confirmBtn, { loading: false });
      }
    },
  });

  const modal = openModal({
    title,
    icon,
    iconTone: tone === 'destructive' ? 'text-critical-light' : 'text-primary-light',
    dismissible: true,
    content: bodyContent,
    footer: [cancelBtn, confirmBtn],
    onClose,
  });

  // Ensure initial focus lands on confirm button cleanly
  queueMicrotask(() => {
    if (confirmBtn.isConnected) confirmBtn.focus();
  });

  return {
    close: () => modal.close(),
    setDetails: (nextDetails) => {
      if (detailsBox) setChildren(detailsBox, nextDetails);
    },
  };
}
