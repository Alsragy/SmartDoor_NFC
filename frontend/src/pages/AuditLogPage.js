import { createAuditTable } from '../components/audit/AuditTable.js';
import { createPageHeader } from '../components/layout/PageHeader.js';
import { createIcon } from '../components/ui/Icon.js';
import { createPagination } from '../components/ui/Pagination.js';
import { createPanel } from '../components/ui/Panel.js';
import { createSearchInput } from '../components/ui/SearchInput.js';
import { createSegmentedControl } from '../components/ui/SegmentedControl.js';
import { createStatCard } from '../components/ui/StatCard.js';
import { createStatusChip } from '../components/ui/StatusChip.js';
import { clear, el, setChildren } from '../lib/dom.js';
import { formatNumber, isSameDay, truncateMiddle } from '../utils/format.js';
import { sanitizeEnum } from '../utils/sanitize.js';

const PAGE_SIZE = 10;

const DIRECTION_OPTIONS = [
  { value: 'all', label: 'Semua Arah' },
  { value: 'in', label: 'Masuk' },
  { value: 'out', label: 'Keluar' },
];

function createSyncOptions() {
  return [
    { value: 'all', label: 'Semua Status' },
    {
      value: 'realtime',
      label: [
        el('span', { className: 'status-dot status-dot--sm status-dot--success' }),
        ' Real-time',
      ],
    },
    {
      value: 'offline',
      label: [
        el('span', { className: 'status-dot status-dot--sm status-dot--warning' }),
        ' Susulan Luring',
      ],
    },
  ];
}

