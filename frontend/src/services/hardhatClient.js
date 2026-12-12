import { ethers } from '/vendor/ethers.js';
import { DEFAULT_CONFIG, getConfig } from '../config/runtime.js';
import { ServiceError } from './contract.js';

const { Contract, JsonRpcProvider } = ethers;

export const DEFAULT_RPC_URL = DEFAULT_CONFIG.rpcUrl;
const ARTIFACT_URL = '/src/blockchain/dormChainArtifact.json';

let artifactCache = null;

function validateArtifact(artifact) {
  if (!artifact?.address || !Array.isArray(artifact?.abi) || artifact.abi.length === 0) {
    throw new ServiceError(
      'OFFLINE',
      'Artifact kontrak belum tersedia atau tidak lengkap. Jalankan: npx hardhat run scripts/deploy.js --network localhost',
    );
  }
  return artifact;
}

/**
 * Memuat artifact kontrak secara dinamis via fetch agar aplikasi tetap bisa
 * berjalan walau kontrak Hardhat belum di-deploy.
 */
export async function loadArtifact({ force = false } = {}) {
  if (artifactCache && !force) return artifactCache;

  if (typeof fetch !== 'function') {
    throw new ServiceError('OFFLINE', 'Fetch API tidak tersedia untuk memuat artifact kontrak.');
  }

  let response;
  try {
    response = await fetch(ARTIFACT_URL, { cache: 'no-store' });
  } catch {
    throw new ServiceError(
      'OFFLINE',
      `Gagal memuat ${ARTIFACT_URL}. Pastikan server frontend berjalan.`,
    );
  }

  if (!response.ok) {
    throw new ServiceError(
      'OFFLINE',
      `Artifact kontrak belum tersedia (HTTP ${response.status}). Jalankan skrip deploy Hardhat terlebih dahulu: npx hardhat run scripts/deploy.js --network localhost`,
    );
  }

  let parsed;
  try {
    parsed = await response.json();
  } catch {
    throw new ServiceError(
      'OFFLINE',
      'Format artifact kontrak (dormChainArtifact.json) tidak valid.',
    );
  }

  artifactCache = validateArtifact(parsed);
  return artifactCache;
}

export function getCachedArtifact() {
  return artifactCache;
}

/**
 * CATATAN KEAMANAN & ARSITEKTUR (PENTING):
 * Penggunaan `JsonRpcProvider` dan akun signer bawaan node lokal Hardhat (`provider.getSigner(0)`)
 * pada modul ini KHUSUS ditujukan untuk simulasi & pengembangan lokal Hardhat (chainId 31337).
 *
 * Pada lingkungan produksi (Mainnet / Layer-2), frontend TIDAK BOLEH menandatangani transaksi
 * secara langsung menggunakan akun RPC terbuka atau menyimpan private key di browser. Seluruh
 * transaksi tulis (`recordAccess`, `recordOfflineBatch`, `registerCredentialHash`,
 * `revokeCredentialHash`) wajib ditandatangani oleh layanan Backend IoT Gateway resmi yang
 * terotentikasi (ESP32 -> MQTT over TLS -> Backend Gateway Signer -> Smart Contract).
 */
