import { NAV_ITEMS } from '../../config/navigation.js';
import { cx } from '../../utils/cx.js';
import { formatNumber } from '../../utils/format.js';
import { el, setChildren } from '../../lib/dom.js';
import { createIcon } from '../ui/Icon.js';
import { createProgressBar } from '../ui/ProgressBar.js';

/**
 * Navigasi kiri: rail penuh 260px di desktop (xl), dock ikon di tablet (md),
 * disembunyikan di mobile (diganti MobileNav).
 */
export function createSidebar({ route, state } = {}) {
  const gatewayDot = el('span', { className: 'status-dot status-dot--md status-dot--success status-dot--pulse' });
  const gatewayText = el('span', { className: 'sidebar__gateway-text' });
  const gatewayBox = el('div', { className: 'sidebar__gateway' }, gatewayDot, gatewayText);

  const navLinks = new Map();
  const navEl = el(
    'nav',
    { 'aria-label': 'Navigasi utama', className: 'sidebar__nav' },
    NAV_ITEMS.map((item) => {
      const link = el(
        'a',
        {
          href: `#/${item.route}`,
          title: item.label,
          className: 'sidebar__link',
        },
        createIcon({ name: item.icon, size: 20 }),
        el('span', { className: 'sidebar__link-label' }, item.label),
      );
      navLinks.set(item.route, link);
      return link;
    }),
  );

  const syncPercentEl = el('span', { className: 'font-bold text-primary-light' }, '99.98%');
  const syncProgress = createProgressBar({
    value: 99.98,
    tone: 'success',
    label: 'Sinkronisasi smart contract',
  });
  const queueOrSyncSlot = el('span', { className: 'sidebar__sync-status' });
  const blockEl = el('span', { className: 'text-slate-400' }, 'Block #0');

  const root = el(
    'aside',
    { className: 'sidebar' },
    el(
      'div',
      { className: 'sidebar__top' },
      el(
        'div',
        { className: 'sidebar__brand' },
        el(
          'div',
          { className: 'sidebar__brand-row' },
          el('span', { className: 'sidebar__logo' }, createIcon({ name: 'hub', size: 22 })),
          el('span', { className: 'sidebar__title' }, 'DormChain'),
        ),
        el('span', { className: 'sidebar__subtitle' }, 'IOT • LEDGER V2.4'),
      ),
      gatewayBox,
      navEl,
    ),
    el(
      'div',
      { className: 'sidebar__sync' },
      el(
        'div',
        { className: 'sidebar__sync-row' },
        el(
          'span',
          { className: 'sidebar__sync-label' },
          createIcon({ name: 'lock', size: 16, className: 'text-secondary-light' }),
          'Smart Contract Sync',
        ),
        syncPercentEl,
      ),
      syncProgress.root,
      el('div', { className: 'sidebar__sync-meta' }, queueOrSyncSlot, blockEl),
    ),
  );

  const updateRoute = (nextRoute) => {
    for (const [itemRoute, link] of navLinks.entries()) {
      const active = itemRoute === nextRoute;
      link.classList.toggle('is-active', active);
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
  };

  const updateState = (nextState) => {
    if (!nextState) return;
    const { internetOnline, localQueue, ledger } = nextState;

    gatewayBox.title = internetOnline ? 'Gateway online' : 'Gateway luring';
    gatewayDot.className = cx(
      'status-dot status-dot--md',
      internetOnline ? 'status-dot--success status-dot--pulse' : 'status-dot--critical',
    );
    gatewayText.textContent = `ESP32 Mesh Gateway • ${internetOnline ? 'Online' : 'Luring'}`;

    syncPercentEl.className = cx('font-bold', internetOnline ? 'text-primary-light' : 'text-tertiary-light');
    syncPercentEl.textContent = internetOnline ? '99.98%' : 'Tertunda';
    syncProgress.update(internetOnline ? 99.98 : 62, internetOnline ? 'success' : 'warning');

    if (localQueue.length > 0) {
      queueOrSyncSlot.className = 'text-tertiary-light';
      queueOrSyncSlot.textContent = `Antrean lokal: ${localQueue.length}`;
    } else {
      queueOrSyncSlot.className = 'sidebar__sync-status';
      setChildren(
        queueOrSyncSlot,
        el('span', { className: 'status-dot status-dot--sm status-dot--info' }),
        'Synced',
      );
    }

    blockEl.textContent = `Block #${formatNumber(ledger.blockNumber)}`;
  };

  if (route) updateRoute(route);
  if (state) updateState(state);

  return { root, updateRoute, updateState };
}

export function createMobileNav({ route } = {}) {
  const linkMap = new Map();

  const root = el(
    'nav',
    { 'aria-label': 'Navigasi utama', className: 'mobile-nav' },
    NAV_ITEMS.map((item) => {
      const iconWrap = el('span', { style: 'display:inline-flex;' }, createIcon({ name: item.icon, size: 22 }));
      const link = el(
        'a',
        {
          href: `#/${item.route}`,
          className: 'mobile-nav__link',
        },
        iconWrap,
        item.shortLabel,
      );
      linkMap.set(item.route, { link, iconWrap, iconName: item.icon });
      return link;
    }),
  );

  const updateRoute = (nextRoute) => {
    for (const [itemRoute, entry] of linkMap.entries()) {
      const active = itemRoute === nextRoute;
      entry.link.classList.toggle('is-active', active);
      if (active) entry.link.setAttribute('aria-current', 'page');
      else entry.link.removeAttribute('aria-current');
      entry.iconWrap.replaceChildren(createIcon({ name: entry.iconName, size: 22, filled: active }));
    }
  };

  if (route) updateRoute(route);
  return { root, updateRoute };
}
