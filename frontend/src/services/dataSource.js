import { BackendDataSource, DEFAULT_API_URL } from './BackendDataSource.js';
import { SimulationService } from './SimulationService.js';

export const DEFAULT_CONFIG = Object.freeze({
  dataSource: 'simulation',
  rpcUrl: 'http://127.0.0.1:8545',
  apiUrl: DEFAULT_API_URL,
});

const VALID_MODES = new Set(['simulation', 'hardhat', 'backend']);

function normalizeConfig(raw = {}) {
  const rawMode = String(raw?.dataSource ?? DEFAULT_CONFIG.dataSource)
    .trim()
    .toLowerCase();
  const dataSource = VALID_MODES.has(rawMode) ? rawMode : 'simulation';

  if (raw?.dataSource !== undefined && !VALID_MODES.has(rawMode)) {
    console.warn(`[DormChain] DATA_SOURCE="${rawMode}" belum tersedia, memakai simulasi.`);
  }

  const rpcUrl = String(raw?.rpcUrl || DEFAULT_CONFIG.rpcUrl)
    .trim()
    .replace(/\/+$/, '');
  const apiUrl = String(raw?.apiUrl || DEFAULT_CONFIG.apiUrl)
    .trim()
    .replace(/\/+$/, '');

  return { dataSource, rpcUrl, apiUrl };
}

/**
 * Muat konfigurasi runtime dari `GET /api/config` (disediakan oleh `frontend/server.js`).
 * Jika fetch gagal atau endpoint tidak tersedia, fallback aman ke `DEFAULT_CONFIG` (`simulation`).
 *
 * @param {Partial<{ dataSource: string, rpcUrl: string, apiUrl: string }>} [overrideConfig]
 * @returns {Promise<{ dataSource: 'simulation' | 'hardhat' | 'backend', rpcUrl: string, apiUrl: string }>}
 */
export async function loadConfig(overrideConfig) {
  let fetched = {};
  if (typeof fetch === 'function') {
    try {
      const response = await fetch('/api/config', { cache: 'no-store' });
      if (response.ok) {
        const json = await response.json();
        if (json && typeof json === 'object') {
          fetched = json;
        }
      }
    } catch {
      // Fallback aman ke DEFAULT_CONFIG bila endpoint /api/config belum tersedia.
    }
  }

  return normalizeConfig({
    ...DEFAULT_CONFIG,
    ...fetched,
    ...(overrideConfig && typeof overrideConfig === 'object' ? overrideConfig : {}),
  });
}

async function instantiateDataSource(config) {
  let instance;

  switch (config.dataSource) {
    case 'backend':
      instance = new BackendDataSource(config.apiUrl);
      break;
    case 'hardhat': {
      // Dynamic import agar mode simulation & backend tidak perlu memuat bundle ethers.js.
      const { HardhatDataSource } = await import('./HardhatDataSource.js');
      instance = new HardhatDataSource(config.rpcUrl);
      break;
    }
    case 'simulation':
    default:
      instance = new SimulationService();
      break;
  }

  instance.mode = config.dataSource;
  instance.config = config;
  return instance;
}

/**
 * Titik tunggal pemilihan sumber data secara asinkron (plug-and-play).
 *
 * - `backend`    : Dashboard terhubung ke Node.js Backend Gateway (`apiUrl`)
 *                  yang menjalankan simulasi MQTT, hashing SHA-256, dan
 *                  penandatanganan transaksi ke smart contract `DormChainAudit`.
 * - `hardhat`    : IoT disimulasikan di browser, ledger dicatat langsung ke RPC Hardhat (`rpcUrl`).
 * - `simulation` : Seluruh perangkat IoT & ledger berjalan in-memory tanpa Hardhat maupun backend.
 *
 * @param {Partial<{ dataSource: string, rpcUrl: string, apiUrl: string }>} [overrideConfig]
 * @returns {Promise<import('./contract.js').DataSource & { mode: string, config: { dataSource: string, rpcUrl: string, apiUrl: string } }>}
 */
export async function createDataSource(overrideConfig) {
  const config = await loadConfig(overrideConfig);
  return instantiateDataSource(config);
}

/**
 * Inisialisasi sumber data sekaligus mengembalikan objek `{ dataSource, config }`.
 *
 * @param {Partial<{ dataSource: string, rpcUrl: string, apiUrl: string }>} [overrideConfig]
 * @returns {Promise<{ dataSource: import('./contract.js').DataSource, config: { dataSource: 'simulation' | 'hardhat' | 'backend', rpcUrl: string, apiUrl: string } }>}
 */
export async function initDataSource(overrideConfig) {
  const config = await loadConfig(overrideConfig);
  const dataSource = await instantiateDataSource(config);
  return { dataSource, config };
}
