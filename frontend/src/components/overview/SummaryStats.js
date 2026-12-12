import { LOW_BATTERY_THRESHOLD } from '../../config/constants.js';
import { el, setChildren } from '../ui/dom.js';
import { createProgressBar } from '../ui/ProgressBar.js';
import { createStatCard } from '../ui/StatCard.js';
import { createStatusChip } from '../ui/StatusChip.js';

/** Header cards Ringkasan: okupansi, jaringan, baterai UPS, dan ledger. */
export function createSummaryStats() {
  const container = el('div', { className: 'stats-grid' });

  function update(summary, internetOnline) {
    const occupancy = summary.totalRooms ? Math.round((summary.occupied / summary.totalRooms) * 100) : 0;
    const lowBattery = summary.lowBatteryRooms;

    setChildren(
      container,
      createStatCard({
        label: 'Okupansi Kamar',
        value: String(summary.occupied),
        unit: `/ ${summary.totalRooms} kamar`,
        badge: createStatusChip({ tone: 'success', label: `${occupancy}% terisi` }),
        children: [
          createProgressBar({ value: occupancy, label: 'Okupansi kamar' }),
          el('p', { className: 'stat-card__meta stat-card__meta--spaced' }, `${summary.totalRooms - summary.occupied} kamar kosong`),
        ],
      }),
      createStatCard({
        label: 'Status Jaringan (Simulasi)',
        value: String(summary.online),
        unit: 'node online',
        tone: summary.offline ? 'warning' : 'success',
        glow: internetOnline ? undefined : 'critical',
        badge: internetOnline
          ? createStatusChip({ tone: 'success', dot: true, pulse: true, label: 'Internet ON' })
          : createStatusChip({ tone: 'critical', dot: true, label: 'Internet OFF' }),
        children: el(
          'p',
          { className: 'stat-card__meta' },
          el('span', { className: summary.offline ? 'text-critical' : 'text-muted' }, `${summary.offline} offline`),
          ' • ',
          el('span', { className: summary.queueLength ? 'text-warning' : 'text-muted' }, `${summary.queueLength} antrean lokal`),
        ),
      }),
      createStatCard({
        label: `Peringatan Baterai UPS (<${LOW_BATTERY_THRESHOLD}%)`,
        value: String(lowBattery.length),
        unit: 'node perlu servis',
        tone: lowBattery.length ? 'warning' : 'success',
        badge: lowBattery.length
          ? createStatusChip({ tone: 'warning', label: 'Perlu tindakan' })
          : createStatusChip({ tone: 'success', label: 'Aman' }),
        children: el(
          'ul',
          { className: 'stat-card__battery-list' },
          lowBattery.length > 0
            ? lowBattery.slice(0, 3).map((room) =>
                el(
                  'li',
                  { className: 'stat-card__battery-item' },
                  el('span', null, `Kmr ${room.roomId}`),
                  el('span', null, `${room.node.battery}% • ${room.node.voltage} V`),
                ),
              )
            : el('li', { className: 'stat-card__meta' }, 'Semua baterai di atas ambang.'),
        ),
      }),
      createStatCard({
        label: 'Ledger Audit Hari Ini',
        value: String(summary.todayLogs),
        unit: 'tap log',
        badge: createStatusChip({ tone: 'info', label: 'On-chain' }),
        children: el(
          'p',
          { className: 'stat-card__meta' },
          'Real-time: ',
          el('span', { className: 'text-primary' }, String(summary.todayRealtime)),
          ' • Susulan: ',
          el('span', { className: 'text-warning' }, String(summary.todayOffline)),
        ),
      }),
    );
  }

  return { element: container, update };
}
