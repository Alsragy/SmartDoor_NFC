import { cx } from '../../utils/cx.js';
import { formatDayLabel, formatNumber, formatShortTime, formatTime } from '../../utils/format.js';
import { el, setChildren } from '../ui/dom.js';
import { createHashText } from '../ui/HashText.js';
import { createIcon } from '../ui/Icon.js';
import { createDirectionBadge, createSyncBadge } from './SyncBadge.js';

const METHOD = {
  nfc: { icon: 'contactless', label: 'Kartu NFC' },
  remote: { icon: 'settings_remote', label: 'Remote Dashboard' },
  sensor: { icon: 'sensors', label: 'Sensor Pintu Dalam' },
};

const HEADERS = ['Waktu & Tanggal (WIB)', 'Kamar', 'Nama', 'Arah', 'Metode', 'ID Transaksi (Hash)', 'Sinkronisasi'];

function createTimeCell(entry, now) {
  const offline = entry.syncMode === 'offline';
  return [
    el('p', { className: cx('data-table__time', offline && 'data-table__time--offline') }, formatTime(entry.eventAt)),
    el(
      'p',
      { className: cx('data-table__sync-note', offline && 'data-table__sync-note--offline') },
      offline ? `Disinkronkan ${formatShortTime(entry.syncedAt)} WIB` : formatDayLabel(entry.eventAt, now),
    ),
  ];
}

function createRoomTag(roomId, offline) {
  return el('span', { className: cx('room-tag', offline && 'room-tag--offline') }, `Kamar ${roomId}`);
}

/** Tabel riwayat akses ledger (desktop) / kartu bertumpuk (mobile). */
export function createAuditTable() {
  const container = el('div');

  function update(entries, now) {
    if (entries.length === 0) {
      setChildren(
        container,
        el(
          'div',
          { className: 'empty-state' },
          createIcon('search_off', { size: 28 }),
          'Tidak ada log yang cocok dengan filter.',
        ),
      );
      return;
    }

    const desktopTable = el(
      'div',
      { className: 'table-desktop' },
      el(
        'table',
        { className: 'data-table data-table--audit' },
        el(
          'thead',
          null,
          el(
            'tr',
            null,
            HEADERS.map((h) => el('th', { scope: 'col' }, h)),
          ),
        ),
        el(
          'tbody',
          null,
          entries.map((entry) => {
            const offline = entry.syncMode === 'offline';
            const method = METHOD[entry.method] ?? METHOD.nfc;
            return el(
              'tr',
              { className: cx('data-table__row', offline && 'data-table__row--offline') },
              el('td', null, createTimeCell(entry, now)),
              el('td', null, createRoomTag(entry.roomId, offline)),
              el('td', null, el('span', { className: 'data-table__primary' }, entry.name)),
              el('td', null, createDirectionBadge(entry.direction)),
              el(
                'td',
                null,
                el('span', { className: 'data-table__method' }, createIcon(method.icon, { size: 18, className: 'text-secondary' }), method.label),
              ),
              el(
                'td',
                null,
                createHashText({ value: entry.txHash, info: true, label: 'hash transaksi' }),
                el('p', { className: 'data-table__block' }, `Blok #${formatNumber(entry.blockNumber)}`),
              ),
              el('td', null, createSyncBadge(entry.syncMode)),
            );
          }),
        ),
      ),
    );

    const mobileList = el(
      'ul',
      { className: 'table-mobile-list' },
      entries.map((entry) => {
        const offline = entry.syncMode === 'offline';
        const method = METHOD[entry.method] ?? METHOD.nfc;
        return el(
          'li',
          { className: cx('audit-mobile-card', offline && 'audit-mobile-card--offline') },
          el(
            'div',
            { className: 'audit-mobile-card__top' },
            el('div', null, createTimeCell(entry, now)),
            createSyncBadge(entry.syncMode),
          ),
          el('div', { className: 'audit-mobile-card__tags' }, createRoomTag(entry.roomId, offline), createDirectionBadge(entry.direction)),
          el(
            'p',
            { className: 'audit-mobile-card__name' },
            entry.name,
            ' ',
            el('span', { className: 'audit-mobile-card__method' }, `• ${method.label}`),
          ),
          createHashText({ value: entry.txHash, info: true, label: 'hash transaksi' }),
        );
      }),
    );

    setChildren(container, desktopTable, mobileList);
  }

  return { element: container, update };
}