export function mount(container, { state }) {
  let currentState = state;
  let direction = 'all';
  let sync = 'all';
  let roomId = 'all';
  let query = '';
  let page = 1;
  let now = Date.now();
  let lastRoomIdsKey = '';

  const header = createPageHeader({
    eyebrow: 'Ledger synchronization engine • L2 Mainnet RPC',
    eyebrowTone: state.internetOnline ? 'success' : 'warning',
    title: 'Pusat Sinkronisasi & Riwayat Akses Blockchain',
    description:
      'Catatan immutable SHA-256 yang divalidasi ke Polygon Layer-2. Log dari node yang luring disimpan lokal lalu dikirim susulan saat koneksi pulih.',
  });

  const blockCard = createStatCard({
    label: 'Blok Terkini Polygon',
    value: `#${formatNumber(state.ledger.blockNumber)}`,
    icon: 'layers',
    footer: createStatusChip({ tone: 'success', dot: true, text: 'Terkonfirmasi final' }),
  });

  const contractCard = createStatCard({
    label: 'Registry Kontrak',
    value: truncateMiddle(state.ledger.contractAddress, 6, 4),
    tone: 'info',
    icon: 'receipt_long',
    footer: el('p', { className: 'text-label-mono-sm text-slate-400' }, 'Solidity 0.8.24 • Mainnet V2'),
  });

  const todayFooter = el('p', { className: 'text-label-mono-sm text-slate-400' });
  const todayCard = createStatCard({
    label: 'Akses Hari Ini',
    value: 0,
    unit: 'transaksi',
    icon: 'schedule',
    footer: todayFooter,
  });

  const queueFooter = el('p', { className: 'text-label-mono-sm text-slate-400' });
  const queueCard = createStatCard({
    label: 'Antrean Lokal ESP32',
    value: 0,
    unit: 'event',
    icon: 'inventory_2',
    footer: queueFooter,
  });

  const statsGrid = el(
    'div',
    { className: 'stats-grid-4' },
    blockCard.root,
    contractCard.root,
    todayCard.root,
    queueCard.root,
  );

  const offlineChipSlot = el('span');
  const protocolBanner = el(
    'div',
    { className: 'protocol-banner' },
    el('span', { className: 'protocol-banner__icon' }, createIcon({ name: 'memory', size: 24 })),
    el(
      'div',
      { className: 'text-sm' },
      el('p', { className: 'protocol-banner__title' }, 'Protokol Fail-Safe Flash ESP32', offlineChipSlot),
      el(
        'p',
        { className: 'mt-1 text-slate-400' },
        'Smart lock tetap mencatat akses ke SPIFFS internal saat Wi-Fi terputus. Baris dengan badge ',
        el('span', { className: 'text-tertiary-light' }, 'Susulan Luring'),
        ' menunjukkan waktu kejadian asli dan waktu sinkronisasi ke Polygon L2.',
      ),
    ),
  );

  const searchInput = createSearchInput({
    value: query,
    label: 'Cari log',
    placeholder: 'Cari nama, kamar, atau hash...',
    className: 'search-box--audit',
    onChange: (value) => {
      query = value;
      page = 1;
      renderDynamic(currentState);
    },
  });

  const directionControl = createSegmentedControl({
    label: 'Filter arah',
    options: DIRECTION_OPTIONS,
    value: direction,
    onChange: (value) => {
      direction = value;
      page = 1;
      renderDynamic(currentState);
    },
  });

  const syncControl = createSegmentedControl({
    label: 'Filter status sinkronisasi',
    options: createSyncOptions(),
    value: sync,
    onChange: (value) => {
      sync = value;
      page = 1;
      renderDynamic(currentState);
    },
  });

  const roomSelect = el('select', { className: 'field field--select-room' });
  roomSelect.addEventListener('change', () => {
    roomId = sanitizeEnum(roomSelect.value, ['all', ...currentState.roomIds], 'all');
    page = 1;
    renderDynamic(currentState);
  });

  const roomFilterLabel = el(
    'label',
    { className: 'shrink-0' },
    el('span', { className: 'sr-only' }, 'Filter kamar'),
    roomSelect,
  );

  const syncRoomOptions = (roomIds) => {
    const key = roomIds.join(',');
    if (key === lastRoomIdsKey) return;
    lastRoomIdsKey = key;
    setChildren(
      roomSelect,
      el('option', { value: 'all' }, 'Semua Kamar'),
      ...roomIds.map((id) => el('option', { value: id }, `Kamar ${id}`)),
    );
    if (roomId !== 'all' && !roomIds.includes(roomId)) {
      roomId = 'all';
    }
    roomSelect.value = roomId;
  };

  const filterBar = el(
    'div',
    { className: 'filter-bar filter-bar--bordered filter-bar--row-xl' },
    searchInput.root,
    directionControl.root,
    syncControl.root,
    roomFilterLabel,
  );

  const auditTable = createAuditTable({ entries: [], now });
  const footerMetaEl = el('p', { className: 'table-footer__meta' });
  const pagination = createPagination({
    page: 1,
    pageCount: 1,
    onChange: (nextPage) => {
      page = nextPage;
      renderDynamic(currentState);
    },
  });
  const tableFooter = el('footer', { className: 'table-footer' }, footerMetaEl, pagination.root);

  const tablePanel = createPanel({
    flush: true,
    ariaLabel: 'Riwayat akses',
    children: [filterBar, auditTable.root, tableFooter],
  });

  const renderDynamic = (nextState) => {
    currentState = nextState;
    syncRoomOptions(nextState.roomIds);

    header.update({
      eyebrowTone: nextState.internetOnline ? 'success' : 'warning',
    });

    const today = nextState.auditLog.filter((e) => isSameDay(e.eventAt, now));
    const offlineToday = today.filter((e) => e.syncMode === 'offline').length;
    const latest = nextState.auditLog[0];

    blockCard.update({
      value: `#${formatNumber(nextState.ledger.blockNumber)}`,
      footer: createStatusChip({
        tone: nextState.internetOnline ? 'success' : 'warning',
        dot: true,
        text: nextState.internetOnline ? 'Terkonfirmasi final' : 'RPC terputus',
      }),
    });

    contractCard.update({
      value: truncateMiddle(nextState.ledger.contractAddress, 6, 4),
    });

    todayFooter.replaceChildren(
      el('span', { className: 'text-primary-light' }, `${today.length - offlineToday} real-time`),
      ' • ',
      el('span', { className: 'text-tertiary-light' }, `${offlineToday} luring`),
    );
    todayCard.update({ value: today.length });

    queueFooter.textContent = nextState.localQueue.length
      ? 'Menunggu internet / node pulih'
      : 'Semua event tersinkron';
    queueCard.update({
      value: nextState.localQueue.length,
      tone: nextState.localQueue.length ? 'warning' : 'success',
    });

    setChildren(
      offlineChipSlot,
      createStatusChip({ tone: 'warning', text: `${offlineToday} log susulan hari ini` }),
    );

    const q = query.trim().toLowerCase();
    const filtered = nextState.auditLog.filter(
      (e) =>
        (direction === 'all' || e.direction === direction) &&
        (sync === 'all' || e.syncMode === sync) &&
        (roomId === 'all' || e.roomId === roomId) &&
        (!q ||
          e.name.toLowerCase().includes(q) ||
          e.txHash.toLowerCase().includes(q) ||
          e.roomId.toLowerCase().includes(q)),
    );

    const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (page > pageCount) page = pageCount;
    const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

    auditTable.update(pageItems, now);

    setChildren(
      footerMetaEl,
      createIcon({ name: 'verified_user', size: 16, className: 'text-primary-light' }),
      `${filtered.length} entri • Blok terakhir #${latest ? formatNumber(latest.blockNumber) : '-'}`,
    );
    pagination.update({ page, pageCount });
  };

  setChildren(container, header.root, statsGrid, protocolBanner, tablePanel);
  renderDynamic(state);

  const nowTimer = setInterval(() => {
    now = Date.now();
    renderDynamic(currentState);
  }, 30_000);

  return {
    update: (nextState) => renderDynamic(nextState),
    unmount: () => {
      clearInterval(nowTimer);
      searchInput.destroy();
      clear(container);
    },
  };
}
