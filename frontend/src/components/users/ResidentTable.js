import { ROLES } from '../../config/constants.js';
import { el, setChildren } from '../../lib/dom.js';
import { cx } from '../../utils/cx.js';
import { daysUntil, formatIsoDate } from '../../utils/format.js';
import { createButton } from '../ui/Button.js';
import { createHashText } from '../ui/HashText.js';
import { createIcon } from '../ui/Icon.js';
import { createStatusChip } from '../ui/StatusChip.js';

const STATUS = {
  active: { tone: 'success', label: 'Aktif' },
  expiring: { tone: 'warning', label: 'Segera Habis' },
  expired: { tone: 'critical', label: 'Kedaluwarsa' },
  revoked: { tone: 'neutral', label: 'Dicabut' },
};

const HEADERS = [
  'Pengguna & Kontak',
  'Kamar',
  'ID Kartu (UID Hashed)',
  'Tipe Kredensial',
  'Kuota Pintu',
  'Masa Berlaku',
  'Status',
  'Aksi',
];

function initialsOf(name) {
  return String(name || '')
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function createAvatar(name, role) {
  return el(
    'span',
    {
      className: cx('user-avatar', role === 'admin' ? 'user-avatar--admin' : 'user-avatar--resident'),
    },
    initialsOf(name),
  );
}

function createValidityCell(credential, status, now) {
  const days = daysUntil(credential.validUntil, now);
  return [
    el(
      'p',
      { className: cx('text-sm', status === 'expiring' ? 'font-semibold text-tertiary-light' : 'text-slate-200') },
      formatIsoDate(credential.validUntil),
    ),
    el(
      'p',
      { className: 'table-subline' },
      status === 'revoked' ? 'Akses dicabut' : days >= 0 ? `Sisa ${days} hari` : 'Lewat masa berlaku',
    ),
  ];
}

/**
 * Tabel penghuni & admin beserta pemakaian kuota per pintu
 * (1 Penghuni, 2 Admin per node kunci).
 */
export function createResidentTable({ rows = [], quotaFor, onRevoke, canRevoke = true, now = Date.now() } = {}) {
  const root = el('div');

  const render = ({ rows: nextRows = [], canRevoke: nextCanRevoke = true, now: nextNow = Date.now() } = {}) => {
    if (nextRows.length === 0) {
      setChildren(
        root,
        el(
          'div',
          { className: 'empty-state' },
          createIcon({ name: 'person_search', size: 28 }),
          'Tidak ada pengguna yang cocok dengan filter.',
        ),
      );
      return;
    }

    const table = el(
      'div',
      { className: 'table-wrap' },
      el(
        'table',
        { className: 'data-table data-table--users' },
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
          nextRows.map(({ credential: c, status }) => {
            const quota = quotaFor(c.roomId, c.role);
            const statusStyle = STATUS[status] ?? STATUS.active;
            const revoked = status === 'revoked';

            return el(
              'tr',
              {
                className: cx(revoked && 'is-revoked', status === 'expiring' && 'is-warning'),
              },
              el(
                'td',
                {},
                el(
                  'div',
                  { className: 'user-cell' },
                  createAvatar(c.name, c.role),
                  el(
                    'div',
                    { className: 'min-w-0' },
                    el('p', { className: 'truncate text-sm font-semibold text-slate-100' }, c.name),
                    el('p', { className: 'text-label-mono-sm text-slate-400' }, c.phone),
                  ),
                ),
              ),
              el('td', {}, el('span', { className: 'room-tag room-tag--info' }, `KM-${c.roomId}`)),
              el(
                'td',
                {},
                createHashText({ value: c.uidHash, head: 8, tail: 4, label: 'hash UID', className: 'text-slate-200' }),
                el('p', { className: 'table-subline--crypto' }, 'SHA-256 • AES-128'),
              ),
              el(
                'td',
                {},
                createStatusChip({
                  tone: c.role === 'admin' ? 'warning' : 'success',
                  text: ROLES[c.role]?.label ?? c.role,
                }),
              ),
              el(
                'td',
                {},
                el(
                  'p',
                  { className: cx('text-label-mono-md', quota.used >= quota.limit ? 'text-slate-200' : 'text-primary-light') },
                  `${quota.used} / ${quota.limit}`,
                ),
                el('p', { className: 'table-subline' }, quota.used >= quota.limit ? 'Penuh' : 'Tersedia'),
              ),
              el('td', {}, createValidityCell(c, status, nextNow)),
              el(
                'td',
                {},
                createStatusChip({
                  tone: statusStyle.tone,
                  dot: !revoked,
                  text: statusStyle.label,
                }),
              ),
              el(
                'td',
                {},
                !revoked
                  ? createButton({
                      size: 'sm',
                      variant: 'dangerGhost',
                      icon: 'person_remove',
                      disabled: !nextCanRevoke,
                      title: nextCanRevoke ? undefined : 'Butuh koneksi internet',
                      text: 'Cabut Akses',
                      onClick: () => onRevoke?.(c),
                    })
                  : null,
              ),
            );
          }),
        ),
      ),
    );

    setChildren(root, table);
  };

  render({ rows, canRevoke, now });

  return {
    root,
    update: (patch) => render(patch),
  };
}
