import { selectRoomViews } from '../../services/selectors.js';
import { cx } from '../../utils/cx.js';
import { sanitizeEnum } from '../../utils/sanitize.js';
import { el, setChildren } from '../../lib/dom.js';
import { createButton, updateButton } from '../ui/Button.js';
import { createIcon } from '../ui/Icon.js';
import { createSwitch } from '../ui/Switch.js';

/** Panel developer mengambang untuk mengendalikan simulasi. */
export function createDevPanel({ state, simulationControls } = {}) {
  if (!simulationControls?.available) {
    return {
      root: el('span', { hidden: true }),
      update: () => {},
    };
  }

  let open = false;
  let selectedRoomId = '';
  let currentRoomIds = [];
  let lastRoomSignature = '';

  const internetValueEl = el('strong', { className: 'font-mono' }, 'ON');
  const internetSwitch = createSwitch({
    checked: Boolean(state?.internetOnline),
    label: 'Simulasi internet',
    onChange: (checked) => simulationControls.setInternet(checked),
  });

  const autoTrafficSwitch = createSwitch({
    checked: Boolean(state?.autoTraffic),
    tone: 'info',
    label: 'Lalu lintas tap otomatis',
    onChange: (checked) => simulationControls.setAutoTraffic(checked),
  });

  const roomSelect = el('select', {
    id: 'dev-tap-room',
    className: 'field field--sm flex-1',
    onChange: (event) => {
      selectedRoomId = sanitizeEnum(event.target.value, currentRoomIds);
    },
  });

  const tapBtn = createButton({
    size: 'sm',
    variant: 'info',
    icon: 'contactless',
    text: 'Tap',
    onClick: () => {
      if (selectedRoomId) simulationControls.simulateTap(selectedRoomId);
    },
  });

  const queueCountEl = el('span', { className: 'text-primary-light' }, '0 event');

  const panelSection = el(
    'section',
    {
      id: 'dev-panel',
      'aria-label': 'Panel developer simulasi',
      className: 'dev-panel',
      hidden: true,
    },
    el(
      'header',
      { className: 'dev-panel__header' },
      el('p', { className: 'dev-panel__title' }, 'Panel Developer'),
      el('span', { className: 'dev-panel__badge' }, 'MOCK'),
    ),
    el(
      'div',
      { className: 'dev-panel__body' },
      el(
        'label',
        { className: 'dev-panel__row' },
        el('span', {}, 'Simulasi Internet: ', internetValueEl),
        internetSwitch.root,
      ),
      el(
        'label',
        { className: 'dev-panel__row' },
        el('span', {}, 'Lalu lintas tap otomatis'),
        autoTrafficSwitch.root,
      ),
      el(
        'div',
        { className: 'inset-well dev-panel__tap-box' },
        el('label', { htmlFor: 'dev-tap-room', className: 'text-xs text-slate-400' }, 'Simulasikan tap kartu NFC di pintu'),
        el('div', { className: 'dev-panel__tap-row' }, roomSelect, tapBtn),
      ),
      el(
        'div',
        { className: 'dev-panel__row font-mono text-xs text-slate-400' },
        el('span', {}, 'Antrean lokal'),
        queueCountEl,
      ),
      createButton({
        size: 'sm',
        variant: 'ghost',
        icon: 'restart_alt',
        text: 'Reset data simulasi',
        onClick: () => simulationControls.reset(),
      }),
    ),
  );

  const fabBtn = el(
    'button',
    {
      type: 'button',
      'aria-expanded': 'false',
      'aria-controls': 'dev-panel',
      className: 'dev-panel__fab',
      title: 'Panel developer simulasi',
      onClick: () => {
        open = !open;
        panelSection.hidden = !open;
        fabBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
        fabBtn.classList.toggle('is-open', open);
        fabBtn.replaceChildren(createIcon({ name: open ? 'close' : 'developer_mode', size: 22 }));
      },
    },
    createIcon({ name: 'developer_mode', size: 22 }),
  );

  const root = el('div', { className: 'dev-panel-anchor' }, panelSection, fabBtn);

  const update = (nextState) => {
    if (!nextState) return;
    internetValueEl.textContent = nextState.internetOnline ? 'ON' : 'OFF';
    internetSwitch.setChecked(nextState.internetOnline);
    autoTrafficSwitch.setChecked(nextState.autoTraffic);

    const rooms = selectRoomViews(nextState).filter((r) => r.resident || r.admins.length);
    currentRoomIds = rooms.map((r) => r.roomId);
    selectedRoomId = sanitizeEnum(selectedRoomId, currentRoomIds, currentRoomIds[0] ?? '');

    const signature = rooms.map((r) => `${r.roomId}:${(r.resident ?? r.admins[0]).name}`).join('|');
    if (signature !== lastRoomSignature) {
      lastRoomSignature = signature;
      setChildren(
        roomSelect,
        rooms.map((r) =>
          el('option', { value: r.roomId }, `${r.roomId} - ${(r.resident ?? r.admins[0]).name}`),
        ),
      );
    }
    if (roomSelect.value !== selectedRoomId) {
      roomSelect.value = selectedRoomId;
    }

    updateButton(tapBtn, { disabled: !selectedRoomId });

    const queueLen = nextState.localQueue.length;
    queueCountEl.textContent = `${queueLen} event`;
    queueCountEl.className = cx(queueLen ? 'text-tertiary-light' : 'text-primary-light');
  };

  if (state) update(state);
  return { root, update };
}
