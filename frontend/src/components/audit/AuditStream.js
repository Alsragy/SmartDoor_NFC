import { el, setChildren } from '../../lib/dom.js';
import { cx } from '../../utils/cx.js';
import { formatTime } from '../../utils/format.js';
import { createIcon } from '../ui/Icon.js';
import { createPanel, createPanelHeader } from '../ui/Panel.js';
import { createStatusChip } from '../ui/StatusChip.js';

const METHOD_ICON = { nfc: 'contactless', remote: 'settings_remote', sensor: 'sensors' };

function renderEntryItem(entry) {
  const offline = entry.syncMode === 'offline';
  return el(
    'li',
    {
      className: cx('inset-well inset-well--p3 feed-item', offline && 'inset-well--ring-warning'),
    },
    createIcon({
      name: METHOD_ICON[entry.method] ?? 'contactless',
      size: 18,
      className: offline ? 'text-tertiary-light' : 'text-primary-light',
    }),
    el(
      'div',
      { className: 'min-w-0 flex-1' },
      el(
        'p',
        { className: 'truncate text-sm font-semibold text-slate-100' },
        `Kamar ${entry.roomId} • ${entry.direction === 'in' ? 'Masuk' : 'Keluar'}`,
      ),
      el('p', { className: 'truncate text-xs text-slate-400' }, entry.name),
    ),
    el(
      'div',
      { className: 'feed-item__meta' },
      el(
        'span',
        { className: cx('text-label-mono-sm', offline ? 'text-tertiary-light' : 'text-slate-400') },
        formatTime(entry.eventAt),
      ),
      offline ? el('span', { className: 'feed-item__sub feed-item__sub--warning' }, 'susulan') : null,
    ),
  );
}

/** Aliran ringkas log audit terbaru. */
export function createAuditStream({ entries = [], limit = 6 } = {}) {
  const listEl = el('ul', { className: 'feed-list' });

  const render = (nextEntries = []) => {
    setChildren(listEl, nextEntries.slice(0, limit).map(renderEntryItem));
  };

  render(entries);

  const root = createPanel({
    children: [
      createPanelHeader({
        icon: 'stream',
        iconClassName: 'text-secondary-light',
        title: 'Audit Stream Terakhir',
        action: createStatusChip({ tone: 'info', dot: true, pulse: true, text: 'Live' }),
      }),
      listEl,
      el(
        'a',
        { href: '#/audit', className: 'feed-footer-link' },
        'Lihat ledger audit lengkap ',
        createIcon({ name: 'arrow_forward', size: 14 }),
      ),
    ],
  });

  return {
    root,
    update: (nextEntries = []) => render(nextEntries),
  };
}
