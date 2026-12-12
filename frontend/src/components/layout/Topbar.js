import { DASHBOARD_OPERATOR } from '../../config/constants.js';
import { cx } from '../../utils/cx.js';
import { formatNumber } from '../../utils/format.js';
import { el } from '../../lib/dom.js';
import { createInternetToggle } from '../simulation/InternetToggle.js';

export function createTopbar({ state, simulationControls } = {}) {
  const initials = DASHBOARD_OPERATOR.name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2);

  const statusDot = el('span', { className: 'status-dot status-dot--md status-dot--success status-dot--pulse' });
  const networkEl = el('span', { className: 'font-bold text-slate-200' }, '');
  const blockEl = el('span', { className: 'text-secondary-light' }, '#0');
  const pingEl = el('span', { className: 'text-slate-400' }, '');

  const internetToggle = createInternetToggle({ state, simulationControls });

  const root = el(
    'header',
    { className: 'topbar' },
    el(
      'div',
      { className: 'topbar__left' },
      el(
        'div',
        { className: 'topbar__ledger-pill' },
        statusDot,
        networkEl,
        el('span', { className: 'text-slate-600' }, '•'),
        blockEl,
        el('span', { className: 'text-slate-600' }, '•'),
        pingEl,
      ),
      internetToggle.root,
    ),
    el(
      'div',
      { className: 'topbar__operator' },
      el(
        'div',
        { className: 'topbar__operator-info' },
        el('p', { className: 'topbar__operator-name' }, DASHBOARD_OPERATOR.name),
        el('p', { className: 'topbar__operator-meta' }, `${DASHBOARD_OPERATOR.role} • ${DASHBOARD_OPERATOR.property}`),
      ),
      el('span', { className: 'topbar__avatar' }, initials),
    ),
  );

  const update = (nextState) => {
    if (!nextState) return;
    const { internetOnline, ledger } = nextState;
    statusDot.className = cx(
      'status-dot status-dot--md',
      internetOnline ? 'status-dot--success status-dot--pulse' : 'status-dot--critical',
    );
    networkEl.textContent = ledger.network;
    blockEl.textContent = `#${formatNumber(ledger.blockNumber)}`;
    pingEl.textContent = internetOnline ? `Ping ${ledger.pingMs}ms` : 'RPC terputus';
    internetToggle.update(nextState);
  };

  if (state) update(state);
  return { root, update };
}
