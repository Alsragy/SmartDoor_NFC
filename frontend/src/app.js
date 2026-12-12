import { createAppShell } from './components/layout/AppShell.js';
import { createSimulationControls } from './components/simulation/simulationControls.js';
import { el, setChildren } from './components/ui/dom.js';
import { createToastManager } from './components/ui/ToastManager.js';
import { DEFAULT_ROUTE, ROUTES } from './config/navigation.js';
import { mountAuditLogPage } from './pages/AuditLogPage.js';
import { mountDoorControlPage } from './pages/DoorControlPage.js';
import { mountOverviewPage } from './pages/OverviewPage.js';
import { mountUsersPage } from './pages/UsersPage.js';
import { initDataSource } from './services/dataSource.js';

const PAGE_MOUNTERS = {
  overview: mountOverviewPage,
  doors: mountDoorControlPage,
  users: mountUsersPage,
  audit: mountAuditLogPage,
};

function resolveHashRoute() {
  const raw = window.location.hash.replace(/^#\/?/, '').split('?')[0];
  return ROUTES.includes(raw) ? raw : DEFAULT_ROUTE;
}

async function bootstrap() {
  const appRoot = document.getElementById('app-root');
  const modalRoot = document.getElementById('modal-root');
  const toastRoot = document.getElementById('toast-root');

  if (!appRoot || !modalRoot || !toastRoot) {
    throw new Error('Mount containers (#app-root, #modal-root, #toast-root) tidak lengkap.');
  }

  const toast = createToastManager(toastRoot);
  const { dataSource } = await initDataSource();

  dataSource.subscribeError?.((err) => {
    toast.notify({
      tone: 'critical',
      title: err.title ?? 'Koneksi Blockchain Bermasalah',
      message: err.message,
    });
  });

  const controls = createSimulationControls({ dataSource, notify: toast.notify });
  const shell = createAppShell({ controls });
  setChildren(appRoot, shell.element);

  const pageCtx = {
    dataSource,
    controls,
    notify: toast.notify,
    modalRoot,
  };

  let currentRoute = null;
  let activePage = null;

  function renderRoute(nextRoute) {
    if (nextRoute === currentRoute && activePage) return;
    activePage?.destroy?.();
    shell.pageSlot.textContent = '';

    currentRoute = nextRoute;
    shell.setRoute(currentRoute);

    const mount = PAGE_MOUNTERS[currentRoute] ?? PAGE_MOUNTERS[DEFAULT_ROUTE];
    activePage = mount(shell.pageSlot, pageCtx);
    const state = dataSource.getState();
    shell.update(state);
    activePage.update(state);
  }

  dataSource.subscribe(() => {
    const state = dataSource.getState();
    shell.update(state);
    activePage?.update(state);
  });

  window.addEventListener('hashchange', () => {
    renderRoute(resolveHashRoute());
    window.scrollTo({ top: 0 });
  });

  window.addEventListener('beforeunload', () => {
    activePage?.destroy?.();
    dataSource.stop();
  });

  renderRoute(resolveHashRoute());
  dataSource.start();
}

bootstrap().catch((error) => {
  const appRoot = document.getElementById('app-root');
  if (appRoot) {
    setChildren(
      appRoot,
      el(
        'div',
        { className: 'empty-state empty-state--panel', style: { margin: '2rem auto', maxWidth: '32rem' } },
        el('p', { className: 'headline-sm text-critical' }, 'Gagal memuat DormChain Dashboard'),
        el('p', { className: 'text-muted' }, error?.message ?? String(error)),
      ),
    );
  }
  console.error('[DormChain] Bootstrap error:', error);
});
