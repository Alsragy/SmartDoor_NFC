import { el, setChildren } from '../../lib/dom.js';
import { truncateMiddle } from '../../utils/format.js';
import { openConfirmDialog } from '../ui/ConfirmDialog.js';
import { createDetailList } from '../ui/DetailList.js';
import { createIcon } from '../ui/Icon.js';
import { createDoorCard } from './DoorCard.js';

/**
 * Grid kartu pintu + alur konfirmasi "Buka Pintu Jarak Jauh".
 * Dipakai di halaman Ringkasan dan Kontrol Pintu.
 */
export function createDoorGrid({ rooms = [], internetOnline = true, dataSource, notify } = {}) {
  const root = el('div');
  const gridEl = el('div', { className: 'door-grid' });
  const emptyEl = el(
    'div',
    { className: 'panel empty-state' },
    createIcon({ name: 'search_off', size: 28 }),
    'Tidak ada kamar yang cocok dengan filter.',
  );

  const cardMap = new Map();

  const requestUnlock = (room) => {
    openConfirmDialog({
      title: `Buka Pintu Kamar ${room.roomId}?`,
      description:
        'Perintah akan dikirim via MQTT TLS ke node ESP32 dan solenoid terbuka selama 5 detik sebelum terkunci otomatis. Aksi ini tercatat permanen di ledger audit.',
      confirmLabel: 'Ya, Buka Pintu',
      tone: 'primary',
      icon: 'lock_open',
      details: createDetailList([
        ['Kamar', `${room.roomId} (Lantai ${room.floor})`],
        ['Penghuni', room.resident?.name ?? 'Kosong'],
        ['Sinyal node', `${room.node.rssi} dBm`],
        ['Baterai UPS', `${room.node.battery}%`],
      ]),
      onConfirm: async () => {
        const { txHash } = await dataSource.unlockDoor(room.roomId);
        notify({
          tone: 'success',
          title: `Pintu Kamar ${room.roomId} dibuka`,
          message: `Perintah remote tercatat di ledger: ${truncateMiddle(txHash, 10, 6)}`,
        });
      },
    });
  };

  const update = ({ rooms: nextRooms = [], internetOnline: nextOnline = true } = {}) => {
    if (nextRooms.length === 0) {
      cardMap.clear();
      gridEl.replaceChildren();
      setChildren(root, emptyEl);
      return;
    }

    const nextIds = new Set(nextRooms.map((r) => r.roomId));
    for (const id of cardMap.keys()) {
      if (!nextIds.has(id)) cardMap.delete(id);
    }

    const orderedNodes = nextRooms.map((room) => {
      let card = cardMap.get(room.roomId);
      if (!card) {
        card = createDoorCard({ room, internetOnline: nextOnline, onRequestUnlock: requestUnlock });
        cardMap.set(room.roomId, card);
      } else {
        card.update({ room, internetOnline: nextOnline });
      }
      return card.root;
    });

    setChildren(gridEl, orderedNodes);
    if (root.firstElementChild !== gridEl) {
      setChildren(root, gridEl);
    }
  };

  update({ rooms, internetOnline });

  return { root, update };
}
