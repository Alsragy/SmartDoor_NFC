import { createAuditStream } from '../components/audit/AuditStream.js';
import { createDoorGrid } from '../components/doors/DoorGrid.js';
import { createPageHeader } from '../components/layout/PageHeader.js';
import { createAlertPanel } from '../components/overview/AlertPanel.js';
import { createSummaryStats } from '../components/overview/SummaryStats.js';
import { createLocalQueuePanel } from '../components/simulation/LocalQueuePanel.js';
import { createStatusChip } from '../components/ui/StatusChip.js';
import { clear, el, setChildren } from '../lib/dom.js';
import { selectRoomViews, selectSummary } from '../services/selectors.js';

function headerActions(internetOnline) {
  return [
    createStatusChip({ tone: 'info', text: 'ESP32 Mesh v2.4.12' }),
    createStatusChip({
      tone: internetOnline ? 'success' : 'critical',
      dot: true,
      text: `MQTT ${internetOnline ? 'terhubung' : 'terputus'}`,
    }),
  ];
}

export function mount(container, { dataSource, state, notify }) {
  const initialRooms = selectRoomViews(state);
  const initialSummary = selectSummary(state, initialRooms);

  const header = createPageHeader({
    eyebrow: 'Sistem telemetri real-time • Kos Griya Harmoni',
    eyebrowTone: state.internetOnline ? 'success' : 'warning',
    title: 'Pusat Ringkasan & Monitoring IoT',
    description:
      'Konsol pemantauan node kunci pintu ESP32 Mesh yang tersertifikasi smart contract ledger Polygon L2.',
    actions: headerActions(state.internetOnline),
  });

  const summaryStats = createSummaryStats({
    summary: initialSummary,
    internetOnline: state.internetOnline,
  });

  const doorGrid = createDoorGrid({
    rooms: initialRooms,
    internetOnline: state.internetOnline,
    dataSource,
    notify,
  });

  const alertPanel = createAlertPanel({
    rooms: initialRooms,
    internetOnline: state.internetOnline,
    dataSource,
    notify,
  });

  const localQueuePanel = createLocalQueuePanel({ state });
  const auditStream = createAuditStream({ entries: state.auditLog });

  const split = el(
    'div',
    { className: 'content-split' },
    el(
      'section',
      { 'aria-labelledby': 'room-grid-title', className: 'content-split__main' },
      el(
        'div',
        { className: 'section-head' },
        el('h2', { id: 'room-grid-title', className: 'section-head__title' }, 'Grid Kamar'),
        el('a', { href: '#/doors', className: 'section-head__link' }, 'Filter & kontrol lengkap'),
      ),
      doorGrid.root,
    ),
    el(
      'aside',
      { className: 'content-split__aside' },
      alertPanel.root,
      localQueuePanel.root,
      auditStream.root,
    ),
  );

  setChildren(container, header.root, summaryStats.root, split);

  return {
    update: (nextState) => {
      const rooms = selectRoomViews(nextState);
      const summary = selectSummary(nextState, rooms);

      header.update({
        eyebrowTone: nextState.internetOnline ? 'success' : 'warning',
        actions: headerActions(nextState.internetOnline),
      });
      summaryStats.update({ summary, internetOnline: nextState.internetOnline });
      doorGrid.update({ rooms, internetOnline: nextState.internetOnline });
      alertPanel.update({ rooms, internetOnline: nextState.internetOnline });
      localQueuePanel.update(nextState);
      auditStream.update(nextState.auditLog);
    },
    unmount: () => {
      clear(container);
    },
  };
}
