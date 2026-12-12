import { el } from '../ui/dom.js';
import { createIcon } from '../ui/Icon.js';

/** Banner peringatan saat gateway kehilangan koneksi internet. */
export function createOfflineBanner() {
  const countSpan = el('span', { className: 'offline-banner__count' }, '0 event');
  const element = el(
    'div',
    { role: 'status', className: 'offline-banner', hidden: true },
    createIcon('cloud_off', { size: 24, className: 'offline-banner__icon' }),
    el(
      'div',
      { className: 'offline-banner__body' },
      el('p', { className: 'offline-banner__title' }, 'Mode Luring: koneksi internet gateway terputus'),
      el(
        'p',
        { className: 'offline-banner__text' },
        'Kunci pintu tetap berjalan dengan whitelist lokal. Setiap tap disimpan di antrean lokal ESP32 (',
        countSpan,
        ') dan dikirim sebagai "Susulan Luring" ketika internet kembali ON. Perintah remote dinonaktifkan sementara.',
      ),
    ),
  );

  function update(state) {
    element.hidden = state.internetOnline;
    countSpan.textContent = `${state.localQueue.length} event`;
  }

  return { element, update };
}
