/**
 * Minimal hash router (#/overview, #/doors, #/users, #/audit).
 * Unrecognized hashes always fall back to `fallback`, so raw URL hash values are never trusted.
 */

export function readHash() {
  return window.location.hash.replace(/^#\/?/, '').split('?')[0];
}

export function resolveRoute(validRoutes, fallback) {
  const current = readHash();
  return validRoutes.includes(current) ? current : fallback;
}

export function navigate(route) {
  const target = `#/${route}`;
  if (window.location.hash !== target) {
    window.location.hash = target;
  }
}

export function createHashRouter({ validRoutes, fallback, onChange }) {
  let currentRoute = resolveRoute(validRoutes, fallback);

  const handleHashChange = () => {
    const next = resolveRoute(validRoutes, fallback);
    if (next !== currentRoute) {
      currentRoute = next;
      window.scrollTo({ top: 0 });
      onChange?.(currentRoute);
    }
  };

  window.addEventListener('hashchange', handleHashChange);

  return {
    getRoute: () => currentRoute,
    navigate,
    destroy: () => window.removeEventListener('hashchange', handleHashChange),
  };
}
