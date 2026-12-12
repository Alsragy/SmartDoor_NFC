import { createAuditStream } from '../components/audit/AuditStream.js';
import { createDoorGrid } from '../components/doors/DoorGrid.js';
import { createPageHeader } from '../components/layout/PageHeader.js';
import { createLocalQueuePanel } from '../components/simulation/LocalQueuePanel.js';
import { createDetailList } from '../components/ui/DetailList.js';
import { createPanel, createPanelHeader } from '../components/ui/Panel.js';
import { createSearchInput } from '../components/ui/SearchInput.js';
import { createSegmentedControl } from '../components/ui/SegmentedControl.js';
import { AUTO_RELOCK_MS, FLOORS } from '../config/constants.js';
import { clear, el, setChildren } from '../lib/dom.js';
import { selectRoomViews } from '../services/selectors.js';

const FLOOR_OPTIONS = [
  { value: 'all', label: 'Semua' },
  ...FLOORS.map((f) => ({ value: String(f), label: `Lantai ${f}` })),
];

const STATUS_OPTIONS = [
  { value: 'all', label: 'Semua Status' },
  { value: 'occupied', label: 'Terisi' },
  { value: 'empty', label: 'Kosong' },
  { value: 'attention', label: 'Offline / Baterai' },
];

const STATUS_FILTERS = {
  all: () => true,
  occupied: (r) => r.occupied,
  empty: (r) => !r.occupied,
  attention: (r) => !r.online || r.lowBattery,
};

export function mount(container, { dataSource, state, notify }) {
  let currentState = state;
  let floor = 'all';
  let status = 'all';
  let query = '';

  const header = createPageHeader({
    eyebrow: 'ESP32 Solenoid Relay Mesh • MQTT TLS',
    eyebrowTone: state.internetOnline ? 'success' : 'warning',
    title: 'Status Pintu & Kontrol Solenoid Kamar',
    description:
      'Kontrol langsung solenoid lock ESP32 via MQTT TLS. Otentikasi ganda melalui kartu NFC MIFARE dan konsensus ledger.',
  });

  const floorControl = createSegmentedControl({
    label: 'Filter lantai',
    options: FLOOR_OPTIONS,
    value: floor,
    onChange: (value) => {
      floor = value;
      renderDynamic(currentState);
    },
  });

  const statusControl = createSegmentedControl({
    label: 'Filter status',
    options: STATUS_OPTIONS,
    value: status,
    onChange: (value) => {
      status = value;
      renderDynamic(currentState);
    },
  });

  const searchInput = createSearchInput({
    value: query,
    label: 'Cari kamar atau penghuni',
    placeholder: 'Cari kamar atau penghuni...',
    className: 'search-box--doors',
    onChange: (value) => {
      query = value;
      renderDynamic(currentState);
    },
  });

  const filterBar = el(
    'div',
    { className: 'panel filter-bar filter-bar--row-lg' },
    floorControl.root,
    statusControl.root,
    searchInput.root,
  );

  const doorGrid = createDoorGrid({
    rooms: [],
    internetOnline: state.internetOnline,
    dataSource,
    notify,
  });

  const diagWell = el('div', { className: 'inset-well inset-well--p4' });
  const diagPanel = createPanel({
    children: [
      createPanelHeader({
        icon: 'tune',
        title: 'Diagnostik Solenoid & Mesh',
        subtitle: 'Parameter node saat ini',
      }),
      diagWell,
    ],
  });

  const localQueuePanel = createLocalQueuePanel({ state });
  const auditStream = createAuditStream({ entries: state.auditLog, limit: 5 });

  const split = el(
    'div',
    { className: 'content-split' },
    el('section', { 'aria-label': 'Daftar pintu kamar', className: 'content-split__main' }, doorGrid.root),
    el('aside', { className: 'content-split__aside' }, diagPanel, localQueuePanel.root, auditStream.root),
  );

  const renderDynamic = (nextState) => {
    currentState = nextState;
    const rooms = selectRoomViews(nextState);
    const q = query.trim().toLowerCase();
    const filtered = rooms.filter(
      (r) =>
        (floor === 'all' || String(r.floor) === floor) &&
        (STATUS_FILTERS[status] ?? STATUS_FILTERS.all)(r) &&
        (!q || r.roomId.toLowerCase().includes(q) || r.resident?.name.toLowerCase().includes(q)),
    );
    const online = rooms.filter((r) => r.online).length;

    header.update({
      eyebrowTone: nextState.internetOnline ? 'success' : 'warning',
    });

    doorGrid.update({
      rooms: filtered,
      internetOnline: nextState.internetOnline,
    });

    setChildren(
      diagWell,
      createDetailList([
        ['Node online', `${online} / ${rooms.length}`],
        ['Durasi pulsa solenoid', `${AUTO_RELOCK_MS / 1000} detik`],
        ['Relay', '12V • 1.8A'],
        ['Mode gagal', 'Fail-secure'],
        ['Broker', nextState.internetOnline ? 'Terhubung' : 'Terputus'],
      ]),
    );

    localQueuePanel.update(nextState);
    auditStream.update(nextState.auditLog);
  };

  setChildren(container, header.root, filterBar, split);
  renderDynamic(state);

  return {
    update: (nextState) => renderDynamic(nextState),
    unmount: () => {
      searchInput.destroy();
      clear(container);
    },
  };
}
