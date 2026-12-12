import { getConfig, initConfig, setConfig } from '../config/runtime.js';
import { BackendDataSource } from './BackendDataSource.js';
import { HardhatDataSource } from './HardhatDataSource.js';
import { SimulationService } from './SimulationService.js';

export { getConfig, initConfig, setConfig };

/**
 * Inisialisasi konfigurasi runtime dari `/api/config` lalu buat instance DataSource.
 * Gunakan fungsi ini saat startup aplikasi di browser (`app.js`).
 *
 * @param {{ mode?: string, apiUrl?: string, rpcUrl?: string, forceConfig?: boolean }} [options]
 * @returns {Promise<import('./contract.js').DataSource>}
 */
export async function initDataSource(options = {}) {
  await initConfig({ force: Boolean(options.forceConfig) });
  return createDataSource(options);
}

/**
 * Titik tunggal pemilihan sumber data (plug-and-play).
 *
 * - `backend`    : Direkomendasikan. Dashboard terhubung ke Node.js Backend Gateway
 *                  (`apiUrl`) yang menjalankan simulasi MQTT, hashing SHA-256,
 *                  dan penandatanganan transaksi ke smart contract `DormChainAudit`.
 * - `hardhat`    : IoT disimulasikan di browser, ledger dicatat langsung ke RPC Hardhat (`rpcUrl`).
 * - `simulation` : Seluruh perangkat IoT & ledger berjalan in-memory tanpa Hardhat maupun backend.
 *
 * @param {{ mode?: string, apiUrl?: string, rpcUrl?: string }} [options]
 * @returns {import('./contract.js').DataSource}
 */
export function createDataSource(options = {}) {
  const config = getConfig();
  const mode = (options.mode ?? config.dataSource ?? 'backend').trim().toLowerCase();

  switch (mode) {
    case 'backend':
      return new BackendDataSource(options.apiUrl ?? config.apiUrl);
    case 'hardhat':
      return new HardhatDataSource(options.rpcUrl ?? config.rpcUrl);
    case 'simulation':
      return new SimulationService();
    default:
      console.warn(`[DormChain] DATA_SOURCE="${mode}" belum tersedia, memakai simulasi.`);
      return new SimulationService();
  }
}
