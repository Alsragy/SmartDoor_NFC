import { AUTO_RELOCK_MS } from '../../config/constants.js';
import { truncateMiddle } from '../../utils/format.js';
import { openConfirmDialog } from '../ui/ConfirmDialog.js';
import { createDetailList } from '../ui/DetailList.js';
import { el, setChildren } from '../ui/dom.js';
import { createIcon } from '../ui/Icon.js';
import { createDoorCard } from './DoorCard.js';

/**
 * Grid kartu pintu + alur konfirmasi "Buka Pintu Jarak Jauh" +
 * hitung mundur live 5 detik auto-relock per pintu (update in-place tanpa flicker).
 */
export function createDoorGrid({ dataSource, notify, modalRoot }) {
  const container = el('div');
  const unlockDeadlines = new Map();
  let countdownTimer = null;
  let lastRooms = [];
  let lastInternetOnline = true;

  function remainingFor(roomId) {
    const deadline = unlockDeadlines.get(roomId);
    if (!deadline) return Math.ceil(AUTO_RELOCK_MS / 1000);
    return Math.max(1, Math.ceil((deadline - Date.now()) / 1000));
  }

  function syncCountdownTimer() {
    if (unlockDeadlines.size > 0 && !countdownTimer) {
      countdownTimer = setInterval(() => {
        for (const roomId of unlockDeadlines.keys()) {
          const secs = remainingFor(roomId);
          const subEl = container.querySelector(`[data-role="solenoid-sub"][data-room-id="${CSS.escape(roomId)}"]`);
          if (subEl) subEl.textContent = `Auto-relock dalam ${secs} detik`;
          const btnEl = container.querySelector(`[data-role="unlock-btn"][data-room-id="${CSS.escape(roomId)}"]`);
          if (btnEl) {
            const textNode = [...btnEl.childNodes].find((n) => n.nodeType === Node.TEXT_NODE);
            if (textNode) textNode.textContent = `Pintu Terbuka (${secs} dtk)`;
          }
        }
      }, 250);
    } else if (unlockDeadlines.size === 0 && countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
  }

  function requestUnlock(room) {
    openConfirmDialog({
      modalRoot,
      title: `Buka Pintu Kamar ${room.roomId}?`,
      description:
        'Perintah akan dikirim via MQTT TLS ke node ESP32 dan solenoid terbuka selama 5 detik sebelum terkunci otomatis. Aksi ini tercatat permanen di ledger audit.',
      confirmLabel: 'Ya, Buka Pintu',
      details: createDetailList([
        ['Kamar', `${room.roomId} (Lantai ${room.floor})`],
        ['Penghuni', room.resident?.name ?? 'Kosong'],
        ['Sinyal node', `${room.node.rssi} dBm`],
        ['Baterai UPS', `${room.node.battery}%`],
      ]),
      onConfirm: async () => {
        const { txHash } = await dataSource.unlockDoor(room.roomId);
        unlockDeadlines.set(room.roomId, Date.now() + AUTO_RELOCK_MS);
        syncCountdownTimer();
        notify({
          tone: 'success',
          title: `Pintu Kamar ${room.roomId} dibuka`,
          message: `Perintah remote tercatat di ledger: ${truncateMiddle(txHash, 10, 6)}`,
        });
      },
    });
  }

  function update(rooms, internetOnline) {
    lastRooms = rooms;
    lastInternetOnline = internetOnline;

    for (const room of rooms) {
      if (room.node.lockState === 'unlocked') {
        if (!unlockDeadlines.has(room.roomId)) {
          unlockDeadlines.set(room.roomId, Date.now() + AUTO_RELOCK_MS);
        }
      } else {
        unlockDeadlines.delete(room.roomId);
      }
    }
    syncCountdownTimer();

    if (rooms.length === 0) {
      setChildren(
        container,
        el(
          'div',
          { className: 'empty-state empty-state--panel' },
          createIcon('search_off', { size: 28 }),
          'Tidak ada kamar yang cocok dengan filter.',
        ),
      );
      return;
    }

    setChildren(
      container,
      el(
        'div',
        { className: 'door-grid' },
        rooms.map((room) =>
          createDoorCard({
            room,
            internetOnline: lastInternetOnline,
            remainingSeconds: room.node.lockState === 'unlocked' ? remainingFor(room.roomId) : undefined,
            onRequestUnlock: requestUnlock,
          }),
        ),
      ),
    );
  }

  function destroy() {
    if (countdownTimer) {
      clearInterval(countdownTimer);
      countdownTimer = null;
    }
    unlockDeadlines.clear();
  }

  return { element: container, update, destroy };
}
