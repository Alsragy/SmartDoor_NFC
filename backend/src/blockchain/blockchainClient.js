import fs from 'node:fs';
import { Contract, JsonRpcProvider, Wallet } from 'ethers';
import { ServiceError } from '../utils/errors.js';

/**
 * Klien Blockchain Hardhat untuk Backend IoT Gateway DormChain.
 *
 * Seluruh transaksi tulis (`recordAccess`, `recordOfflineBatch`, `registerCredentialHash`,
 * `revokeCredentialHash`) ditandatangani di sisi server Node.js ini — bukan di browser —
 * memakai `GATEWAY_PRIVATE_KEY` (Wallet) atau akun dev #0 bawaan Hardhat (`provider.getSigner(0)`).
 */
export function createBlockchainClient({ rpcUrl, artifactPaths, gatewayPrivateKey = '' }) {
  const provider = new JsonRpcProvider(rpcUrl);
  provider.pollingInterval = 4000;

  let writeQueue = Promise.resolve();
  let cachedSignerAddress = null;

  function loadArtifact() {
    for (const filePath of artifactPaths) {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed?.address && Array.isArray(parsed?.abi)) {
          return { ...parsed, sourcePath: filePath };
        }
      }
    }
    throw new ServiceError(
      'OFFLINE',
      'Artifact kontrak DormChainAudit belum ditemukan. Jalankan "npx hardhat run scripts/deploy.js --network localhost" di folder blockchain/.',
    );
  }

  async function assertContractDeployed() {
    const artifact = loadArtifact();
    let code;
    try {
      code = await provider.getCode(artifact.address);
    } catch (error) {
      throw wrapRpcError(error, 'Menghubungi node Hardhat', rpcUrl);
    }

    if (!code || code === '0x') {
      throw new ServiceError(
        'OFFLINE',
        `Kontrak DormChainAudit belum ter-deploy di ${artifact.address}. Jalankan "npx hardhat run scripts/deploy.js --network localhost".`,
      );
    }
    return artifact;
  }

  async function getSigner() {
    if (gatewayPrivateKey) {
      const wallet = new Wallet(gatewayPrivateKey, provider);
      cachedSignerAddress = wallet.address;
      return wallet;
    }
    const signer = await provider.getSigner(0);
    cachedSignerAddress = await signer.getAddress();
    return signer;
  }

  async function getReadContract() {
    const artifact = await assertContractDeployed();
    return new Contract(artifact.address, artifact.abi, provider);
  }

  async function getWriteContract() {
    const artifact = await assertContractDeployed();
    try {
      const signer = await getSigner();
      return new Contract(artifact.address, artifact.abi, signer);
    } catch (error) {
      throw wrapRpcError(error, 'Menyiapkan Gateway Signer Hardhat', rpcUrl);
    }
  }

  /** Antrean FIFO agar nonce transaksi gateway tidak bertabrakan saat traffic MQTT padat. */
  function enqueueWrite(task) {
    const next = writeQueue.then(task, task);
    writeQueue = next.catch(() => {});
    return next;
  }

  async function ping() {
    const startedAt = Date.now();
    try {
      const artifact = await assertContractDeployed();
      const [network, blockNumber] = await Promise.all([
        provider.getNetwork(),
        provider.getBlockNumber(),
      ]);
      if (!cachedSignerAddress) {
        try {
          await getSigner();
        } catch {
          // Abaikan jika signer belum bisa diambil saat ping
        }
      }
      return {
        chainId: Number(network.chainId),
        blockNumber: Number(blockNumber),
        contractAddress: artifact.address,
        signerAddress: cachedSignerAddress,
        pingMs: Math.max(1, Date.now() - startedAt),
      };
    } catch (error) {
      throw wrapRpcError(error, 'Cek koneksi node Hardhat', rpcUrl);
    }
  }

  function destroy() {
    provider.destroy();
  }

  return {
    rpcUrl,
    provider,
    loadArtifact,
    getReadContract,
    getWriteContract,
    enqueueWrite,
    ping,
    destroy,
  };
}

export function wrapRpcError(error, action = 'Operasi blockchain', rpcUrl = 'http://127.0.0.1:8545') {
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
