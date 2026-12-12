import { LOW_BATTERY_THRESHOLD } from '../../config/constants.js';
import { el } from '../../lib/dom.js';
import { createProgressBar } from '../ui/ProgressBar.js';
import { createStatCard } from '../ui/StatCard.js';
import { createStatusChip } from '../ui/StatusChip.js';

/** Header cards Ringkasan: okupansi, jaringan, baterai UPS, dan ledger. */
export function createSummaryStats({ summary, internetOnline }) {
  const occupancyBar = createProgressBar({ value: 0, label: 'Okupansi kamar' });
  const emptyRoomsEl = el('p', { className: 'mt-2 text-label-mono-sm text-slate-400' });
  const occupancyFooter = el('div', {}, occupancyBar.root, emptyRoomsEl);

  const occupancyCard = createStatCard({
    label: 'Okupansi Kamar',
    value: summary.occupied,
    unit: `/ ${summary.totalRooms} kamar`,
    badge: createStatusChip({ tone: 'success', text: '0% terisi' }),
    footer: occupancyFooter,
  });

  const networkFooter = el('p', { className: 'text-label-mono-sm text-slate-400' });
  const networkCard = createStatCard({
    label: 'Status Jaringan (Simulasi)',
    value: summary.online,
    unit: 'node online',
    footer: networkFooter,
  });

  const batteryListEl = el('ul', { className: 'low-battery-list' });
  const batteryCard = createStatCard({
    label: `Peringatan Baterai UPS (<${LOW_BATTERY_THRESHOLD}%)`,
    value: summary.lowBatteryRooms.length,
    unit: 'node perlu servis',
    footer: batteryListEl,
  });

  const ledgerFooter = el('p', { className: 'text-label-mono-sm text-slate-400' });
  const ledgerCard = createStatCard({
    label: 'Ledger Audit Hari Ini',
    value: summary.todayLogs,
    unit: 'tap log',
    badge: createStatusChip({ tone: 'info', text: 'On-chain' }),
    footer: ledgerFooter,
  });

  const root = el(
    'div',
    { className: 'stats-grid-4' },
    occupancyCard.root,
    networkCard.root,
    batteryCard.root,
    ledgerCard.root,
  );

  const update = ({ summary: nextSummary, internetOnline: nextOnline }) => {
    const occupancy = nextSummary.totalRooms > 0
      ? Math.round((nextSummary.occupied / nextSummary.totalRooms) * 100)
      : 0;
    const lowBattery = nextSummary.lowBatteryRooms ?? [];

    occupancyBar.update(occupancy, 'success');
    emptyRoomsEl.textContent = `${nextSummary.totalRooms - nextSummary.occupied} kamar kosong`;
    occupancyCard.update({
      value: nextSummary.occupied,
      unit: `/ ${nextSummary.totalRooms} kamar`,
      badge: createStatusChip({ tone: 'success', text: `${occupancy}% terisi` }),
    });

    networkFooter.replaceChildren(
      el(
        'span',
        { className: nextSummary.offline ? 'text-critical-light' : 'text-slate-400' },
        `${nextSummary.offline} offline`,
      ),
      ' • ',
      el(
        'span',
        { className: nextSummary.queueLength ? 'text-tertiary-light' : 'text-slate-400' },
        `${nextSummary.queueLength} antrean lokal`,
      ),
    );
    networkCard.update({
      value: nextSummary.online,
      tone: nextSummary.offline ? 'warning' : 'success',
      glow: nextOnline ? '' : 'shadow-glow-critical',
      badge: nextOnline
        ? createStatusChip({ tone: 'success', dot: true, pulse: true, text: 'Internet ON' })
        : createStatusChip({ tone: 'critical', dot: true, text: 'Internet OFF' }),
    });

    if (lowBattery.length > 0) {
      batteryListEl.replaceChildren(
        ...lowBattery.slice(0, 3).map((room) =>
          el(
            'li',
            { className: 'low-battery-item' },
            el('span', {}, `Kmr ${room.roomId}`),
            el('span', {}, `${room.node.battery}% • ${room.node.voltage} V`),
          ),
        ),
      );
    } else {
      batteryListEl.replaceChildren(
        el('li', { className: 'text-label-mono-sm text-slate-400' }, 'Semua baterai di atas ambang.'),
      );
    }
    batteryCard.update({
      value: lowBattery.length,
      tone: lowBattery.length ? 'warning' : 'success',
      badge: lowBattery.length
        ? createStatusChip({ tone: 'warning', text: 'Perlu tindakan' })
        : createStatusChip({ tone: 'success', text: 'Aman' }),
    });

    ledgerFooter.replaceChildren(
      'Real-time: ',
      el('span', { className: 'text-primary-light' }, String(nextSummary.todayRealtime)),
      ' • Susulan: ',
      el('span', { className: 'text-tertiary-light' }, String(nextSummary.todayOffline)),
    );
    ledgerCard.update({
      value: nextSummary.todayLogs,
    });
  };

  update({ summary, internetOnline });

  return { root, update };
}
