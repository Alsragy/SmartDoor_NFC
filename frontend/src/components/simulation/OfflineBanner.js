import { el } from '../../lib/dom.js';
import { createIcon } from '../ui/Icon.js';

/** Banner peringatan saat gateway kehilangan koneksi internet. */
export function createOfflineBanner({ state } = {}) {
  const queueSpan = el('span', { className: 'font-mono text-tertiary-light' });

  const root = el(
    'div',
    {
      role: 'status',
      className: 'offline-banner',
      hidden: Boolean(state?.internetOnline),
    },
    createIcon({ name: 'cloud_off', size: 24, className: 'mt-0.5 text-tertiary-light' }),
    el(
      'div',
      { className: 'text-sm' },
      el('p', { className: 'font-semibold text-tertiary-light' }, 'Mode Luring: koneksi internet gateway terputus'),
      el(
        'p',
        { className: 'mt-0.5 text-slate-300' },
        'Kunci pintu tetap berjalan dengan whitelist lokal. Setiap tap disimpan di antrean lokal ESP32 (',
        queueSpan,
        ') dan dikirim sebagai "Susulan Luring" ketika internet kembali ON. Perintah remote dinonaktifkan sementara.',
      ),
    ),
  );

  const update = (nextState) => {
    if (!nextState) return;
    root.hidden = Boolean(nextState.internetOnline);
    queueSpan.textContent = `${nextState.localQueue.length} event`;
  };

  if (state) update(state);
  return { root, update };
}
