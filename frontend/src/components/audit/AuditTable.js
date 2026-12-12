import { el, setChildren } from '../../lib/dom.js';
import { cx } from '../../utils/cx.js';
import { formatDayLabel, formatNumber, formatShortTime, formatTime } from '../../utils/format.js';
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
    el(
      'p',
      { className: cx('text-label-mono-md font-semibold', offline ? 'text-tertiary-light' : 'text-slate-100') },
      formatTime(entry.eventAt),
    ),
    el(
      'p',
      {
        className: offline ? 'table-subline text-tertiary-light' : 'mt-0.5 text-xs text-slate-500',
        style: offline ? { color: 'var(--color-tertiary-light)' } : undefined,
      },
      offline ? `Disinkronkan ${formatShortTime(entry.syncedAt)} WIB` : formatDayLabel(entry.eventAt, now),
    ),
  ];
}

function createRoomTag(roomId, offline) {
  return el(
    'span',
    { className: cx('room-tag', offline && 'room-tag--warning') },
    `Kamar ${roomId}`,
  );
}

/** Tabel riwayat akses ledger (desktop) / kartu bertumpuk (mobile). */
export function createAuditTable({ entries = [], now = Date.now() } = {}) {
  const root = el('div');

  const render = (nextEntries = [], nextNow = Date.now()) => {
    if (nextEntries.length === 0) {
      setChildren(
        root,
        el(
          'div',
          { className: 'empty-state' },
          createIcon({ name: 'search_off', size: 28 }),
          'Tidak ada log yang cocok dengan filter.',
        ),
      );
      return;
    }

    const desktopTable = el(
      'div',
      { className: 'table-wrap table-wrap--desktop' },
      el(
        'table',
        { className: 'data-table data-table--audit' },
        el(
          'thead',
          {},
          el(
            'tr',
            {},
            HEADERS.map((h) => el('th', { scope: 'col', className: 'eyebrow' }, h)),
          ),
        ),
        el(
          'tbody',
          {},
          nextEntries.map((entry) => {
            const offline = entry.syncMode === 'offline';
            const method = METHOD[entry.method] ?? { icon: 'contactless', label: entry.method };
            return el(
              'tr',
              { className: offline ? 'is-warning' : '' },
              el('td', {}, createTimeCell(entry, nextNow)),
              el('td', {}, createRoomTag(entry.roomId, offline)),
              el('td', { className: 'text-sm font-semibold text-slate-100' }, entry.name),
              el('td', {}, createDirectionBadge(entry.direction)),
              el(
                'td',
                {},
                el(
                  'span',
                  { className: 'method-cell' },
                  createIcon({ name: method.icon, size: 18, className: 'text-secondary-light' }),
                  method.label,
                ),
              ),
              el(
                'td',
                {},
                createHashText({ value: entry.txHash, label: 'hash transaksi', className: 'text-secondary-light' }),
                el('p', { className: 'table-subline' }, `Blok #${formatNumber(entry.blockNumber)}`),
              ),
              el('td', {}, createSyncBadge(entry.syncMode)),
            );
          }),
        ),
      ),
    );

    const mobileList = el(
      'ul',
      { className: 'audit-mobile-list' },
      nextEntries.map((entry) => {
        const offline = entry.syncMode === 'offline';
        const method = METHOD[entry.method] ?? { icon: 'contactless', label: entry.method };
        return el(
          'li',
          { className: cx('inset-well audit-mobile-card', offline && 'inset-well--ring-warning') },
          el(
            'div',
            { className: 'audit-mobile-card__top' },
            el('div', {}, createTimeCell(entry, nextNow)),
            createSyncBadge(entry.syncMode),
          ),
          el(
            'div',
            { className: 'audit-mobile-card__tags' },
            createRoomTag(entry.roomId, offline),
            createDirectionBadge(entry.direction),
          ),
          el(
            'p',
            { className: 'text-sm font-semibold text-slate-100' },
            entry.name,
            ' ',
            el('span', { className: 'font-normal text-slate-400' }, `• ${method.label}`),
          ),
          createHashText({ value: entry.txHash, label: 'hash transaksi', className: 'text-secondary-light' }),
        );
      }),
    );

    setChildren(root, desktopTable, mobileList);
  };

  render(entries, now);

  return {
    root,
    update: (nextEntries = [], nextNow = Date.now()) => render(nextEntries, nextNow),
  };
}
