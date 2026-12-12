import { createAuditTable } from '../components/audit/AuditTable.js';
import { createPageHeader } from '../components/layout/PageHeader.js';
import { el, setChildren } from '../components/ui/dom.js';
import { createIcon } from '../components/ui/Icon.js';
import { createPagination } from '../components/ui/Pagination.js';
import { createSearchInput } from '../components/ui/SearchInput.js';
import { createSegmentedControl } from '../components/ui/SegmentedControl.js';
import { createStatCard } from '../components/ui/StatCard.js';
import { createStatusChip } from '../components/ui/StatusChip.js';
import { formatNumber, isSameDay, truncateMiddle } from '../utils/format.js';
import { sanitizeEnum } from '../utils/sanitize.js';

const PAGE_SIZE = 10;

const DIRECTION_OPTIONS = [
  { value: 'all', label: 'Semua Arah' },
  { value: 'in', label: 'Masuk' },
  { value: 'out', label: 'Keluar' },
];

const SYNC_OPTIONS = [
  { value: 'all', label: 'Semua Status' },
  { value: 'realtime', label: 'Real-time', dotTone: 'success' },
  { value: 'offline', label: 'Susulan Luring', dotTone: 'warning' },
];

export function mountAuditLogPage(container) {
  let direction = 'all';
  let sync = 'all';
  let roomId = 'all';
  let query = '';
  let page = 1;
  let now = Date.now();
  let lastState = null;
  let lastRoomKey = '';

  const header = createPageHeader({
    eyebrow: 'Ledger synchronization engine • L2 Mainnet RPC',
    eyebrowTone: 'success',
    title: 'Pusat Sinkronisasi & Riwayat Akses Blockchain',
    description:
      'Catatan immutable SHA-256 yang divalidasi ke Polygon Layer-2. Log dari node yang luring disimpan lokal lalu dikirim susulan saat koneksi pulih.',
  });

  const statsContainer = el('div', { className: 'stats-grid' });

  const calloutBadgeSlot = el('span');
  const calloutBanner = el(
    'div',
    { className: 'callout-banner' },
    el('span', { className: 'callout-banner__icon' }, createIcon('memory', { size: 24 })),
    el(
      'div',
      { className: 'callout-banner__body' },
      el('p', { className: 'callout-banner__title' }, 'Protokol Fail-Safe Flash ESP32', calloutBadgeSlot),
      el(
        'p',
        { className: 'callout-banner__text' },
        'Smart lock tetap mencatat akses ke SPIFFS internal saat Wi-Fi terputus. Baris dengan badge ',
        el('span', { className: 'text-warning' }, 'Susulan Luring'),
        ' menunjukkan waktu kejadian asli dan waktu sinkronisasi ke Polygon L2.',
      ),
    ),
  );

  const searchInput = createSearchInput({
    value: query,
    label: 'Cari log',
    placeholder: 'Cari nama, kamar, atau hash...',
    className: 'filter-bar__search',
    onChange: (val) => {
      query = val;
      page = 1;
      if (lastState) renderDynamic(lastState);
    },
  });

  const directionControl = createSegmentedControl({
    label: 'Filter arah',
    options: DIRECTION_OPTIONS,
    value: direction,
    onChange: (val) => {
      direction = val;
      page = 1;
      if (lastState) renderDynamic(lastState);
    },
  });

  const syncControl = createSegmentedControl({
    label: 'Filter status sinkronisasi',
    options: SYNC_OPTIONS,
    value: sync,
    onChange: (val) => {
      sync = val;
      page = 1;
      if (lastState) renderDynamic(lastState);
    },
  });

  const roomSelect = el('select', {
    className: 'field filter-bar__select',
    onChange: (event) => {
      const allowed = ['all', ...(lastState?.roomIds ?? [])];
      roomId = sanitizeEnum(event.target.value, allowed, 'all');
      page = 1;
      if (lastState) renderDynamic(lastState);
    },
  });

  const roomLabel = el('label', null, el('span', { className: 'sr-only' }, 'Filter kamar'), roomSelect);

  const toolbar = el(
    'div',
    { className: 'filter-bar filter-bar--bordered filter-bar--wrap' },
    searchInput.element,
    directionControl.element,
    syncControl.element,
    roomLabel,
  );

  const auditTable = createAuditTable();

  const summaryTextEl = el('p', { className: 'pagination__summary' });
  const paginationSlot = el('div');
  const tableFooter = el('footer', { className: 'table-footer' }, summaryTextEl, paginationSlot);

  const tableSection = el(
    'section',
    { className: 'panel panel--flush', 'aria-label': 'Riwayat akses' },
    toolbar,
    auditTable.element,
    tableFooter,
  );

  container.append(header.element, statsContainer, calloutBanner, tableSection);

  function renderDynamic(state) {
    header.setEyebrowTone(state.internetOnline ? 'success' : 'warning');

    const roomKey = state.roomIds.join(',');
    if (roomKey !== lastRoomKey) {
      lastRoomKey = roomKey;
      setChildren(
        roomSelect,
        el('option', { value: 'all' }, 'Semua Kamar'),
        state.roomIds.map((id) => el('option', { value: id }, `Kamar ${id}`)),
      );
      roomSelect.value = sanitizeEnum(roomId, ['all', ...state.roomIds], 'all');
    }

    const today = state.auditLog.filter((e) => isSameDay(e.eventAt, now));
    const offlineToday = today.filter((e) => e.syncMode === 'offline').length;
    const latest = state.auditLog[0];

    setChildren(
      statsContainer,
      createStatCard({
        label: 'Blok Terkini Polygon',
        value: `#${formatNumber(state.ledger.blockNumber)}`,
        icon: 'layers',
        children: createStatusChip({
          tone: state.internetOnline ? 'success' : 'warning',
          dot: true,
          label: state.internetOnline ? 'Terkonfirmasi final' : 'RPC terputus',
        }),
      }),
      createStatCard({
        label: 'Registry Kontrak',
        value: truncateMiddle(state.ledger.contractAddress, 6, 4),
        tone: 'info',
        icon: 'receipt_long',
        children: el('p', { className: 'stat-card__meta' }, 'Solidity 0.8.24 • Mainnet V2'),
      }),
      createStatCard({
        label: 'Akses Hari Ini',
        value: String(today.length),
        unit: 'transaksi',
        icon: 'schedule',
        children: el(
          'p',
          { className: 'stat-card__meta' },
          el('span', { className: 'text-primary' }, `${today.length - offlineToday} real-time`),
          ' • ',
          el('span', { className: 'text-warning' }, `${offlineToday} luring`),
        ),
      }),
      createStatCard({
        label: 'Antrean Lokal ESP32',
        value: String(state.localQueue.length),
        unit: 'event',
        tone: state.localQueue.length ? 'warning' : 'success',
        icon: 'inventory_2',
        children: el(
          'p',
          { className: 'stat-card__meta' },
          state.localQueue.length ? 'Menunggu internet / node pulih' : 'Semua event tersinkron',
        ),
      }),
    );

    setChildren(calloutBadgeSlot, createStatusChip({ tone: 'warning', label: `${offlineToday} log susulan hari ini` }));

    const q = query.trim().toLowerCase();
    const filtered = state.auditLog.filter(
      (e) =>
        (direction === 'all' || e.direction === direction) &&
        (sync === 'all' || e.syncMode === sync) &&
        (roomId === 'all' || e.roomId === roomId) &&
        (!q || e.name.toLowerCase().includes(q) || e.txHash.toLowerCase().includes(q) || e.roomId.includes(q)),
    );

    const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (page > pageCount) page = pageCount;
    const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

    auditTable.update(pageItems, now);

    setChildren(
      summaryTextEl,
      createIcon('verified_user', { size: 16, className: 'text-primary' }),
      `${filtered.length} entri • Blok terakhir #${latest ? formatNumber(latest.blockNumber) : '-'}`,
    );

    setChildren(
      paginationSlot,
      createPagination({
        page,
        pageCount,
        onChange: (nextPage) => {
          page = nextPage;
          if (lastState) renderDynamic(lastState);
        },
      }),
    );
  }

  const nowTimer = setInterval(() => {
    now = Date.now();
    if (lastState) renderDynamic(lastState);
  }, 30_000);

  function update(state) {
    lastState = state;
    renderDynamic(state);
  }

  function destroy() {
    clearInterval(nowTimer);
    searchInput.destroy();
  }

  return { update, destroy };
}
