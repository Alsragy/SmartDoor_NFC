import { createDevPanel } from '../simulation/DevPanel.js';
import { createOfflineBanner } from '../simulation/OfflineBanner.js';
import { el } from '../ui/dom.js';
import { createSidebar } from './Sidebar.js';
import { createTopbar } from './Topbar.js';

/**
 * Kerangka aplikasi persistent yang di-mount ke `#app-root`.
 * Sidebar, Topbar, OfflineBanner, dan DevPanel di-update in-place;
 * konten halaman aktif di-mount ke `pageSlot`.
 */
export function createAppShell({ controls }) {
  const sidebar = createSidebar({
    onNavigate: () => sidebar.setDrawerOpen(false),
  });
  const topbar = createTopbar({
    controls,
    onToggleMenu: () => sidebar.toggleDrawer(),
  });
  const offlineBanner = createOfflineBanner();
  const devPanel = createDevPanel({ controls });

  const pageSlot = el('div', { id: 'page-root', style: { display: 'contents' } });

  const element = el(
    'div',
    { className: 'app-shell' },
    sidebar.backdrop,
    sidebar.sidebar,
    el(
      'div',
      { className: 'app-shell__content' },
      topbar.element,
      el('main', { className: 'app-shell__main' }, offlineBanner.element, pageSlot),
    ),
    sidebar.mobileNav,
    devPanel.element,
  );

  function setRoute(route) {
    sidebar.setRoute(route);
    sidebar.setDrawerOpen(false);
  }

  function update(state) {
    sidebar.update(state);
    topbar.update(state);
    offlineBanner.update(state);
    devPanel.update(state);
  }

  return { element, pageSlot, setRoute, update };
}
