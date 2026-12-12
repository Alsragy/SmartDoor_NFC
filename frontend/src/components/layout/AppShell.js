import { el } from '../../lib/dom.js';
import { createDevPanel } from '../simulation/DevPanel.js';
import { createOfflineBanner } from '../simulation/OfflineBanner.js';
import { createMobileNav, createSidebar } from './Sidebar.js';
import { createTopbar } from './Topbar.js';

export function createAppShell({ appRoot, state, route, simulationControls } = {}) {
  const sidebar = createSidebar({ route, state });
  const topbar = createTopbar({ state, simulationControls });
  const offlineBanner = createOfflineBanner({ state });
  const pageRoot = el('div', {
    id: 'page-root',
    style: 'display:flex;flex-direction:column;gap:1.5rem;',
  });
  const mobileNav = createMobileNav({ route });
  const devPanel = createDevPanel({ state, simulationControls });

  const shellEl = el(
    'div',
    { className: 'app-shell' },
    sidebar.root,
    el(
      'div',
      { className: 'app-main-wrap' },
      topbar.root,
      el('main', { className: 'app-main' }, offlineBanner.root, pageRoot),
    ),
    mobileNav.root,
    devPanel.root,
  );

  appRoot.replaceChildren(shellEl);

  return {
    pageRoot,
    updateRoute: (nextRoute) => {
      sidebar.updateRoute(nextRoute);
      mobileNav.updateRoute(nextRoute);
    },
    updateState: (nextState) => {
      sidebar.updateState(nextState);
      topbar.update(nextState);
      offlineBanner.update(nextState);
      devPanel.update(nextState);
    },
  };
}
