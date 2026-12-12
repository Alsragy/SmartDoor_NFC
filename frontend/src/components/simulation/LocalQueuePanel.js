import { formatTime } from '../../utils/format.js';
import { el, setChildren } from '../../lib/dom.js';
import { createIcon } from '../ui/Icon.js';
import { createPanel, createPanelHeader } from '../ui/Panel.js';
import { createStatusChip } from '../ui/StatusChip.js';

const REASON_LABEL = { internet: 'Internet OFF', node: 'Node luring' };

/** Antrean store-and-forward ESP32 yang belum tercatat di ledger. */
export function createLocalQueuePanel({ limit = 6, state } = {}) {
  const chipSlot = el('div', { className: 'shrink-0' });
  const bodySlot = el('div');
  const moreEl = el('p', { className: 'queue-more', hidden: true });

  const root = createPanel({
    children: [
      createPanelHeader({
        icon: 'inventory_2',
        iconClassName: 'text-tertiary-light',
        title: 'Antrean Lokal ESP32',
        subtitle: 'Event luring menunggu sinkronisasi ke Polygon L2',
        action: chipSlot,
      }),
      bodySlot,
      moreEl,
    ],
  });

  const update = (nextState) => {
    if (!nextState) return;
    const { localQueue, ledger } = nextState;
    const items = [...localQueue].reverse().slice(0, limit);

    setChildren(
      chipSlot,
      createStatusChip({
        tone: localQueue.length ? 'warning' : 'success',
        text: `${localQueue.length} event`,
      }),
    );

    if (items.length === 0) {
      const emptyMsg = ledger.lastFlush
        ? `Kosong. Sinkronisasi terakhir: ${ledger.lastFlush.count} event pukul ${formatTime(ledger.lastFlush.at)}.`
        : 'Kosong. Semua event sudah tercatat di ledger.';
      setChildren(
        bodySlot,
        el(
          'p',
          { className: 'inset-well feed-item feed-item--between text-xs text-slate-400' },
          el(
            'span',
            { style: 'display:flex;align-items:center;gap:0.5rem;' },
            createIcon({ name: 'task_alt', size: 16, className: 'text-primary-light' }),
            emptyMsg,
          ),
        ),
      );
    } else {
      setChildren(
        bodySlot,
        el(
          'ul',
          { className: 'feed-list' },
          items.map((event) =>
            el(
              'li',
              { className: 'inset-well feed-item feed-item--between' },
              el(
                'div',
                { className: 'min-w-0' },
                el(
                  'p',
                  { className: 'truncate text-sm font-semibold text-slate-100' },
                  `Kamar ${event.roomId} • ${event.direction === 'in' ? 'Masuk' : 'Keluar'}`,
                ),
                el('p', { className: 'truncate text-xs text-slate-400' }, event.name),
              ),
              el(
                'div',
                { className: 'feed-item__meta' },
                el('span', { className: 'text-label-mono-sm text-tertiary-light' }, formatTime(event.eventAt)),
                el('span', { className: 'feed-item__sub' }, REASON_LABEL[event.reason] ?? ''),
              ),
            ),
          ),
        ),
      );
    }

    if (localQueue.length > limit) {
      moreEl.hidden = false;
      moreEl.textContent = `+${localQueue.length - limit} event lainnya`;
    } else {
      moreEl.hidden = true;
      moreEl.textContent = '';
    }
  };

  if (state) update(state);
  return { root, update };
}
