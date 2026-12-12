import { cx } from '../../utils/cx.js';
import { el } from './dom.js';
import { createIcon } from './Icon.js';

const DISMISS_MS = 5000;
const MAX_VISIBLE = 4;

const TONES = {
  success: { icon: 'verified', className: 'toast--success' },
  info: { icon: 'info', className: 'toast--info' },
  warning: { icon: 'warning', className: 'toast--warning' },
  critical: { icon: 'error', className: 'toast--critical' },
};

/**
 * Manajer notifikasi toast independen yang di-mount di `#toast-root`.
 */
export function createToastManager(root = document.getElementById('toast-root')) {
  if (!root) throw new Error('#toast-root tidak ditemukan di DOM.');
  root.classList.add('toast-stack');

  const active = [];

  function dismiss(entry) {
    clearTimeout(entry.timer);
    entry.el.remove();
    const idx = active.indexOf(entry);
    if (idx !== -1) active.splice(idx, 1);
  }

  function notify({ tone = 'info', title = '', message = '' } = {}) {
    const style = TONES[tone] ?? TONES.info;

    const closeBtn = el(
      'button',
      {
        type: 'button',
        className: 'toast__close',
        'aria-label': 'Tutup notifikasi',
      },
      createIcon('close', { size: 16 }),
    );

    const toastEl = el(
      'div',
      { role: 'status', className: cx('toast', style.className) },
      createIcon(style.icon, { size: 20 }),
      el(
        'div',
        { className: 'toast__body' },
        el('p', { className: 'toast__title' }, title),
        message && el('p', { className: 'toast__message' }, message),
      ),
      closeBtn,
    );

    const entry = { el: toastEl, timer: null };
    closeBtn.addEventListener('click', () => dismiss(entry));
    entry.timer = setTimeout(() => dismiss(entry), DISMISS_MS);

    while (active.length >= MAX_VISIBLE) {
      dismiss(active[0]);
    }
    active.push(entry);
    root.appendChild(toastEl);
  }

  return { notify };
}