export function createHardhatClient(rpcUrl) {
  const resolvedRpcUrl = rpcUrl || getConfig().rpcUrl || DEFAULT_RPC_URL;
  const provider = new JsonRpcProvider(resolvedRpcUrl);
  // Matikan polling agresif bawaan agar konsol tidak banjir log saat node lokal belum dinyalakan.
  provider.pollingInterval = 4000;

  let writeQueue = Promise.resolve();

  function getArtifact() {
    return loadArtifact();
  }

  async function assertContractDeployed() {
    const artifact = await loadArtifact();
    let code;
    try {
      code = await provider.getCode(artifact.address);
    } catch (error) {
      throw wrapRpcError(error, 'Menghubungi node Hardhat', resolvedRpcUrl);
    }
    if (!code || code === '0x') {
      throw new ServiceError(
        'OFFLINE',
        `Kontrak DormChainAudit belum ter-deploy di ${artifact.address} (${resolvedRpcUrl}). Jalankan: npx hardhat run scripts/deploy.js --network localhost`,
      );
    }
    return artifact;
  }

  async function ping() {
    const start = performance.now();
    try {
      const artifact = await assertContractDeployed();
      const [blockNumber, network] = await Promise.all([
        provider.getBlockNumber(),
        provider.getNetwork(),
      ]);
      const pingMs = Math.max(1, Math.round(performance.now() - start));
      return {
        blockNumber: Number(blockNumber),
        chainId: Number(network.chainId),
        contractAddress: artifact.address,
        pingMs,
      };
    } catch (error) {
      throw wrapRpcError(error, 'Memeriksa koneksi RPC Hardhat', resolvedRpcUrl);
    }
  }

  async function getReadContract() {
    const artifact = await assertContractDeployed();
    return new Contract(artifact.address, artifact.abi, provider);
  }

  async function getWriteContract() {
    const artifact = await assertContractDeployed();
    try {
      // Khusus simulasi development Hardhat lokal: memakai akun #0 unlocked dari `npx hardhat node`.
      // Di produksi, penandatanganan wajib dilakukan di sisi server/backend gateway.
      const signer = await provider.getSigner(0);
      return new Contract(artifact.address, artifact.abi, signer);
    } catch (error) {
      throw wrapRpcError(error, 'Mengambil signer lokal Hardhat', resolvedRpcUrl);
    }
  }

  /**
   * Antrekan transaksi tulis secara berurutan (FIFO) agar nonce akun lokal Hardhat
   * tidak pernah bentrok ketika beberapa event terjadi berdekatan.
   */
  function enqueueWrite(task) {
    const run = writeQueue.then(task, task);
    writeQueue = run.catch(() => undefined);
    return run;
  }

  function destroy() {
    try {
      provider.destroy();
    } catch {
      // Abaikan error pembersihan koneksi saat unmount.
    }
  }

  return {
    rpcUrl: resolvedRpcUrl,
    provider,
    loadArtifact,
    getArtifact,
    getCachedArtifact,
    ping,
    getReadContract,
    getWriteContract,
    enqueueWrite,
    destroy,
  };
}

/** Konversi string SHA-256 hex (64 karakter) menjadi format bytes32 EVM (`0x` + 64 hex). */
export function toBytes32Hash(sha256HexString) {
  const clean = String(sha256HexString ?? '')
    .trim()
    .replace(/^0x/i, '')
    .toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(clean)) {
    throw new ServiceError('INVALID', 'Format hash SHA-256 tidak valid (harus 32 byte / 64 karakter hex).');
  }
  return `0x${clean}`;
}

/**
 * Terjemahkan error teknis Ethers.js / jaringan menjadi `ServiceError` yang bersih
 * untuk ditampilkan sebagai toast atau pesan dialog di UI tanpa membuat aplikasi crash.
 */
export function wrapRpcError(
  error,
  action = 'Operasi blockchain',
  rpcUrl = getConfig().rpcUrl || DEFAULT_RPC_URL,
) {
  if (error instanceof ServiceError) return error;

  const rawMessage = String(error?.shortMessage || error?.reason || error?.message || '');
  const code = String(error?.code || '');

  const isConnectionFailure =
    code === 'NETWORK_ERROR' ||
    code === 'SERVER_ERROR' ||
    code === 'TIMEOUT' ||
    /failed to fetch|fetch failed|networkerror|econnrefused|could not coalesce|missing response/i.test(
      rawMessage,
    );

  if (isConnectionFailure) {
    return new ServiceError(
      'OFFLINE',
      `${action} gagal: Node Hardhat di ${rpcUrl} tidak dapat dijangkau. Pastikan "npx hardhat node" sedang berjalan.`,
    );
  }

  const errorName = error?.revert?.name;
  if (errorName === 'NotAuthorized' || errorName === 'NotOwner') {
    return new ServiceError(
      'INVALID',
      `${action} ditolak smart contract: akun gateway tidak memiliki otorisasi (${errorName}).`,
    );
  }

  if (code === 'CALL_EXCEPTION' || errorName) {
    return new ServiceError(
      'INVALID',
      `${action} ditolak oleh smart contract${errorName ? ` (${errorName})` : ''}.`,
    );
  }

  return new ServiceError(
    'OFFLINE',
    `${action} gagal diproses oleh RPC Hardhat: ${rawMessage || 'Kesalahan tidak dikenal.'}`,
  );
}
