import { DASHBOARD_OPERATOR } from '../../config/constants.js';
import { cx } from '../../utils/cx.js';
import { formatNumber } from '../../utils/format.js';
import { createInternetToggle } from '../simulation/InternetToggle.js';
import { el } from '../ui/dom.js';
import { createIcon } from '../ui/Icon.js';

export function createTopbar({ controls, onToggleMenu }) {
  const initials = DASHBOARD_OPERATOR.name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2);

  const ledgerDot = el('span', { className: 'topbar__ledger-dot topbar__ledger-dot--online' });
  const networkEl = el('span', { className: 'topbar__ledger-network' });
  const blockEl = el('span', { className: 'topbar__ledger-block' });
  const pingEl = el('span', { className: 'topbar__ledger-ping' });

  const internetToggle = createInternetToggle({ controls });

  const element = el(
    'header',
    { className: 'topbar' },
    el(
      'div',
      { className: 'topbar__left' },
      el(
        'button',
        {
          type: 'button',
          className: 'topbar__menu-btn',
          'aria-label': 'Buka menu navigasi',
          onClick: onToggleMenu,
        },
        createIcon('menu', { size: 20 }),
      ),
      el(
        'div',
        { className: 'topbar__ledger-pill' },
        ledgerDot,
        networkEl,
        el('span', { className: 'topbar__ledger-sep' }, '•'),
        blockEl,
        el('span', { className: 'topbar__ledger-sep' }, '•'),
        pingEl,
      ),
      internetToggle.element,
    ),
    el(
      'div',
      { className: 'topbar__right' },
      el(
        'div',
        { className: 'topbar__operator-info' },
        el('p', { className: 'topbar__operator-name' }, DASHBOARD_OPERATOR.name),
        el('p', { className: 'topbar__operator-meta' }, `${DASHBOARD_OPERATOR.role} • ${DASHBOARD_OPERATOR.property}`),
      ),
      el('span', { className: 'topbar__avatar' }, initials),
    ),
  );

  function update(state) {
    const { internetOnline, ledger } = state;
    ledgerDot.className = cx('topbar__ledger-dot', internetOnline ? 'topbar__ledger-dot--online' : 'topbar__ledger-dot--offline');
    networkEl.textContent = ledger.network;
    blockEl.textContent = `#${formatNumber(ledger.blockNumber)}`;
    pingEl.textContent = internetOnline ? `Ping ${ledger.pingMs}ms` : 'RPC terputus';
    internetToggle.update(state);
  }

  return { element, update };
}
