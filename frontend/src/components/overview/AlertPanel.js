import { el, setChildren } from '../../lib/dom.js';
import { createButton } from '../ui/Button.js';
import { createIcon } from '../ui/Icon.js';
import { createPanel, createPanelHeader } from '../ui/Panel.js';
import { createStatusChip } from '../ui/StatusChip.js';

/** Daftar node yang butuh perhatian: offline hardware & baterai kritis. */
export function createAlertPanel({ rooms = [], internetOnline = true, dataSource, notify } = {}) {
  let pinging = null;
  let lastRooms = rooms;
  let lastOnline = internetOnline;

  const badgeSlot = el('div');
  const bodySlot = el('div');

  const root = createPanel({
    children: [
      createPanelHeader({
        icon: 'warning',
        iconClassName: 'text-tertiary-light',
        title: 'Peringatan Sistem',
        subtitle: 'Node yang perlu perhatian',
        action: badgeSlot,
      }),
      bodySlot,
    ],
  });

  const ping = async (roomId) => {
    pinging = roomId;
    render();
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
      pinging = null;
      render();
    }
  };

  const render = () => {
    const alerts = [
      ...lastRooms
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
      ...lastRooms
        .filter((r) => r.lowBattery)
        .map((r) => ({
          id: `bat-${r.roomId}`,
          room: r,
          tone: 'warning',
          icon: 'battery_alert',
          title: `Baterai kritis Kamar ${r.roomId}`,
          body: `UPS ${r.node.battery}% (${r.node.voltage} V). Ganti baterai 18650 Li-ion segera.`,
          canPing: false,
        })),
    ];

    setChildren(
      badgeSlot,
      createStatusChip({
        tone: alerts.length ? 'critical' : 'success',
        text: `${alerts.length} item`,
      }),
    );

    if (alerts.length === 0) {
      setChildren(
        bodySlot,
        el('p', { className: 'inset-well inset-well--p3 text-xs text-slate-400' }, 'Semua node sehat.'),
      );
      return;
    }

    setChildren(
      bodySlot,
      el(
        'ul',
        { className: 'feed-list' },
        alerts.map((alert) =>
          el(
            'li',
            { className: 'inset-well inset-well--p3 feed-item' },
            createIcon({
              name: alert.icon,
              size: 20,
              className: alert.tone === 'critical' ? 'text-critical-light' : 'text-tertiary-light',
            }),
            el(
              'div',
              { className: 'min-w-0 flex-1' },
              el('p', { className: 'text-sm font-semibold text-slate-100' }, alert.title),
              el('p', { className: 'mt-0.5 text-xs text-slate-400' }, alert.body),
              alert.canPing
                ? createButton({
                    size: 'sm',
                    variant: 'primary',
                    icon: 'wifi_tethering',
                    className: 'mt-2',
                    loading: pinging === alert.room.roomId,
                    disabled: !lastOnline,
                    text: 'Ping Node',
                    onClick: () => ping(alert.room.roomId),
                  })
                : null,
            ),
          ),
        ),
      ),
    );
  };

  render();

  return {
    root,
    update: ({ rooms: nextRooms = [], internetOnline: nextOnline = true } = {}) => {
      lastRooms = nextRooms;
      lastOnline = nextOnline;
      render();
    },
  };
}
