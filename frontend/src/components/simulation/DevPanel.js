import { selectRoomViews } from '../../services/selectors.js';
import { cx } from '../../utils/cx.js';
import { sanitizeEnum } from '../../utils/sanitize.js';
import { createButton } from '../ui/Button.js';
import { el, setChildren } from '../ui/dom.js';
import { createIcon } from '../ui/Icon.js';
import { createSwitch } from '../ui/Switch.js';

/** Panel developer mengambang untuk mengendalikan simulasi (persistent DOM). */
export function createDevPanel({ controls }) {
  if (!controls.available) {
    return { element: null, update() {} };
  }

  let open = false;
  let roomId = '';
  let roomIds = [];
  let lastOptionsKey = '';

  const internetText = el('strong', { className: 'font-mono' }, 'ON');
  const internetSwitch = createSwitch({
    checked: true,
    label: 'Simulasi internet',
    onChange: (next) => controls.setInternet(next),
  });

  const autoTrafficSwitch = createSwitch({
    checked: true,
    tone: 'info',
    label: 'Lalu lintas tap otomatis',
    onChange: (next) => controls.setAutoTraffic(next),
  });

  const roomSelect = el('select', {
    id: 'dev-tap-room',
    className: 'field field--sm',
    onChange: (event) => {
      roomId = sanitizeEnum(event.target.value, roomIds, roomIds[0] ?? '');
    },
  });

  const tapBtn = createButton({
    size: 'sm',
    variant: 'info',
    icon: 'contactless',
    onClick: () => {
      const selected = sanitizeEnum(roomId, roomIds, roomIds[0] ?? '');
      if (selected) controls.simulateTap(selected);
    },
    children: 'Tap',
  });

  const queueCountEl = el('span', { className: 'text-primary' }, '0 event');

  const card = el(
    'section',
    {
      id: 'dev-panel',
      'aria-label': 'Panel developer simulasi',
      className: 'dev-panel__card',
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
        el('span', null, 'Simulasi Internet: ', internetText),
        internetSwitch.element,
      ),
      el(
        'label',
        { className: 'dev-panel__row' },
        el('span', null, 'Lalu lintas tap otomatis'),
        autoTrafficSwitch.element,
      ),
      el(
        'div',
        { className: 'dev-panel__tap-box' },
        el('label', { htmlFor: 'dev-tap-room', className: 'dev-panel__tap-label' }, 'Simulasikan tap kartu NFC di pintu'),
        el('div', { className: 'dev-panel__tap-controls' }, roomSelect, tapBtn),
      ),
      el('div', { className: 'dev-panel__queue-row' }, el('span', null, 'Antrean lokal'), queueCountEl),
      createButton({
        size: 'sm',
        variant: 'ghost',
        icon: 'restart_alt',
        onClick: () => controls.reset(),
        children: 'Reset data simulasi',
      }),
    ),
  );

  const fab = el(
    'button',
    {
      type: 'button',
      'aria-expanded': 'false',
      'aria-controls': 'dev-panel',
      className: 'dev-panel__fab',
      title: 'Panel developer simulasi',
      onClick: () => {
        open = !open;
        card.hidden = !open;
        fab.setAttribute('aria-expanded', String(open));
        fab.classList.toggle('dev-panel__fab--open', open);
        setChildren(fab, createIcon(open ? 'close' : 'developer_mode', { size: 22 }));
      },
    },
    createIcon('developer_mode', { size: 22 }),
  );

  const wrapper = el('div', { className: 'dev-panel' }, card, fab);

  function update(state) {
    internetText.textContent = state.internetOnline ? 'ON' : 'OFF';
    internetSwitch.setChecked(state.internetOnline);
    autoTrafficSwitch.setChecked(state.autoTraffic);

    const rooms = selectRoomViews(state).filter((r) => r.resident || r.admins.length);
    roomIds = rooms.map((r) => r.roomId);
    const selected = sanitizeEnum(roomId, roomIds, roomIds[0] ?? '');
    roomId = selected;

    const optionsKey = rooms.map((r) => `${r.roomId}:${(r.resident ?? r.admins[0]).name}`).join('|');
    if (optionsKey !== lastOptionsKey) {
      lastOptionsKey = optionsKey;
      setChildren(
        roomSelect,
        rooms.map((r) => el('option', { value: r.roomId }, `${r.roomId} - ${(r.resident ?? r.admins[0]).name}`)),
      );
    }
    if (roomSelect.value !== selected) {
      roomSelect.value = selected;
    }
    tapBtn.disabled = !selected;

    const qLen = state.localQueue.length;
    queueCountEl.textContent = `${qLen} event`;
    queueCountEl.className = cx(qLen ? 'text-warning' : 'text-primary');
  }

  return { element: wrapper, update };
}
