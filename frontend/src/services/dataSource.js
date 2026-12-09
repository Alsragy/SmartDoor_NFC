import { BackendDataSource } from './BackendDataSource';
import { HardhatDataSource } from './HardhatDataSource';
import { SimulationService } from './SimulationService';

/**
 * Titik tunggal pemilihan sumber data (plug-and-play).
 *
 * - `backend`    : Direkomendasikan. Dashboard terhubung ke Node.js Backend Gateway
 *                  (`VITE_API_URL`) yang menjalankan simulasi MQTT, hashing SHA-256,
 *                  dan penandatanganan transaksi ke smart contract `DormChainAudit`.
 * - `hardhat`    : IoT disimulasikan di browser, ledger dicatat langsung ke RPC Hardhat (`VITE_RPC_URL`).
 * - `simulation` : Seluruh perangkat IoT & ledger berjalan in-memory tanpa Hardhat maupun backend.
 *
 * @returns {import('./contract').DataSource}
 */
export function createDataSource() {
  const mode = (import.meta.env.VITE_DATA_SOURCE ?? 'backend').trim().toLowerCase();

  switch (mode) {
    case 'backend':
      return new BackendDataSource();
    case 'hardhat':
      return new HardhatDataSource();
    case 'simulation':
      return new SimulationService();
    default:
      console.warn(`[DormChain] VITE_DATA_SOURCE="${mode}" belum tersedia, memakai simulasi.`);
      return new SimulationService();
  }
}
