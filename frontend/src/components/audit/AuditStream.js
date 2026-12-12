import { cx } from '../../utils/cx.js';
import { formatTime } from '../../utils/format.js';
import { el, setChildren } from '../ui/dom.js';
import { createIcon } from '../ui/Icon.js';
import { createPanel, createPanelHeader } from '../ui/Panel.js';
import { createStatusChip } from '../ui/StatusChip.js';

const METHOD_ICON = { nfc: 'contactless', remote: 'settings_remote', sensor: 'sensors' };

/** Aliran ringkas log audit terbaru. */
export function createAuditStream({ limit = 6 } = {}) {
  const container = createPanel();

  function update(entries) {
    setChildren(
      container,
      createPanelHeader({
        icon: 'stream',
        iconTone: 'secondary',
        title: 'Audit Stream Terakhir',
        action: createStatusChip({ tone: 'info', dot: true, pulse: true, label: 'Live' }),
      }),
      el(
        'ul',
        { className: 'audit-stream__list' },
        entries.slice(0, limit).map((entry) => {
          const offline = entry.syncMode === 'offline';
          return el(
            'li',
            { className: cx('audit-stream__item', offline && 'audit-stream__item--offline') },
            createIcon(METHOD_ICON[entry.method] ?? 'contactless', {
              size: 18,
              className: offline ? 'text-warning' : 'text-primary',
            }),
            el(
              'div',
              { className: 'audit-stream__body' },
              el(
                'p',
                { className: 'audit-stream__title' },
                `Kamar ${entry.roomId} • ${entry.direction === 'in' ? 'Masuk' : 'Keluar'}`,
              ),
              el('p', { className: 'audit-stream__sub' }, entry.name),
            ),
            el(
              'div',
              { className: 'audit-stream__meta' },
              el('span', { className: cx('audit-stream__time', offline && 'audit-stream__time--offline') }, formatTime(entry.eventAt)),
              offline && el('span', { className: 'audit-stream__tag' }, 'susulan'),
            ),
          );
        }),
      ),
      el(
        'a',
        { href: '#/audit', className: 'audit-stream__more' },
        'Lihat ledger audit lengkap ',
        createIcon('arrow_forward', { size: 14 }),
      ),
    );
  }

  return { element: container, update };
}
