import { cx } from '../../utils/cx.js';
import { el } from '../../lib/dom.js';
import { createIcon } from '../ui/Icon.js';

/** Tombol global "Simulasi Internet: ON/OFF". */
export function createInternetToggle({ state, simulationControls } = {}) {
  if (!simulationControls?.available) {
    return {
      root: el('span', { hidden: true }),
      update: () => {},
    };
  }

  let currentOnline = Boolean(state?.internetOnline);
  const iconWrap = el('span', { className: 'shrink-0', style: 'display:inline-flex;' });
  const statusEl = el('span', {}, currentOnline ? 'ON' : 'OFF');
  const badgeEl = el('span', { className: 'internet-toggle__badge', hidden: true });

  const root = el(
    'button',
    {
      type: 'button',
      role: 'switch',
      'aria-checked': currentOnline ? 'true' : 'false',
      className: cx('internet-toggle', currentOnline ? 'internet-toggle--online' : 'internet-toggle--offline'),
      onClick: () => simulationControls.setInternet(!currentOnline),
    },
    iconWrap,
    el('span', { className: 'internet-toggle__label' }, 'Simulasi Internet:'),
    statusEl,
    badgeEl,
  );

  const update = (nextState) => {
    if (!nextState) return;
    currentOnline = Boolean(nextState.internetOnline);
    root.setAttribute('aria-checked', currentOnline ? 'true' : 'false');
    root.className = cx('internet-toggle', currentOnline ? 'internet-toggle--online' : 'internet-toggle--offline');

    iconWrap.replaceChildren(createIcon({ name: currentOnline ? 'wifi' : 'wifi_off', size: 18 }));
    statusEl.textContent = currentOnline ? 'ON' : 'OFF';

    const queueLen = nextState.localQueue?.length ?? 0;
    const showBadge = !currentOnline && queueLen > 0;
    badgeEl.hidden = !showBadge;
    badgeEl.textContent = showBadge ? String(queueLen) : '';
  };

  if (state) update(state);
  else update({ internetOnline: true, localQueue: [] });

  return { root, update };
}
