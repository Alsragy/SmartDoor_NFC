import { createAppShell } from './components/layout/AppShell.js';
import { initModalRoot } from './components/ui/Modal.js';
import { DEFAULT_ROUTE, ROUTES } from './config/navigation.js';
import { createHashRouter, resolveRoute } from './lib/router.js';
import { createSimulationControls } from './lib/simulationControls.js';
import { initToast, notify } from './lib/toast.js';
import * as auditLogPageMod from './pages/AuditLogPage.js';
import * as doorControlPageMod from './pages/DoorControlPage.js';
import * as overviewPageMod from './pages/OverviewPage.js';
import * as usersPageMod from './pages/UsersPage.js';
import { initDataSource } from './services/dataSource.js';

const PAGES = {
  overview: overviewPageMod,
  doors: doorControlPageMod,
  users: usersPageMod,
  audit: auditLogPageMod,
};

function mountPageModule(mod, container, ctx) {
  if (typeof mod?.mount === 'function') return mod.mount(container, ctx);
  if (typeof mod?.default === 'function') return mod.default(container, ctx);
  if (typeof mod?.default?.mount === 'function') return mod.default.mount(container, ctx);

  const exported = Object.values(mod ?? {}).find((v) => typeof v === 'function' || typeof v?.mount === 'function');
  if (typeof exported === 'function') return exported(container, ctx);
  if (typeof exported?.mount === 'function') return exported.mount(container, ctx);
  throw new Error('Page module tidak mengekspor mount(container, ctx).');
}

async function bootstrap() {
  const appRoot = document.getElementById('app-root');
  const modalRoot = document.getElementById('modal-root');
  const toastRoot = document.getElementById('toast-root');

  initToast(toastRoot);
  initModalRoot(modalRoot);

  const dataSource = await initDataSource();
  const simulationControls = createSimulationControls(dataSource);
  const initialRoute = resolveRoute(ROUTES, DEFAULT_ROUTE);
  const initialState = dataSource.getState();

  const shell = createAppShell({
    appRoot,
    state: initialState,
    route: initialRoute,
    simulationControls,
  });

  let activePage = null;

  const mountRoute = (nextRoute) => {
    shell.updateRoute(nextRoute);
    activePage?.unmount?.();
    shell.pageRoot.replaceChildren();

    const pageMod = PAGES[nextRoute] ?? PAGES[DEFAULT_ROUTE];
    activePage = mountPageModule(pageMod, shell.pageRoot, {
      dataSource,
      state: dataSource.getState(),
      route: nextRoute,
      notify,
    });
  };

  const router = createHashRouter({
    validRoutes: ROUTES,
    fallback: DEFAULT_ROUTE,
    onChange: mountRoute,
  });

  const unsubError = dataSource.subscribeError?.((err) => {
    notify({
      tone: 'critical',
      title: err.title ?? 'Koneksi Blockchain Bermasalah',
      message: err.message,
    });
  });

  const unsubState = dataSource.subscribe(() => {
    const nextState = dataSource.getState();
    shell.updateState(nextState);
    activePage?.update?.(nextState);
  });

  dataSource.start();
  mountRoute(initialRoute);

  window.addEventListener('beforeunload', () => {
    activePage?.unmount?.();
    router.destroy();
    unsubError?.();
    unsubState?.();
    dataSource.stop();
  });
}

bootstrap().catch((error) => {
  console.error('[DormChain] Gagal inisialisasi aplikasi:', error);
  notify({
    tone: 'critical',
    title: 'Gagal memuat aplikasi',
    message: error?.message ?? 'Terjadi kesalahan saat inisialisasi.',
  });
});
