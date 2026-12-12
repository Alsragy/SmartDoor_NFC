import { AUTO_RELOCK_MS } from '../../config/constants.js';
import { cx } from '../../utils/cx.js';
import { formatShortTime } from '../../utils/format.js';
import { createButton } from '../ui/Button.js';
import { el } from '../ui/dom.js';
import { createIcon } from '../ui/Icon.js';
import { createStatusChip } from '../ui/StatusChip.js';
import { createBatteryIndicator } from './BatteryIndicator.js';

const METHOD_LABEL = { nfc: 'Kartu NFC', remote: 'Remote Dashboard', sensor: 'Sensor Dalam' };

function cardModifier(room) {
  if (!room.online) return 'door-card--offline';
  if (room.node.lockState === 'unlocked') return 'door-card--unlocked';
  if (room.lowBattery) return 'door-card--low-battery';
  return 'door-card--locked';
}

export function formatCountdownSubtitle(room, internetOnline, remainingSeconds) {
  if (!room.online) {
    return !internetOnline ? 'Internet gateway OFF' : 'Node ESP32 tidak merespons';
  }
  if (room.node.lockState === 'unlocked') {
    const secs = remainingSeconds ?? Math.ceil(AUTO_RELOCK_MS / 1000);
    return `Auto-relock dalam ${secs} detik`;
  }
  return 'Reed switch: rapat';
}

/**
 * Kartu node kunci satu kamar: status hunian, konektivitas, baterai UPS,
 * keadaan solenoid (termasuk hitung mundur 5 detik auto-relock), dan tombol buka pintu jarak jauh.
 */
export function createDoorCard({ room, internetOnline, remainingSeconds, onRequestUnlock }) {
  const { node } = room;
  const unlocked = node.lockState === 'unlocked';
  const offlineReason = !internetOnline ? 'Internet gateway OFF' : 'Node ESP32 tidak merespons';

  const solenoidSubEl = el(
    'p',
    { className: 'door-card__solenoid-sub', dataset: { role: 'solenoid-sub', roomId: room.roomId } },
    formatCountdownSubtitle(room, internetOnline, remainingSeconds),
  );

  const actionBtn = createButton({
    variant: 'primary',
    icon: 'lock_open',
    full: true,
    className: 'door-card__action',
    disabled: !room.online || unlocked,
    title: !room.online ? `Tidak tersedia: ${offlineReason}` : undefined,
    onClick: () => onRequestUnlock(room),
    children: unlocked
      ? `Pintu Terbuka (${remainingSeconds ?? Math.ceil(AUTO_RELOCK_MS / 1000)} dtk)`
      : 'Buka Pintu Jarak Jauh',
  });
  actionBtn.dataset.role = 'unlock-btn';
  actionBtn.dataset.roomId = room.roomId;

  return el(
    'article',
    {
      'aria-label': `Kamar ${room.roomId}`,
      className: cx('door-card', cardModifier(room)),
      dataset: { roomId: room.roomId },
    },
    el(
      'header',
      { className: 'door-card__header' },
      el(
        'div',
        { className: 'door-card__title-group' },
        el('h3', { className: 'door-card__room' }, room.roomId),
        el('span', { className: 'floor-tag' }, `Lt. ${room.floor}`),
      ),
      room.online
        ? createStatusChip({ tone: 'success', dot: true, pulse: true, label: `Online • ${node.rssi} dBm` })
        : createStatusChip({ tone: 'critical', dot: true, label: 'Offline' }),
    ),
    el(
      'div',
      { className: 'door-card__resident-row' },
      el(
        'div',
        { className: 'door-card__resident-info' },
        el(
          'p',
          { className: cx('door-card__resident-name', !room.occupied && 'door-card__resident-name--empty') },
          room.resident?.name ?? 'Kamar kosong',
        ),
        el(
          'div',
          { className: 'door-card__tags' },
          createStatusChip({ tone: room.occupied ? 'info' : 'neutral', label: room.occupied ? 'Terisi' : 'Kosong' }),
          room.admins.length > 0 && createStatusChip({ tone: 'neutral', label: `${room.admins.length} admin` }),
        ),
      ),
      createBatteryIndicator({ percent: node.battery, voltage: node.voltage }),
    ),
    el(
      'div',
      { className: 'door-card__solenoid' },
      createIcon(unlocked ? 'lock_open' : 'lock', {
        size: 22,
        className: unlocked ? 'text-secondary' : 'text-primary',
      }),
      el(
        'div',
        { className: 'door-card__solenoid-info' },
        el(
          'p',
          { className: cx('door-card__solenoid-title', unlocked && 'door-card__solenoid-title--unlocked') },
          unlocked ? 'Solenoid Terbuka' : 'Solenoid Terkunci',
        ),
        solenoidSubEl,
      ),
      room.queued > 0 && createStatusChip({ tone: 'warning', icon: 'inventory_2', label: String(room.queued) }),
    ),
    room.lowBattery &&
      el(
        'p',
        { className: 'door-card__warning' },
        createIcon('warning', { size: 16 }),
        `Baterai UPS ${node.battery}% (${node.voltage} V). Segera ganti agar auto-lock tidak gagal.`,
      ),
    el(
      'p',
      { className: 'door-card__last-access' },
      'Akses terakhir: ',
      node.lastAccess
        ? el(
            'span',
            { className: 'door-card__last-access-value' },
            `${formatShortTime(node.lastAccess.at)} WIB • ${METHOD_LABEL[node.lastAccess.method] ?? node.lastAccess.method}`,
          )
        : '-',
    ),
    actionBtn,
  );
}
