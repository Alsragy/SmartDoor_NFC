import { formatTime } from '../../utils/format.js';
import { createButton } from '../ui/Button.js';
import { el, setChildren } from '../ui/dom.js';
import { createIcon } from '../ui/Icon.js';
import { createPanel, createPanelHeader } from '../ui/Panel.js';
import { createStatusChip } from '../ui/StatusChip.js';

const REASON_LABEL = { internet: 'Internet OFF', node: 'Node luring' };

/** Antrean store-and-forward ESP32 yang belum tercatat di ledger + tombol sinkronisasi batch. */
export function createLocalQueuePanel({ dataSource, controls, notify, limit = 6 } = {}) {
  const container = createPanel();
  let syncing = false;
  let lastState = null;

  async function handleBatchSync() {
    if (!lastState || syncing) return;
    if (!lastState.internetOnline) {
      if (controls?.available) {
        controls.setInternet(true);
      }
      return;
    }

    const offlineRoomIds = [...new Set(lastState.localQueue.filter((e) => !lastState.nodes[e.roomId]?.hardwareOnline).map((e) => e.roomId))];
    if (offlineRoomIds.length === 0) return;

    syncing = true;
    render(lastState);
    let totalFlushed = 0;
    try {
      for (const roomId of offlineRoomIds) {
        const res = await dataSource.pingNode(roomId);
        totalFlushed += res?.flushed ?? 0;
      }
      notify?.({
        tone: 'success',
        title: totalFlushed > 0 ? `${totalFlushed} log susulan tersinkron` : 'Node berhasil dipulihkan',
        message: 'Antrean luring node telah dikirim ke ledger dengan badge "Susulan Luring".',
      });
    } catch (error) {
      notify?.({ tone: 'critical', title: 'Sinkronisasi gagal', message: error.message });
    } finally {
      syncing = false;
      if (lastState) render(lastState);
    }
  }

  function render(state) {
    lastState = state;
    const { localQueue, ledger, internetOnline } = state;
    const items = [...localQueue].reverse().slice(0, limit);

    const header = createPanelHeader({
      icon: 'inventory_2',
      iconTone: 'warning',
      title: 'Antrean Lokal ESP32',
      subtitle: 'Event luring menunggu sinkronisasi ke Polygon L2',
      action: createStatusChip({
        tone: localQueue.length ? 'warning' : 'success',
        label: `${localQueue.length} event`,
      }),
    });

    const content =
      items.length === 0
        ? el(
            'p',
            { className: 'local-queue-panel__empty' },
            createIcon('task_alt', { size: 16, className: 'text-primary' }),
            ledger.lastFlush
              ? `Kosong. Sinkronisasi terakhir: ${ledger.lastFlush.count} event pukul ${formatTime(ledger.lastFlush.at)}.`
              : 'Kosong. Semua event sudah tercatat di ledger.',
          )
        : el(
            'ul',
            { className: 'local-queue-panel__list' },
            items.map((event) =>
              el(
                'li',
                { className: 'local-queue-panel__item' },
                el(
                  'div',
                  { className: 'local-queue-panel__body' },
                  el(
                    'p',
                    { className: 'local-queue-panel__title' },
                    `Kamar ${event.roomId} • ${event.direction === 'in' ? 'Masuk' : 'Keluar'}`,
                  ),
                  el('p', { className: 'local-queue-panel__sub' }, event.name),
                ),
                el(
                  'div',
                  { className: 'local-queue-panel__meta' },
                  el('span', { className: 'local-queue-panel__time' }, formatTime(event.eventAt)),
                  el('span', { className: 'local-queue-panel__reason' }, REASON_LABEL[event.reason] ?? 'Luring'),
                ),
              ),
            ),
          );

    const overflow =
      localQueue.length > limit
        ? el('p', { className: 'local-queue-panel__overflow' }, `+${localQueue.length - limit} event lainnya`)
        : null;

    const canSync =
      localQueue.length > 0 &&
      ((!internetOnline && controls?.available) ||
        (internetOnline && localQueue.some((e) => !state.nodes[e.roomId]?.hardwareOnline)));

    const actions = canSync
      ? el(
          'div',
          { className: 'local-queue-panel__actions' },
          createButton({
            size: 'sm',
            variant: 'warning',
            icon: 'cloud_sync',
            loading: syncing,
            onClick: handleBatchSync,
            children: !internetOnline ? 'Sinkronkan Batch (Internet ON)' : 'Pulihkan & Sinkronkan Batch',
          }),
        )
      : null;

    setChildren(container, header, content, overflow, actions);
  }

  return { element: container, update: render };
}
