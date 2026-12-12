export const DEFAULT_CONFIG = Object.freeze({
  dataSource: 'backend',
  apiUrl: 'http://127.0.0.1:4000',
  rpcUrl: 'http://127.0.0.1:8545',
});

let cachedConfig = { ...DEFAULT_CONFIG };
let initialized = false;
let pendingPromise = null;

function normalizeConfig(raw = {}) {
  const dataSource =
    typeof raw.dataSource === 'string' && raw.dataSource.trim()
      ? raw.dataSource.trim().toLowerCase()
      : DEFAULT_CONFIG.dataSource;

  const apiUrl =
    typeof raw.apiUrl === 'string' && raw.apiUrl.trim()
      ? raw.apiUrl.trim().replace(/\/+$/, '')
      : DEFAULT_CONFIG.apiUrl;

  const rpcUrl =
    typeof raw.rpcUrl === 'string' && raw.rpcUrl.trim()
      ? raw.rpcUrl.trim().replace(/\/+$/, '')
      : DEFAULT_CONFIG.rpcUrl;

  return Object.freeze({ dataSource, apiUrl, rpcUrl });
}

/**
 * Ambil konfigurasi runtime dari `/api/config` (dikelola oleh `frontend/server.js`).
 * Aman dipanggil berulang kali; hasil di-cache kecuali `force = true`.
 *
 * @param {{ force?: boolean }} [options]
 * @returns {Promise<{ dataSource: string, apiUrl: string, rpcUrl: string }>}
 */
export async function initConfig({ force = false } = {}) {
  if (initialized && !force) return cachedConfig;
  if (pendingPromise && !force) return pendingPromise;

  pendingPromise = (async () => {
    if (typeof fetch !== 'function' || typeof window === 'undefined') {
      cachedConfig = normalizeConfig(DEFAULT_CONFIG);
      initialized = true;
      return cachedConfig;
    }

    try {
      const response = await fetch('/api/config', { cache: 'no-store' });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = await response.json();
      cachedConfig = normalizeConfig(data);
    } catch (error) {
      console.warn('[DormChain] Gagal memuat /api/config, memakai konfigurasi default:', error);
      cachedConfig = normalizeConfig(DEFAULT_CONFIG);
    }

    initialized = true;
    return cachedConfig;
  })();

  try {
    return await pendingPromise;
  } finally {
    pendingPromise = null;
  }
}

/**
 * Ambil snapshot konfigurasi runtime saat ini.
 * Panggil `await initConfig()` terlebih dahulu saat startup aplikasi.
 */
export function getConfig() {
  return cachedConfig;
}

/** Timpa konfigurasi runtime (berguna untuk pengujian unit/integrasi). */
export function setConfig(partial) {
  cachedConfig = normalizeConfig({ ...cachedConfig, ...partial });
  initialized = true;
  return cachedConfig;
}
