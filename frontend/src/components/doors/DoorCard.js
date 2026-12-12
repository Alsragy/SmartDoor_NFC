import { el, setChildren } from '../../lib/dom.js';
import { cx } from '../../utils/cx.js';
import { formatShortTime } from '../../utils/format.js';
import { createButton, updateButton } from '../ui/Button.js';
import { createIcon } from '../ui/Icon.js';
import { createStatusChip } from '../ui/StatusChip.js';
import { createBatteryIndicator } from './BatteryIndicator.js';

const METHOD_LABEL = { nfc: 'Kartu NFC', remote: 'Remote Dashboard', sensor: 'Sensor Dalam' };

function cardFrameClass(room) {
  if (!room.online) return 'door-card door-card--critical';
  if (room.lowBattery) return 'door-card door-card--warning';
  return 'door-card';
}

/**
 * Kartu node kunci satu kamar: status hunian, konektivitas, baterai UPS,
 * keadaan solenoid, dan tombol buka pintu jarak jauh.
 */
export function createDoorCard({ room, internetOnline, onRequestUnlock }) {
  let currentRoom = room;

  const statusSlot = el('div');
  const residentEl = el('p');
  const chipsSlot = el('div', { className: 'door-card__chips' });
  const batterySlot = el('div');
  const solenoidIconSlot = el('div', { className: 'shrink-0' });
  const solenoidTitleEl = el('p');
  const solenoidSubEl = el('p', { className: 'truncate text-xs text-slate-400' });
  const queuedSlot = el('div', { className: 'shrink-0' });
  const warningEl = el('p', { className: 'door-card__warning', hidden: true });
  const lastAccessEl = el('p', { className: 'door-card__last-access' });
  const unlockBtn = createButton({
    variant: 'primary',
    icon: 'lock_open',
    full: true,
    className: 'mt-auto',
    text: 'Buka Pintu Jarak Jauh',
    onClick: () => onRequestUnlock?.(currentRoom),
  });

  const root = el(
    'article',
    {
      'aria-label': `Kamar ${room.roomId}`,
      className: cardFrameClass(room),
    },
    el(
      'header',
      { className: 'door-card__header' },
      el(
        'div',
        { className: 'door-card__room-wrap' },
        el('h3', { className: 'door-card__room' }, room.roomId),
        el('span', { className: 'door-card__floor' }, `Lt. ${room.floor}`),
      ),
      statusSlot,
    ),
    el(
      'div',
      { className: 'door-card__occupant-row' },
      el('div', { className: 'min-w-0' }, residentEl, chipsSlot),
      batterySlot,
    ),
    el(
      'div',
      { className: 'inset-well door-card__solenoid' },
      solenoidIconSlot,
      el('div', { className: 'min-w-0 flex-1' }, solenoidTitleEl, solenoidSubEl),
      queuedSlot,
    ),
    warningEl,
    lastAccessEl,
    unlockBtn,
  );

  const update = ({ room: nextRoom, internetOnline: nextOnline }) => {
    currentRoom = nextRoom;
    const { node } = nextRoom;
    const unlocked = node.lockState === 'unlocked';
    const offlineReason = !nextOnline ? 'Internet gateway OFF' : 'Node ESP32 tidak merespons';

    root.className = cardFrameClass(nextRoom);
    root.setAttribute('aria-label', `Kamar ${nextRoom.roomId}`);

    setChildren(
      statusSlot,
      nextRoom.online
        ? createStatusChip({ tone: 'success', dot: true, pulse: true, text: `Online • ${node.rssi} dBm` })
        : createStatusChip({ tone: 'critical', dot: true, text: 'Offline' }),
    );

    residentEl.className = cx('door-card__resident', !nextRoom.occupied && 'door-card__resident--empty');
    residentEl.textContent = nextRoom.resident?.name ?? 'Kamar kosong';

    setChildren(
      chipsSlot,
      createStatusChip({ tone: nextRoom.occupied ? 'info' : 'neutral', text: nextRoom.occupied ? 'Terisi' : 'Kosong' }),
      nextRoom.admins.length > 0 ? createStatusChip({ tone: 'neutral', text: `${nextRoom.admins.length} admin` }) : null,
    );

    setChildren(batterySlot, createBatteryIndicator({ percent: node.battery, voltage: node.voltage }));

    setChildren(
      solenoidIconSlot,
      createIcon({
        name: unlocked ? 'lock_open' : 'lock',
        size: 22,
        className: unlocked ? 'text-secondary-light' : 'text-primary-light',
      }),
    );

    solenoidTitleEl.className = cx('text-sm font-semibold', unlocked ? 'text-secondary-light' : 'text-slate-100');
    solenoidTitleEl.textContent = unlocked ? 'Solenoid Terbuka' : 'Solenoid Terkunci';
    solenoidSubEl.textContent = nextRoom.online ? (unlocked ? 'Auto-relock 5 detik' : 'Reed switch: rapat') : offlineReason;

    if (nextRoom.queued > 0) {
      setChildren(queuedSlot, createStatusChip({ tone: 'warning', icon: 'inventory_2', text: String(nextRoom.queued) }));
      queuedSlot.hidden = false;
    } else {
      queuedSlot.replaceChildren();
      queuedSlot.hidden = true;
    }

    if (nextRoom.lowBattery) {
      warningEl.hidden = false;
      setChildren(
        warningEl,
        createIcon({ name: 'warning', size: 16 }),
        `Baterai UPS ${node.battery}% (${node.voltage} V). Segera ganti agar auto-lock tidak gagal.`,
      );
    } else {
      warningEl.hidden = true;
      warningEl.replaceChildren();
    }

    if (node.lastAccess) {
      setChildren(
        lastAccessEl,
        'Akses terakhir: ',
        el(
          'span',
          { className: 'text-slate-300' },
          `${formatShortTime(node.lastAccess.at)} WIB • ${METHOD_LABEL[node.lastAccess.method] ?? node.lastAccess.method}`,
        ),
      );
    } else {
      setChildren(lastAccessEl, 'Akses terakhir: -');
    }

    updateButton(unlockBtn, {
      disabled: !nextRoom.online || unlocked,
      title: !nextRoom.online ? `Tidak tersedia: ${offlineReason}` : '',
      text: unlocked ? 'Pintu Terbuka' : 'Buka Pintu Jarak Jauh',
    });
  };

  update({ room, internetOnline });

  return { root, update };
}
