import { createAuditStream } from '../components/audit/AuditStream.js';
import { createDoorGrid } from '../components/doors/DoorGrid.js';
import { createPageHeader } from '../components/layout/PageHeader.js';
import { createAlertPanel } from '../components/overview/AlertPanel.js';
import { createSummaryStats } from '../components/overview/SummaryStats.js';
import { createLocalQueuePanel } from '../components/simulation/LocalQueuePanel.js';
import { el } from '../components/ui/dom.js';
import { createStatusChip } from '../components/ui/StatusChip.js';
import { selectRoomViews, selectSummary } from '../services/selectors.js';

export function mountOverviewPage(container, ctx) {
  const { dataSource, controls, notify, modalRoot } = ctx;

  const header = createPageHeader({
    eyebrow: 'Sistem telemetri real-time • Kos Griya Harmoni',
    eyebrowTone: 'success',
    title: 'Pusat Ringkasan & Monitoring IoT',
    description: 'Konsol pemantauan node kunci pintu ESP32 Mesh yang tersertifikasi smart contract ledger Polygon L2.',
    actions: [],
  });

  const summaryStats = createSummaryStats();
  const doorGrid = createDoorGrid({ dataSource, notify, modalRoot });
  const alertPanel = createAlertPanel({ dataSource, notify });
  const localQueuePanel = createLocalQueuePanel({ dataSource, controls, notify });
  const auditStream = createAuditStream({ limit: 6 });

  const splitLayout = el(
    'div',
    { className: 'split-layout' },
    el(
      'section',
      { 'aria-labelledby': 'room-grid-title', className: 'split-layout__main' },
      el(
        'div',
        { className: 'section-header' },
        el('h2', { id: 'room-grid-title', className: 'headline-md text-white' }, 'Grid Kamar'),
        el('a', { href: '#/doors', className: 'section-link' }, 'Filter & kontrol lengkap'),
      ),
      doorGrid.element,
    ),
    el('aside', { className: 'split-layout__aside' }, alertPanel.element, localQueuePanel.element, auditStream.element),
  );

  container.append(header.element, summaryStats.element, splitLayout);

  function update(state) {
    const rooms = selectRoomViews(state);
    const summary = selectSummary(state, rooms);

    header.setEyebrowTone(state.internetOnline ? 'success' : 'warning');
    header.setActions([
      createStatusChip({ tone: 'info', label: 'ESP32 Mesh v2.4.12' }),
      createStatusChip({
        tone: state.internetOnline ? 'success' : 'critical',
        dot: true,
        label: `MQTT ${state.internetOnline ? 'terhubung' : 'terputus'}`,
      }),
    ]);

    summaryStats.update(summary, state.internetOnline);
    doorGrid.update(rooms, state.internetOnline);
    alertPanel.update(rooms, state.internetOnline);
    localQueuePanel.update(state);
    auditStream.update(state.auditLog);
  }

  function destroy() {
    doorGrid.destroy();
  }

  return { update, destroy };
}
