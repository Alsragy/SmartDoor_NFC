import { HardhatDataSource } from './HardhatDataSource';
import { SimulationService } from './SimulationService';

/**
 * Titik tunggal pemilihan sumber data (plug-and-play).
 *
 * - `hardhat`    : IoT disimulasikan, ledger dicatat & dibaca dari smart contract
 *                  `DormChainAudit` di node Hardhat lokal (`VITE_RPC_URL`).
 * - `simulation` : Seluruh perangkat IoT & ledger berjalan in-memory tanpa Hardhat.
 *
 * @returns {import('./contract').DataSource}
 */
export function createDataSource() {
  const mode = (import.meta.env.VITE_DATA_SOURCE ?? 'simulation').trim().toLowerCase();

  switch (mode) {
    case 'hardhat':
      return new HardhatDataSource();
    case 'simulation':
      return new SimulationService();
    default:
      console.warn(`[DormChain] VITE_DATA_SOURCE="${mode}" belum tersedia, memakai simulasi.`);
      return new SimulationService();
  }
}
