import { createButton } from '../ui/Button.js';
import { el, setChildren } from '../ui/dom.js';
import { createIcon } from '../ui/Icon.js';
import { createPanel, createPanelHeader } from '../ui/Panel.js';
import { createStatusChip } from '../ui/StatusChip.js';

/** Daftar node yang butuh perhatian: offline hardware & baterai kritis. */
export function createAlertPanel({ dataSource, notify }) {
  const container = createPanel();
  let pingingRoom = null;
  let lastRooms = [];
  let lastInternetOnline = true;

  async function handlePing(roomId) {
    pingingRoom = roomId;
    render(lastRooms, lastInternetOnline);
    try {
      const { flushed } = await dataSource.pingNode(roomId);
      notify({
        tone: 'success',
        title: `Node Kamar ${roomId} kembali online`,
        message: flushed ? `${flushed} log susulan dari node ini dikirim ke ledger.` : 'Keep-alive MQTT pulih.',
      });
    } catch (error) {
      notify({ tone: 'critical', title: 'Ping gagal', message: error.message });
    } finally {
      pingingRoom = null;
      render(lastRooms, lastInternetOnline);
    }
  }

  function render(rooms, internetOnline) {
    lastRooms = rooms;
    lastInternetOnline = internetOnline;

    const alerts = [
      ...rooms
        .filter((r) => !r.node.hardwareOnline)
        .map((r) => ({
          id: `off-${r.roomId}`,
          room: r,
          tone: 'critical',
          icon: 'cloud_off',
          title: `Node Kamar ${r.roomId} hilang kontak`,
          body: 'Fail-secure aktif: pintu tetap terkunci, kartu terdaftar tetap bisa membuka via whitelist lokal.',
          canPing: true,
        })),
      ...rooms
        .filter((r) => r.lowBattery)
        .map((r) => ({
          id: `bat-${r.roomId}`,
          room: r,
          tone: 'warning',
          icon: 'battery_alert',
          title: `Baterai kritis Kamar ${r.roomId}`,
          body: `UPS ${r.node.battery}% (${r.node.voltage} V). Ganti baterai 18650 Li-ion segera.`,
        })),
    ];

    setChildren(
      container,
      createPanelHeader({
        icon: 'warning',
        iconTone: 'warning',
        title: 'Peringatan Sistem',
        subtitle: 'Node yang perlu perhatian',
        action: createStatusChip({ tone: alerts.length ? 'critical' : 'success', label: `${alerts.length} item` }),
      }),
      alerts.length === 0
        ? el('p', { className: 'alert-panel__empty' }, 'Semua node sehat.')
        : el(
            'ul',
            { className: 'alert-panel__list' },
            alerts.map((alert) =>
              el(
                'li',
                { className: 'alert-panel__item' },
                createIcon(alert.icon, {
                  size: 20,
                  className: alert.tone === 'critical' ? 'text-critical' : 'text-warning',
                }),
                el(
                  'div',
                  { className: 'alert-panel__body' },
                  el('p', { className: 'alert-panel__title' }, alert.title),
                  el('p', { className: 'alert-panel__desc' }, alert.body),
                  alert.canPing &&
                    createButton({
                      size: 'sm',
                      variant: 'primary',
                      icon: 'wifi_tethering',
                      className: 'alert-panel__action',
                      loading: pingingRoom === alert.room.roomId,
                      disabled: !internetOnline,
                      onClick: () => handlePing(alert.room.roomId),
                      children: 'Ping Node',
                    }),
                ),
              ),
            ),
          ),
    );
  }

  return { element: container, update: render };
}
