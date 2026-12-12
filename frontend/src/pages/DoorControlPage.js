import { createAuditStream } from '../components/audit/AuditStream.js';
import { createDoorGrid } from '../components/doors/DoorGrid.js';
import { createPageHeader } from '../components/layout/PageHeader.js';
import { createLocalQueuePanel } from '../components/simulation/LocalQueuePanel.js';
import { createDetailList } from '../components/ui/DetailList.js';
import { el, setChildren } from '../components/ui/dom.js';
import { createPanel, createPanelHeader } from '../components/ui/Panel.js';
import { createSearchInput } from '../components/ui/SearchInput.js';
import { createSegmentedControl } from '../components/ui/SegmentedControl.js';
import { AUTO_RELOCK_MS, FLOORS } from '../config/constants.js';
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

export function mountDoorControlPage(container, ctx) {
  const { dataSource, controls, notify, modalRoot } = ctx;

  let floor = 'all';
  let status = 'all';
  let query = '';
  let lastState = null;

  const header = createPageHeader({
    eyebrow: 'ESP32 Solenoid Relay Mesh • MQTT TLS',
    eyebrowTone: 'success',
    title: 'Status Pintu & Kontrol Solenoid Kamar',
    description: 'Kontrol langsung solenoid lock ESP32 via MQTT TLS. Otentikasi ganda melalui kartu NFC MIFARE dan konsensus ledger.',
  });

  const floorControl = createSegmentedControl({
    label: 'Filter lantai',
    options: FLOOR_OPTIONS,
    value: floor,
    onChange: (val) => {
      floor = val;
      if (lastState) renderDynamic(lastState);
    },
  });

  const statusControl = createSegmentedControl({
    label: 'Filter status',
    options: STATUS_OPTIONS,
    value: status,
    onChange: (val) => {
      status = val;
      if (lastState) renderDynamic(lastState);
    },
  });

  const searchInput = createSearchInput({
    value: query,
    label: 'Cari kamar atau penghuni',
    placeholder: 'Cari kamar atau penghuni...',
    className: 'filter-bar__search filter-bar__search--right',
    onChange: (val) => {
      query = val;
      if (lastState) renderDynamic(lastState);
    },
  });

  const toolbar = el('div', { className: 'panel filter-bar' }, floorControl.element, statusControl.element, searchInput.element);

  const doorGrid = createDoorGrid({ dataSource, notify, modalRoot });
  const diagWell = el('div', { className: 'inset-well inset-well--padded' });
  const diagPanel = createPanel({
    children: [
      createPanelHeader({ icon: 'tune', title: 'Diagnostik Solenoid & Mesh', subtitle: 'Parameter node saat ini' }),
      diagWell,
    ],
  });
  const localQueuePanel = createLocalQueuePanel({ dataSource, controls, notify });
  const auditStream = createAuditStream({ limit: 5 });

  const splitLayout = el(
    'div',
    { className: 'split-layout' },
    el('section', { 'aria-label': 'Daftar pintu kamar', className: 'split-layout__main' }, doorGrid.element),
    el('aside', { className: 'split-layout__aside' }, diagPanel, localQueuePanel.element, auditStream.element),
  );

  container.append(header.element, toolbar, splitLayout);

  function renderDynamic(state) {
    const rooms = selectRoomViews(state);
    const q = query.trim().toLowerCase();
    const filtered = rooms.filter(
      (r) =>
        (floor === 'all' || String(r.floor) === floor) &&
        STATUS_FILTERS[status](r) &&
        (!q || r.roomId.includes(q) || r.resident?.name.toLowerCase().includes(q)),
    );

    const online = rooms.filter((r) => r.online).length;

    header.setEyebrowTone(state.internetOnline ? 'success' : 'warning');
    doorGrid.update(filtered, state.internetOnline);

    setChildren(
      diagWell,
      createDetailList([
        ['Node online', `${online} / ${rooms.length}`],
        ['Durasi pulsa solenoid', `${AUTO_RELOCK_MS / 1000} detik`],
        ['Relay', '12V • 1.8A'],
        ['Mode gagal', 'Fail-secure'],
        ['Broker', state.internetOnline ? 'Terhubung' : 'Terputus'],
      ]),
    );

    localQueuePanel.update(state);
    auditStream.update(state.auditLog);
  }

  function update(state) {
    lastState = state;
    renderDynamic(state);
  }

  function destroy() {
    searchInput.destroy();
    doorGrid.destroy();
  }

  return { update, destroy };
}
