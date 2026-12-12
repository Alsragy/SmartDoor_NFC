import { createStatusChip } from '../ui/StatusChip.js';

/** Badge status sinkronisasi baris log: Real-time vs Susulan Luring. */
export function createSyncBadge(mode) {
  return mode === 'offline'
    ? createStatusChip({ tone: 'warning', icon: 'cloud_sync', className: 'sync-badge--offline', label: 'Susulan Luring' })
    : createStatusChip({ tone: 'success', dot: true, className: 'sync-badge--realtime', label: 'Real-time' });
}

export function createDirectionBadge(direction) {
  return direction === 'in'
    ? createStatusChip({ tone: 'success', icon: 'login', label: 'Masuk' })
    : createStatusChip({ tone: 'info', icon: 'logout', label: 'Keluar' });
}
