import { NAV_ITEMS } from '../../config/navigation.js';
import { cx } from '../../utils/cx.js';
import { formatNumber } from '../../utils/format.js';
import { el, setChildren } from '../ui/dom.js';
import { createIcon } from '../ui/Icon.js';
import { createProgressBar } from '../ui/ProgressBar.js';

/**
 * Navigasi kiri (desktop rail 260px, tablet dock ikon, mobile slide-over drawer)
 * + MobileNav bottom bar.
 */
export function createSidebar({ onNavigate } = {}) {
  const navLinks = new Map();
  const mobileLinks = new Map();

  const gatewayDot = el('span', { className: 'sidebar__gateway-dot sidebar__gateway-dot--online' });
  const gatewayText = el('span', { className: 'sidebar__gateway-text' }, 'ESP32 Mesh Gateway • Online');
  const gatewayBox = el('div', { className: 'sidebar__gateway', title: 'Gateway online' }, gatewayDot, gatewayText);

  const navEl = el(
    'nav',
    { 'aria-label': 'Navigasi utama', className: 'sidebar__nav' },
    NAV_ITEMS.map((item) => {
      const link = el(
        'a',
        {
          href: `#/${item.route}`,
          title: item.label,
          className: 'sidebar__nav-link',
          onClick: () => onNavigate?.(),
        },
        createIcon(item.icon, { size: 20 }),
        el('span', { className: 'sidebar__nav-label' }, item.label),
      );
      navLinks.set(item.route, link);
      return link;
    }),
  );

  const syncValue = el('span', { className: 'sidebar__sync-value sidebar__sync-value--online' }, '99.98%');
  const syncProgressSlot = el('div');
  const syncStatusSlot = el('span');
  const syncBlockEl = el('span', { className: 'sidebar__sync-block' }, 'Block #0');

  const syncCard = el(
    'div',
    { className: 'sidebar__sync-card' },
    el(
      'div',
      { className: 'sidebar__sync-row' },
      el('span', { className: 'sidebar__sync-label' }, createIcon('lock', { size: 16, className: 'text-secondary' }), 'Smart Contract Sync'),
      syncValue,
    ),
    syncProgressSlot,
    el('div', { className: 'sidebar__sync-meta' }, syncStatusSlot, syncBlockEl),
  );

  const backdrop = el('div', {
    className: 'sidebar-backdrop',
    onClick: () => setDrawerOpen(false),
  });

  const sidebar = el(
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
          { className: 'sidebar__logo-row' },
          el('span', { className: 'sidebar__logo-mark' }, createIcon('hub', { size: 22 })),
          el('span', { className: 'sidebar__brand-name' }, 'DormChain'),
        ),
        el('span', { className: 'sidebar__version' }, 'IOT • LEDGER V2.4'),
      ),
      gatewayBox,
      navEl,
    ),
    syncCard,
  );

  const mobileNav = el(
    'nav',
    { 'aria-label': 'Navigasi utama', className: 'mobile-nav' },
    NAV_ITEMS.map((item) => {
      const iconWrap = el('span');
      const link = el(
        'a',
        { href: `#/${item.route}`, className: 'mobile-nav__link' },
        iconWrap,
        item.shortLabel,
      );
      mobileLinks.set(item.route, { link, iconWrap, icon: item.icon });
      return link;
    }),
  );

  let drawerOpen = false;
  function setDrawerOpen(next) {
    drawerOpen = Boolean(next);
    sidebar.classList.toggle('sidebar--open', drawerOpen);
    backdrop.classList.toggle('sidebar-backdrop--open', drawerOpen);
  }

  function setRoute(route) {
    for (const [r, link] of navLinks.entries()) {
      const active = r === route;
      link.classList.toggle('sidebar__nav-link--active', active);
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    for (const [r, entry] of mobileLinks.entries()) {
      const active = r === route;
      entry.link.classList.toggle('mobile-nav__link--active', active);
      if (active) entry.link.setAttribute('aria-current', 'page');
      else entry.link.removeAttribute('aria-current');
      setChildren(entry.iconWrap, createIcon(entry.icon, { size: 22, filled: active }));
    }
  }

  function update(state) {
    const { internetOnline, localQueue, ledger } = state;
    gatewayBox.title = internetOnline ? 'Gateway online' : 'Gateway luring';
    gatewayDot.className = cx('sidebar__gateway-dot', internetOnline ? 'sidebar__gateway-dot--online' : 'sidebar__gateway-dot--offline');
    gatewayText.textContent = `ESP32 Mesh Gateway • ${internetOnline ? 'Online' : 'Luring'}`;

    syncValue.textContent = internetOnline ? '99.98%' : 'Tertunda';
    syncValue.className = cx('sidebar__sync-value', internetOnline ? 'sidebar__sync-value--online' : 'sidebar__sync-value--offline');

    setChildren(
      syncProgressSlot,
      createProgressBar({
        value: internetOnline ? 99.98 : 62,
        tone: internetOnline ? 'success' : 'warning',
        label: 'Sinkronisasi smart contract',
      }),
    );

    if (localQueue.length > 0) {
      syncStatusSlot.className = 'sidebar__sync-queue';
      syncStatusSlot.textContent = `Antrean lokal: ${localQueue.length}`;
    } else {
      syncStatusSlot.className = 'sidebar__sync-status';
      setChildren(syncStatusSlot, el('span', { className: 'sidebar__sync-dot' }), 'Synced');
    }

    syncBlockEl.textContent = `Block #${formatNumber(ledger.blockNumber)}`;
  }

  return {
    backdrop,
    sidebar,
    mobileNav,
    setRoute,
    setDrawerOpen,
    toggleDrawer: () => setDrawerOpen(!drawerOpen),
    update,
  };
}
