import { cx } from '../../utils/cx.js';
import { el, setChildren } from '../ui/dom.js';
import { createIcon } from '../ui/Icon.js';

/** Tombol global "Simulasi Internet: ON/OFF". */
export function createInternetToggle({ controls }) {
  if (!controls.available) {
    return { element: null, update() {} };
  }

  let currentOnline = true;
  const button = el('button', {
    type: 'button',
    role: 'switch',
    'aria-checked': 'true',
    className: 'internet-toggle internet-toggle--online',
    onClick: () => controls.setInternet(!currentOnline),
  });

  function update(state) {
    currentOnline = state.internetOnline;
    const queueCount = state.localQueue.length;
    button.setAttribute('aria-checked', String(currentOnline));
    button.className = cx('internet-toggle', currentOnline ? 'internet-toggle--online' : 'internet-toggle--offline');
    setChildren(
      button,
      createIcon(currentOnline ? 'wifi' : 'wifi_off', { size: 18 }),
      el('span', { className: 'internet-toggle__label' }, 'Simulasi Internet:'),
      el('span', null, currentOnline ? 'ON' : 'OFF'),
      !currentOnline && queueCount > 0 && el('span', { className: 'internet-toggle__badge' }, String(queueCount)),
    );
  }

  return { element: button, update };
}
