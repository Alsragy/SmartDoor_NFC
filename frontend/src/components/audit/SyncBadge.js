import { createStatusChip } from '../ui/StatusChip.js';

/** Badge status sinkronisasi baris log: real-time vs susulan luring. */
export function createSyncBadge(mode) {
  return mode === 'offline'
    ? createStatusChip({ tone: 'warning', icon: 'cloud_sync', text: 'Susulan Luring' })
    : createStatusChip({ tone: 'success', dot: true, text: 'Real-time' });
}

/** Badge arah akses pintu: masuk vs keluar. */
export function createDirectionBadge(direction) {
  return direction === 'in'
    ? createStatusChip({ tone: 'success', icon: 'login', text: 'Masuk' })
    : createStatusChip({ tone: 'info', icon: 'logout', text: 'Keluar' });
}
