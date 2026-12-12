/** Aksi khusus simulasi yang dipakai bersama oleh Topbar, LocalQueuePanel, dan DevPanel. */
export function createSimulationControls({ dataSource, notify }) {
  const available = dataSource.capabilities?.simulation === true;

  function setInternet(online) {
    if (!available) return { flushed: 0 };
    const { flushed } = dataSource.setInternet(online);
    if (!online) {
      notify({
        tone: 'warning',
        title: 'Simulasi internet OFF',
        message: 'Node beralih ke mode luring. Tap kartu disimpan di antrean lokal ESP32.',
      });
    } else if (flushed > 0) {
      notify({
        tone: 'success',
        title: `${flushed} log susulan tersinkron`,
        message: 'Antrean lokal telah dicatat ke ledger dengan badge "Susulan Luring".',
      });
    } else {
      notify({
        tone: 'success',
        title: 'Simulasi internet ON',
        message: 'Tidak ada antrean lokal yang perlu dikirim.',
      });
    }
    return { flushed };
  }

  function simulateTap(roomId) {
    try {
      const { queued } = dataSource.simulateTap(roomId);
      notify({
        tone: queued ? 'warning' : 'info',
        title: `Tap NFC Kamar ${roomId}`,
        message: queued ? 'Node luring: event masuk antrean lokal.' : 'Event tercatat real-time di ledger.',
      });
    } catch (error) {
      notify({ tone: 'critical', title: 'Tap gagal', message: error.message });
    }
  }

  function setAutoTraffic(enabled) {
    dataSource.setAutoTraffic?.(enabled);
  }

  function reset() {
    dataSource.reset?.();
    notify({
      tone: 'info',
      title: 'Simulasi direset',
      message: 'State node, kredensial, dan log dikembalikan ke data awal.',
    });
  }

  return { available, setInternet, simulateTap, setAutoTraffic, reset };
}
