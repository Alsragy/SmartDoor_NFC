import { ROLES } from '../../config/constants.js';
import { cx } from '../../utils/cx.js';
import { daysUntil, formatIsoDate } from '../../utils/format.js';
import { createButton } from '../ui/Button.js';
import { el, setChildren } from '../ui/dom.js';
import { createHashText } from '../ui/HashText.js';
import { createIcon } from '../ui/Icon.js';
import { createStatusChip } from '../ui/StatusChip.js';

const STATUS = {
  active: { tone: 'success', label: 'Aktif' },
  expiring: { tone: 'warning', label: 'Segera Habis' },
  expired: { tone: 'critical', label: 'Kedaluwarsa' },
  revoked: { tone: 'neutral', label: 'Dicabut' },
};

const HEADERS = ['Pengguna & Kontak', 'Kamar', 'ID Kartu (UID Hashed)', 'Tipe Kredensial', 'Kuota Pintu', 'Masa Berlaku', 'Status', 'Aksi'];

const initialsOf = (name) =>
  name
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

function createAvatar(name, role) {
  return el(
    'span',
    { className: cx('data-table__avatar', role === 'admin' && 'data-table__avatar--admin') },
    initialsOf(name),
  );
}

function createValidityCell(credential, status, now) {
  const days = daysUntil(credential.validUntil, now);
  return [
    el('p', { className: cx('data-table__validity', status === 'expiring' && 'data-table__validity--expiring') }, formatIsoDate(credential.validUntil)),
    el(
      'p',
      { className: 'data-table__block' },
      status === 'revoked' ? 'Akses dicabut' : days >= 0 ? `Sisa ${days} hari` : 'Lewat masa berlaku',
    ),
  ];
}

/**
 * Tabel penghuni & admin beserta pemakaian kuota per pintu (1 Penghuni, 2 Admin per node kunci).
 */
export function createResidentTable({ quotaFor, onRevoke }) {
  const container = el('div');

  function update({ rows, canRevoke, now }) {
    if (rows.length === 0) {
      setChildren(
        container,
        el(
          'div',
          { className: 'empty-state' },
          createIcon('person_search', { size: 28 }),
          'Tidak ada pengguna yang cocok dengan filter.',
        ),
      );
      return;
    }

    setChildren(
      container,
      el(
        'div',
        { className: 'table-wrap' },
        el(
          'table',
          { className: 'data-table data-table--residents' },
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
            rows.map(({ credential: c, status }) => {
              const quota = quotaFor(c.roomId, c.role);
              const statusStyle = STATUS[status] ?? STATUS.active;
              const revoked = status === 'revoked';
              const full = quota.used >= quota.limit;
              return el(
                'tr',
                {
                  className: cx(
                    'data-table__row',
                    revoked && 'data-table__row--revoked',
                    status === 'expiring' && 'data-table__row--expiring',
                  ),
                },
                el(
                  'td',
                  null,
                  el(
                    'div',
                    { className: 'data-table__user' },
                    createAvatar(c.name, c.role),
                    el(
                      'div',
                      { className: 'data-table__user-meta' },
                      el('p', { className: 'data-table__primary text-truncate' }, c.name),
                      el('p', { className: 'data-table__phone' }, c.phone),
                    ),
                  ),
                ),
                el('td', null, el('span', { className: 'room-tag room-tag--info' }, `KM-${c.roomId}`)),
                el(
                  'td',
                  null,
                  createHashText({ value: c.uidHash, head: 8, tail: 4, label: 'hash UID' }),
                  el('p', { className: 'data-table__crypto-tag' }, 'SHA-256 • AES-128'),
                ),
                el(
                  'td',
                  null,
                  createStatusChip({ tone: c.role === 'admin' ? 'warning' : 'success', label: ROLES[c.role]?.label ?? c.role }),
                ),
                el(
                  'td',
                  null,
                  el('p', { className: cx('data-table__quota', full && 'data-table__quota--full') }, `${quota.used} / ${quota.limit}`),
                  el('p', { className: 'data-table__secondary' }, full ? 'Penuh' : 'Tersedia'),
                ),
                el('td', null, createValidityCell(c, status, now)),
                el('td', null, createStatusChip({ tone: statusStyle.tone, dot: !revoked, label: statusStyle.label })),
                el(
                  'td',
                  null,
                  !revoked &&
                    createButton({
                      size: 'sm',
                      variant: 'dangerGhost',
                      icon: 'person_remove',
                      disabled: !canRevoke,
                      title: canRevoke ? undefined : 'Butuh koneksi internet',
                      onClick: () => onRevoke(c),
                      children: 'Cabut Akses',
                    }),
                ),
              );
            }),
          ),
        ),
      ),
    );
  }

  return { element: container, update };
}
