import { createIcon } from '../components/ui/Icon.js';
import { cx } from '../utils/cx.js';
import { el } from './dom.js';

const DISMISS_MS = 5000;
const MAX_TOASTS = 4;

const TONES = {
  success: { icon: 'verified', className: 'toast--success' },
  info: { icon: 'info', className: 'toast--info' },
  warning: { icon: 'warning', className: 'toast--warning' },
  critical: { icon: 'error', className: 'toast--critical' },
};

let stackEl = null;
const activeToasts = new Map();

export function initToast(container) {
  if (!container) return;
  stackEl = el('div', {
    className: 'toast-stack',
    'aria-live': 'polite',
  });
  container.replaceChildren(stackEl);
}

function dismissToast(id) {
  const entry = activeToasts.get(id);
  if (!entry) return;
  clearTimeout(entry.timerId);
  entry.node.remove();
  activeToasts.delete(id);
}

let nextToastId = 0;

export function notify({ tone = 'info', title = '', message = '' } = {}) {
  if (!stackEl) return null;

  while (activeToasts.size >= MAX_TOASTS) {
    const oldestKey = activeToasts.keys().next().value;
    dismissToast(oldestKey);
  }

  const id = ++nextToastId;
  const toneConfig = TONES[tone] ?? TONES.info;

  const node = el(
    'div',
    {
      role: 'status',
      className: cx('toast', toneConfig.className),
    },
    createIcon({ name: toneConfig.icon, size: 20 }),
    el(
      'div',
      { className: 'toast__body' },
      el('p', { className: 'toast__title' }, title),
      message ? el('p', { className: 'toast__msg' }, message) : null,
    ),
    el(
      'button',
      {
        type: 'button',
        className: 'toast__close',
        'aria-label': 'Tutup notifikasi',
        onClick: () => dismissToast(id),
      },
      createIcon({ name: 'close', size: 16 }),
    ),
  );

  const timerId = setTimeout(() => dismissToast(id), DISMISS_MS);
  activeToasts.set(id, { node, timerId });
  stackEl.appendChild(node);
  return id;
}
