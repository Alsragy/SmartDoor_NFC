import {
  AUTO_RELOCK_MS,
  AUTO_TRAFFIC_INTERVAL_MS,
  DASHBOARD_OPERATOR,
  ROLES,
  ROLE_VALUES,
} from '../config/constants.js';
import { generateCardUid, generateId, sha256Hex } from '../utils/ids.js';
import { sanitizeDate, sanitizeEnum, sanitizeName, sanitizePhone } from '../utils/sanitize.js';
import { ServiceError } from './contract.js';
import { createHardhatClient, DEFAULT_RPC_URL, toBytes32Hash, wrapRpcError } from './hardhatClient.js';
import { createSeedState } from './mockData.js';
import { sendToTerminal } from './SimulationService.js';

const randomBetween = (min, max) => min + Math.random() * (max - min);
const pick = (items) => items[Math.floor(Math.random() * items.length)];
const shortHash = (hash) => `${String(hash).slice(0, 10)}...`;

const DIRECTION_LABEL = { in: 'MASUK', out: 'KELUAR' };
const DIRECTION_TO_ENUM = { in: 0, out: 1 };
const ENUM_TO_DIRECTION = ['in', 'out'];
const SYNC_MODE_ENUM = { REALTIME: 0, OFFLINE_SYNC: 1 };

const MAX_BATCH_SIZE = 50;
const PAGE_READ_LIMIT = 100;
const HEALTH_POLL_MS = 5000;
const ERROR_TOAST_COOLDOWN_MS = 6000;
const HARDHAT_NETWORK_LABEL = 'Hardhat Localhost (31337)';

function normalizeTimestampMs(raw) {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return Date.now();
  return num < 1_000_000_000_000 ? num * 1000 : num;
}

function createInitialHardhatState() {
  const seed = createSeedState();
  return {
    ...seed,
    ledger: {
      network: HARDHAT_NETWORK_LABEL,
      blockNumber: 0,
      contractAddress: '0x0000000000000000000000000000000000000000',
      pingMs: 0,
      lastFlush: null,
    },
    // Riwayat akses diisi dari smart contract DormChainAudit asli di Hardhat lokal.
    auditLog: [],
    localQueue: [],
  };
}

/**
 * Adapter hybrid IoT Simulasi + Smart Contract Hardhat Lokal (EVM).
 *
 * - Sisi perangkat keras IoT (24 pintu ESP32, baterai UPS, reader NFC 30 detik,
 *   saklar Internet ON/OFF, dan antrean store-and-forward) tetap disimulasikan.
 * - Sisi ledger blockchain (pencatatan akses real-time, sinkronisasi batch luring,
 *   registrasi/pencabutan hash kartu NFC, serta pembacaan riwayat log) dieksekusi
 *   langsung pada smart contract `DormChainAudit` di jaringan Hardhat lokal.
 *
 * @implements {import('./contract.js').DataSource}
 */
export class HardhatDataSource {
  capabilities = Object.freeze({ simulation: true });

  #state;
  #client;
  #listeners = new Set();
  #errorListeners = new Set();
  #timers = new Set();
  #pendingTap = null;
  #running = false;
  #rpcReady = false;
  #syncingBatch = false;
  #healthInterval = null;
  #lastErrorToastAt = 0;
  #methodByChainId = new Map();

  constructor(rpcUrl = DEFAULT_RPC_URL) {
    this.#state = createInitialHardhatState();
    this.#client = createHardhatClient(rpcUrl || DEFAULT_RPC_URL);
  }

  // ------------------------------------------------------------------ store

  subscribe = (listener) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** Listener opsional agar provider UI dapat menampilkan toast saat RPC gagal di latar belakang. */
  subscribeError = (listener) => {
    this.#errorListeners.add(listener);
    return () => this.#errorListeners.delete(listener);
  };

  getState = () => this.#state;

  #update(producer) {
    this.#state = { ...this.#state, ...producer(this.#state) };
    this.#listeners.forEach((listener) => listener());
  }

  #updateNode(roomId, patch) {
    this.#update((s) => ({
      nodes: { ...s.nodes, [roomId]: { ...s.nodes[roomId], ...patch } },
    }));
  }

  #emitError(error, title = 'Koneksi Blockchain Hardhat Bermasalah', { throttle = false } = {}) {
    const serviceError = wrapRpcError(error, 'Operasi blockchain', this.#client.rpcUrl);
    const now = Date.now();
    if (throttle && now - this.#lastErrorToastAt < ERROR_TOAST_COOLDOWN_MS) {
      return;
    }
    this.#lastErrorToastAt = now;
    this.#errorListeners.forEach((listener) =>
      listener({
        code: serviceError.code,
        title,
        message: serviceError.message,
      }),
    );
  }

  #later(fn, ms) {
    const id = setTimeout(() => {
      this.#timers.delete(id);
      fn();
    }, ms);
    this.#timers.add(id);
    return id;
  }

  #latency(min = 180, max = 420) {
    return new Promise((resolve) => this.#later(resolve, randomBetween(min, max)));
  }

  // -------------------------------------------------------------- lifecycle

  start() {
    if (this.#running) return;
    this.#running = true;
    void this.#hydrateSeedCredentialHashes();
    void this.#initializeBlockchain({ notifyOnFailure: true });
    this.#healthInterval = setInterval(() => {
      if (this.#running && this.#state.internetOnline) {
        void this.#pollLedgerHealth();
      }
    }, HEALTH_POLL_MS);
    this.#scheduleTraffic();
  }

  stop() {
    this.#running = false;
    if (this.#healthInterval) {
      clearInterval(this.#healthInterval);
      this.#healthInterval = null;
    }
    this.#timers.forEach(clearTimeout);
    this.#timers.clear();
    this.#pendingTap?.reject(new ServiceError('ABORTED', 'Layanan dihentikan.'));
    this.#pendingTap = null;
  }

  reset() {
    const wasRunning = this.#running;
    this.stop();
    this.#rpcReady = false;
    this.#update(() => createInitialHardhatState());
    sendToTerminal(
      '[Ledger] State simulasi IoT di-reset. Memuat ulang riwayat immutable dari smart contract Hardhat...',
      'info',
    );
    if (wasRunning) this.start();
  }

  async #hydrateSeedCredentialHashes() {
    try {
      const updated = await Promise.all(
        this.#state.credentials.map(async (cred) => ({
          ...cred,
          uidHash: await sha256Hex(cred.uid),
        })),
      );
      if (this.#running) {
        this.#update(() => ({ credentials: updated }));
      }
    } catch {
      // Tetap gunakan hash bawaan bila Web Crypto tidak tersedia.
    }
  }

  async #initializeBlockchain({ notifyOnFailure = false } = {}) {
    try {
      const artifact = await this.#client.loadArtifact();
      this.#update((s) => ({
        ledger: {
          ...s.ledger,
          contractAddress: artifact.address,
        },
      }));
      const status = await this.#client.ping();
      this.#rpcReady = true;
      this.#update((s) => ({
        ledger: {
          ...s.ledger,
          blockNumber: status.blockNumber,
          contractAddress: status.contractAddress,
          pingMs: status.pingMs,
        },
      }));
      sendToTerminal(
        `[Blockchain] Terhubung ke Hardhat RPC (${this.#client.rpcUrl}) | Kontrak: ${shortHash(status.contractAddress)} | Blok #${status.blockNumber}`,
        'success',
      );
      await this.#loadOnChainRecords();
      if (this.#state.internetOnline && this.#state.localQueue.length > 0) {
        this.#flushQueue();
      }
    } catch (error) {
      this.#rpcReady = false;
      const serviceError = wrapRpcError(error, 'Inisialisasi koneksi Hardhat', this.#client.rpcUrl);
      sendToTerminal(`[Blockchain] ${serviceError.message}`, 'error');
      if (notifyOnFailure) {
        this.#emitError(serviceError, 'Node Hardhat Belum Terjangkau');
      }
    }
  }

  async #pollLedgerHealth() {
    try {
      const wasReady = this.#rpcReady;
      const status = await this.#client.ping();
      this.#rpcReady = true;
      this.#update((s) => ({
        ledger: {
          ...s.ledger,
          blockNumber: Math.max(s.ledger.blockNumber, status.blockNumber),
          contractAddress: status.contractAddress,
          pingMs: status.pingMs,
        },
      }));
      if (!wasReady) {
        sendToTerminal(
          `[Blockchain] Koneksi RPC Hardhat pulih di blok #${status.blockNumber}. Memuat riwayat kontrak...`,
          'success',
        );
        await this.#loadOnChainRecords();
        if (this.#state.internetOnline && this.#state.localQueue.length > 0) {
          this.#flushQueue();
        }
      }
    } catch {
      this.#rpcReady = false;
    }
  }

  /**
   * Membaca seluruh catatan `AccessRecord` dari smart contract menggunakan
   * `getRecordsCount()` dan `getRecords(offset, limit)` secara terpaginasi,
   * lalu memetakan `txHash` & `blockNumber` asli dari log event `AccessRecorded`.
   */
  async #loadOnChainRecords() {
    const contract = await this.#client.getReadContract();
    const total = Number(await contract.getRecordsCount());
    if (total === 0) return;

    const eventMetaById = new Map();
    try {
      const logs = await contract.queryFilter(contract.filters.AccessRecorded(), 0, 'latest');
      for (const log of logs) {
        const recordId = Number(log.args?.id ?? log.args?.[0]);
        if (Number.isFinite(recordId)) {
          eventMetaById.set(recordId, {
            txHash: log.transactionHash,
            blockNumber: Number(log.blockNumber),
          });
        }
      }
    } catch {
      // Jika queryFilter gagal pada provider tertentu, fallback ke metadata state lokal.
    }

    const fetched = [];
    for (let offset = 0; offset < total; offset += PAGE_READ_LIMIT) {
      const page = await contract.getRecords(offset, PAGE_READ_LIMIT);
      for (const rec of page) {
        const idNum = Number(rec.id);
        const eventAt = normalizeTimestampMs(rec.deviceTimestamp);
        const blockTimeMs = normalizeTimestampMs(rec.blockTimestamp);
        const meta = eventMetaById.get(idNum);
        const direction = ENUM_TO_DIRECTION[Number(rec.direction)] ?? 'in';
        const syncMode = Number(rec.syncMode) === SYNC_MODE_ENUM.OFFLINE_SYNC ? 'offline' : 'realtime';
        const method =
          this.#methodByChainId.get(idNum) ??
          (rec.actorName === DASHBOARD_OPERATOR.name ? 'remote' : 'nfc');

        fetched.push({
          id: `chain_${idNum}`,
          chainRecordId: idNum,
          eventAt,
          syncedAt: Math.max(eventAt, blockTimeMs),
          roomId: rec.doorId,
          name: rec.actorName,
          direction,
          method,
          syncMode,
          txHash: meta?.txHash ?? this.#state.ledger.contractAddress,
          blockNumber: meta?.blockNumber ?? this.#state.ledger.blockNumber,
        });
      }
    }

    if (!this.#running) return;

    this.#update((s) => {
      const pendingOnly = s.auditLog.filter((item) => item.pendingSync);
      const merged = [...pendingOnly, ...fetched].sort((a, b) => b.eventAt - a.eventAt);

      const nextNodes = { ...s.nodes };
      for (const entry of merged) {
        const node = nextNodes[entry.roomId];
        if (node && (!node.lastAccess || node.lastAccess.at <= entry.eventAt)) {
          nextNodes[entry.roomId] = {
            ...node,
            lastAccess: { at: entry.eventAt, by: entry.name, method: entry.method },
          };
        }
      }

      return {
        auditLog: merged,
        nodes: nextNodes,
      };
    });
  }

  // ----------------------------------------------------------- connectivity

  #isReachable(roomId) {
    return this.#state.internetOnline && Boolean(this.#state.nodes[roomId]?.hardwareOnline);
  }

  #assertReachable(roomId) {
    if (!this.#state.internetOnline) {
      throw new ServiceError('OFFLINE', 'Internet terputus. Perintah tidak dapat dikirim ke node.');
    }
    if (!this.#state.nodes[roomId]?.hardwareOnline) {
      throw new ServiceError('NODE_OFFLINE', `Node Kamar ${roomId} tidak merespons keep-alive MQTT.`);
    }
  }

  #assertInternet(action) {
    if (!this.#state.internetOnline) {
      throw new ServiceError('OFFLINE', `${action} membutuhkan koneksi internet ke smart contract.`);
    }
  }

  #assertRoom(roomId) {
    if (!this.#state.nodes[roomId]) {
      throw new ServiceError('NOT_FOUND', 'Kamar tidak ditemukan.');
    }
  }

  /** Simulasi saklar internet gateway. Saat kembali ON, antrean luring dikirim via `recordOfflineBatch`. */
  setInternet(online) {
    const nextOnline = Boolean(online);
    this.#update(() => ({ internetOnline: nextOnline }));
    sendToTerminal(
      nextOnline
        ? `[Network] Simulasi Internet: ON | Gateway terhubung ke Hardhat RPC | Antrean lokal: ${this.#state.localQueue.length}`
        : '[Network] Simulasi Internet: OFF | Gateway luring, tap baru disimpan ke antrean lokal ESP32',
      nextOnline ? 'info' : 'error',
    );
    return { flushed: nextOnline ? this.#flushQueue() : 0 };
  }

  setAutoTraffic(enabled) {
    this.#update(() => ({ autoTraffic: Boolean(enabled) }));
  }

  async pingNode(roomId) {
    this.#assertRoom(roomId);
    this.#assertInternet('Ping node');
    await this.#latency(350, 700);
    // Pastikan RPC Hardhat terjangkau sebelum menyatakan sinkronisasi node berhasil
    const pingStatus = await this.#client.ping();
    this.#rpcReady = true;
    this.#update((s) => ({
      ledger: {
        ...s.ledger,
        blockNumber: Math.max(s.ledger.blockNumber, pingStatus.blockNumber),
        pingMs: pingStatus.pingMs,
      },
    }));
    this.#updateNode(roomId, { hardwareOnline: true, rssi: -64 });
    sendToTerminal(
      `[Mesh] Ping Node Kamar ${roomId} berhasil | Keep-alive MQTT pulih | RSSI -64 dBm`,
      'success',
    );
    const flushed = await this.#flushQueueAsync({ rethrowOnError: true });
    return { flushed };
  }

  // --------------------------------------------------------- ledger writes

  #enqueueLocal(event) {
    const queued = {
      id: event.id ?? generateId('q'),
      eventAt: event.eventAt ?? Date.now(),
      roomId: event.roomId,
      name: event.name,
      uid: event.uid,
      direction: event.direction,
      method: event.method ?? 'nfc',
      reason: this.#state.internetOnline ? 'node' : 'internet',
    };
    this.#update((s) => ({ localQueue: [...s.localQueue, queued] }));
    sendToTerminal(
      `[Queue] ${queued.reason === 'internet' ? 'Internet OFF' : `Node Kamar ${queued.roomId} luring`}. Tap ${queued.name} (${DIRECTION_LABEL[queued.direction]}) disimpan ke antrean lokal LittleFS | Total antrean: ${this.#state.localQueue.length}`,
      'queue',
    );
    return queued;
  }

  /**
   * Mengirim satu transaksi akses real-time ke fungsi `recordAccess(...)` di Hardhat
   * dan mengembalikan entri AuditLog dengan `tx.hash` serta `receipt.blockNumber` asli.
   */
  async #sendRealtimeRecord(event) {
    const eventAt = event.eventAt ?? Date.now();
    const uidSource = event.uid ?? `ACCESS:${event.method}:${event.roomId}:${event.name}`;
    const uidHex = await sha256Hex(uidSource);
    const cardUidHash = toBytes32Hash(uidHex);
    const directionEnum = DIRECTION_TO_ENUM[event.direction] ?? 0;

    return this.#client.enqueueWrite(async () => {
      try {
        sendToTerminal(
          `[Blockchain] Mengirim tx recordAccess Kamar ${event.roomId} (${event.name}) | Hash SHA-256: ${shortHash(cardUidHash)}`,
          'process',
        );
        const contract = await this.#client.getWriteContract();
        const totalBefore = Number(await contract.getRecordsCount());

        const tx = await contract.recordAccess(
          event.roomId,
          cardUidHash,
          event.name,
          directionEnum,
          BigInt(Math.trunc(eventAt)),
          SYNC_MODE_ENUM.REALTIME,
        );
        const receipt = await tx.wait();

        const txHash = tx.hash ?? receipt.hash;
        const blockNumber = Number(receipt.blockNumber);
        const syncedAt = Date.now();
        this.#rpcReady = true;
        this.#methodByChainId.set(totalBefore, event.method);

        const entry = {
          id: `chain_${totalBefore}`,
          chainRecordId: totalBefore,
          eventAt,
          syncedAt,
          roomId: event.roomId,
          name: event.name,
          direction: event.direction,
          method: event.method,
          syncMode: 'realtime',
          txHash,
          blockNumber,
        };

        this.#update((s) => {
          const node = s.nodes[event.roomId];
          const isNewer = !node.lastAccess || node.lastAccess.at <= eventAt;
          const filtered = s.auditLog.filter((item) => item.id !== entry.id);
          return {
            ledger: {
              ...s.ledger,
              blockNumber: Math.max(s.ledger.blockNumber, blockNumber),
            },
            auditLog: [entry, ...filtered].sort((a, b) => b.eventAt - a.eventAt),
            nodes: isNewer
              ? {
                  ...s.nodes,
                  [event.roomId]: {
                    ...node,
                    lastAccess: { at: eventAt, by: event.name, method: event.method },
                  },
                }
              : s.nodes,
          };
        });

        sendToTerminal(
          `[Ledger] Akses REAL-TIME tercatat on-chain | Kamar ${entry.roomId} | ${entry.name} | ${DIRECTION_LABEL[entry.direction]} | Blok #${blockNumber} | Tx: ${shortHash(txHash)}`,
          'block',
        );

        return entry;
      } catch (error) {
        this.#rpcReady = false;
        throw wrapRpcError(error, `Pencatatan akses Kamar ${event.roomId}`, this.#client.rpcUrl);
      }
    });
  }

  /** Memicu pengiriman antrean luring secara sinkron untuk kontrak `setInternet(true)`. */
  #flushQueue() {
    const ready = this.#state.localQueue.filter((e) => this.#isReachable(e.roomId));
    if (ready.length === 0 || this.#syncingBatch) return 0;
    void this.#flushQueueAsync({ rethrowOnError: false });
    return ready.length;
  }

  /**
   * Mengirim seluruh antrean luring yang siap menggunakan `recordOfflineBatch(...)`
   * (dipotong per 50 entri sesuai batas `MAX_BATCH_SIZE` smart contract) dan memperbarui
   * baris tabel Audit Log dengan `tx.hash` asli serta badge "Susulan Luring".
   */
  async #flushQueueAsync({ rethrowOnError = false } = {}) {
    if (this.#syncingBatch) return 0;

    const ready = this.#state.localQueue.filter((e) => this.#isReachable(e.roomId));
    if (ready.length === 0) return 0;

    this.#syncingBatch = true;
    const readyIds = new Set(ready.map((e) => e.id));
    const optimisticMap = new Map(ready.map((e) => [e.id, `pending_${e.id}`]));
    const optimisticSyncedAt = Date.now();

    // Tampilkan baris sementara "Susulan Luring" sambil menunggu konfirmasi blok Hardhat
    const optimisticEntries = ready.map((e) => ({
      id: optimisticMap.get(e.id),
      pendingSync: true,
      eventAt: e.eventAt,
      syncedAt: optimisticSyncedAt,
      roomId: e.roomId,
      name: e.name,
      direction: e.direction,
      method: e.method ?? 'nfc',
      syncMode: 'offline',
      txHash: 'Menunggu...',
      blockNumber: this.#state.ledger.blockNumber,
    }));

    this.#update((s) => ({
      localQueue: s.localQueue.filter((e) => !readyIds.has(e.id)),
      auditLog: [...optimisticEntries, ...s.auditLog].sort((a, b) => b.eventAt - a.eventAt),
    }));

    sendToTerminal(
      `[Sync] Koneksi pulih. Mengirim ${ready.length} antrean luring via recordOfflineBatch() ke Hardhat...`,
      'process',
    );

    let syncedCount = 0;

    try {
      for (let offset = 0; offset < ready.length; offset += MAX_BATCH_SIZE) {
        const chunk = ready.slice(offset, offset + MAX_BATCH_SIZE);
        const chunkPendingIds = new Set(chunk.map((e) => optimisticMap.get(e.id)));

        const doorIds = chunk.map((e) => e.roomId);
        const cardUidHashes = await Promise.all(
          chunk.map(async (e) => {
            const rawUid = e.uid ?? `OFFLINE:${e.roomId}:${e.name}`;
            return toBytes32Hash(await sha256Hex(rawUid));
          }),
        );
        const actorNames = chunk.map((e) => e.name);
        const directions = chunk.map((e) => DIRECTION_TO_ENUM[e.direction] ?? 0);
        const deviceTimestamps = chunk.map((e) => BigInt(Math.trunc(e.eventAt)));

        await this.#client.enqueueWrite(async () => {
          const contract = await this.#client.getWriteContract();
          const firstId = Number(await contract.getRecordsCount());

          const tx = await contract.recordOfflineBatch(
            doorIds,
            cardUidHashes,
            actorNames,
            directions,
            deviceTimestamps,
          );
          const receipt = await tx.wait();

          const txHash = tx.hash ?? receipt.hash;
          const blockNumber = Number(receipt.blockNumber);
          const syncedAt = Date.now();
          this.#rpcReady = true;

          const confirmedEntries = chunk.map((e, idx) => {
            const chainId = firstId + idx;
            const method = e.method ?? 'nfc';
            this.#methodByChainId.set(chainId, method);
            return {
              id: `chain_${chainId}`,
              chainRecordId: chainId,
              eventAt: e.eventAt,
              syncedAt,
              roomId: e.roomId,
              name: e.name,
              direction: e.direction,
              method,
              syncMode: 'offline',
              txHash,
              blockNumber,
            };
          });

          this.#update((s) => {
            const withoutPending = s.auditLog.filter(
              (item) =>
                !chunkPendingIds.has(item.id) &&
                !confirmedEntries.some((confirmed) => confirmed.id === item.id),
            );
            const nextNodes = { ...s.nodes };
            for (const item of confirmedEntries) {
              const node = nextNodes[item.roomId];
              if (node && (!node.lastAccess || node.lastAccess.at <= item.eventAt)) {
                nextNodes[item.roomId] = {
                  ...node,
                  lastAccess: { at: item.eventAt, by: item.name, method: item.method },
                };
              }
            }
            return {
              ledger: {
                ...s.ledger,
                blockNumber: Math.max(s.ledger.blockNumber, blockNumber),
                lastFlush: { count: syncedCount + chunk.length, at: syncedAt },
              },
              auditLog: [...confirmedEntries, ...withoutPending].sort(
                (a, b) => b.eventAt - a.eventAt,
              ),
              nodes: nextNodes,
            };
          });

          syncedCount += chunk.length;
          sendToTerminal(
            `[Sync] Batch luring tercatat on-chain | ${chunk.length} log "Susulan Luring" | Blok #${blockNumber} | Tx: ${shortHash(txHash)}`,
            'block',
          );
        });
      }

      return syncedCount;
    } catch (error) {
      this.#rpcReady = false;
      const unsynced = ready.slice(syncedCount);
      const unsyncedPendingIds = new Set(unsynced.map((e) => optimisticMap.get(e.id)));

      // Kembalikan item yang belum sempat terkirim ke localQueue agar tidak ada data hilang
      this.#update((s) => ({
        auditLog: s.auditLog.filter((item) => !unsyncedPendingIds.has(item.id)),
        localQueue: [...unsynced, ...s.localQueue],
      }));

      const serviceError = wrapRpcError(error, 'Sinkronisasi batch luring', this.#client.rpcUrl);
      sendToTerminal(`[Sync] ${serviceError.message}`, 'error');
      if (rethrowOnError) throw serviceError;
      this.#emitError(serviceError, 'Sinkronisasi Batch Luring Gagal');
      return syncedCount;
    } finally {
      this.#syncingBatch = false;
    }
  }

  // ----------------------------------------------------------------- doors

  async unlockDoor(roomId) {
    sendToTerminal(
      `[Door] Perintah Buka Pintu Jarak Jauh Kamar ${roomId} oleh ${DASHBOARD_OPERATOR.name} via MQTT TLS...`,
      'process',
    );

    try {
      this.#assertRoom(roomId);
      this.#assertReachable(roomId);
      await this.#latency(150, 320);
      this.#assertReachable(roomId);

      const entry = await this.#sendRealtimeRecord({
        roomId,
        name: DASHBOARD_OPERATOR.name,
        uid: `REMOTE:${DASHBOARD_OPERATOR.name}:${roomId}`,
        direction: 'in',
        method: 'remote',
        eventAt: Date.now(),
      });

      this.#updateNode(roomId, { lockState: 'unlocked' });
      sendToTerminal(
        `[Door] Solenoid Kamar ${roomId} TERBUKA | Tx: ${shortHash(entry.txHash)} | Auto-relock dalam ${AUTO_RELOCK_MS / 1000} detik`,
        'success',
      );
      this.#later(() => {
        this.#updateNode(roomId, { lockState: 'locked' });
        sendToTerminal(`[Door] Solenoid Kamar ${roomId} terkunci otomatis (auto-relock)`, 'info');
      }, AUTO_RELOCK_MS);

      return { txHash: entry.txHash };
    } catch (error) {
      const serviceError = wrapRpcError(error, `Buka Pintu Kamar ${roomId}`, this.#client.rpcUrl);
      sendToTerminal(
        `[Door] Buka Pintu Kamar ${roomId} DITOLAK | ${serviceError.code}: ${serviceError.message}`,
        'error',
      );
      throw serviceError;
    }
  }

  /** Simulasi penghuni menempelkan kartu NFC fisik pada reader pintu. */
  simulateTap(roomId, { fromAutoTraffic = false } = {}) {
    this.#assertRoom(roomId);
    const holder =
      this.#activeCredentials(roomId).find((c) => c.role === 'resident') ??
      this.#activeCredentials(roomId)[0];
    if (!holder) {
      throw new ServiceError('NOT_FOUND', `Kamar ${roomId} belum punya kredensial aktif.`);
    }

    const node = this.#state.nodes[roomId];
    const direction = node.presence === 'inside' ? 'out' : 'in';
    const eventAt = Date.now();

    this.#updateNode(roomId, { presence: direction === 'in' ? 'inside' : 'outside' });
    sendToTerminal(
      `[NFC] Tap kartu Kamar ${roomId} (${holder.name}) | UID Hash: ${shortHash(holder.uidHash)} | Akses Diberikan`,
      'hashing',
    );

    const tapEvent = {
      roomId,
      name: holder.name,
      uid: holder.uid,
      direction,
      method: 'nfc',
      eventAt,
    };

    if (!this.#isReachable(roomId)) {
      this.#enqueueLocal(tapEvent);
      return { queued: true };
    }

    void this.#sendRealtimeRecord(tapEvent).catch((error) => {
      // Jika RPC Hardhat tiba-tiba gagal, amankan event ke antrean lokal dan tampilkan toast
      this.#enqueueLocal({ ...tapEvent, reason: 'internet' });
      this.#emitError(error, 'Transaksi Akses Gagal Dikirim ke Hardhat', {
        throttle: fromAutoTraffic,
      });
    });

    return { queued: false };
  }

  #scheduleTraffic() {
    if (!this.#running) return;
    const { min, max } = AUTO_TRAFFIC_INTERVAL_MS;
    this.#later(() => {
      if (
        this.#running &&
        this.#state.autoTraffic &&
        (this.#rpcReady || !this.#state.internetOnline)
      ) {
        const occupied = this.#state.roomIds.filter((id) => this.#activeCredentials(id).length > 0);
        if (occupied.length > 0) {
          try {
            this.simulateTap(pick(occupied), { fromAutoTraffic: true });
          } catch {
            // Abaikan bila kredensial kamar baru saja dicabut.
          }
        }
      }
      this.#scheduleTraffic();
    }, randomBetween(min, max));
  }

  // ----------------------------------------------------------- credentials

  #activeCredentials(roomId) {
    return this.#state.credentials.filter((c) => c.roomId === roomId && c.status === 'active');
  }

  getQuota(roomId, role) {
    const used = this.#activeCredentials(roomId).filter((c) => c.role === role).length;
    return { used, limit: ROLES[role]?.limit ?? 0 };
  }

  waitForCardTap({ timeoutMs, signal }) {
    if (this.#pendingTap) {
      sendToTerminal('[NFC] Reader sibuk: sesi pendaftaran lain masih menunggu kartu', 'error');
      return Promise.reject(new ServiceError('BUSY', 'Reader sedang menunggu kartu lain.'));
    }
    sendToTerminal(
      `[NFC] Memulai sesi NFC... Menunggu tap fisik (batas ${Math.round(timeoutMs / 1000)} detik, reader USB ESP32 COM4)`,
      'process',
    );
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer);
        this.#timers.delete(timer);
        signal?.removeEventListener('abort', onAbort);
        this.#pendingTap = null;
      };
      const onAbort = () => {
        cleanup();
        sendToTerminal('[NFC] Sesi NFC dibatalkan oleh admin', 'info');
        reject(new ServiceError('ABORTED', 'Pendaftaran dibatalkan.'));
      };
      const timer = setTimeout(() => {
        cleanup();
        sendToTerminal('[NFC] Sesi NFC TIMEOUT: tidak ada kartu terdeteksi dalam batas waktu', 'error');
        reject(new ServiceError('TIMEOUT', 'Tidak ada kartu terdeteksi dalam batas waktu.'));
      }, timeoutMs);
      this.#timers.add(timer);

      if (signal?.aborted) return onAbort();
      signal?.addEventListener('abort', onAbort, { once: true });

      this.#pendingTap = {
        resolve: (value) => {
          cleanup();
          resolve(value);
        },
        reject: (error) => {
          cleanup();
          reject(error);
        },
      };
    });
  }

  simulateCardTap() {
    if (!this.#pendingTap) return false;
    const uid = generateCardUid();
    sendToTerminal(`[NFC] Kartu MIFARE terdeteksi di reader | UID: ${uid}`, 'info');
    this.#pendingTap.resolve({ uid });
    return true;
  }

  async registerCredential(payload, uid) {
    try {
      return await this.#registerCredential(payload, uid);
    } catch (error) {
      const serviceError = wrapRpcError(error, 'Pendaftaran kartu NFC', this.#client.rpcUrl);
      sendToTerminal(
        `[NFC] Pendaftaran kartu GAGAL | ${serviceError.code}: ${serviceError.message}`,
        'error',
      );
      throw serviceError;
    }
  }

  async #registerCredential(payload, uid) {
    const clean = {
      name: sanitizeName(payload.name),
      phone: sanitizePhone(payload.phone),
      roomId: payload.roomId,
      role: sanitizeEnum(payload.role, ROLE_VALUES),
      validUntil: sanitizeDate(payload.validUntil),
    };
    if (clean.name.length < 3 || !clean.phone || !clean.role || !clean.validUntil) {
      throw new ServiceError('INVALID', 'Data pendaftaran tidak valid.');
    }
    this.#assertRoom(clean.roomId);
    this.#assertInternet('Pendaftaran kartu');

    const { used, limit } = this.getQuota(clean.roomId, clean.role);
    if (used >= limit) {
      throw new ServiceError(
        'QUOTA_EXCEEDED',
        `Kuota ${ROLES[clean.role].label} Kamar ${clean.roomId} penuh (${used}/${limit}).`,
      );
    }
    if (this.#state.credentials.some((c) => c.uid === uid && c.status === 'active')) {
      throw new ServiceError('DUPLICATE_UID', 'Kartu ini sudah terdaftar pada kredensial aktif lain.');
    }

    sendToTerminal(
      `[NFC] Hashing UID kartu dengan SHA-256 (Web Crypto API) untuk ${clean.name} (Kamar ${clean.roomId})...`,
      'hashing',
    );
    const uidHash = await sha256Hex(uid);
    const cardUidHashBytes32 = toBytes32Hash(uidHash);

    sendToTerminal(
      `[Credential] Menulis registerCredentialHash() ke smart contract DormChainAudit...`,
      'process',
    );

    const { txHash, blockNumber } = await this.#client.enqueueWrite(async () => {
      const contract = await this.#client.getWriteContract();
      const tx = await contract.registerCredentialHash(clean.roomId, cardUidHashBytes32, clean.role);
      const receipt = await tx.wait();
      this.#rpcReady = true;
      return {
        txHash: tx.hash ?? receipt.hash,
        blockNumber: Number(receipt.blockNumber),
      };
    });

    const credential = {
      id: generateId('cred'),
      ...clean,
      uid,
      uidHash,
      status: 'active',
      registeredAt: Date.now(),
      txHash,
    };

    this.#update((s) => ({
      ledger: {
        ...s.ledger,
        blockNumber: Math.max(s.ledger.blockNumber, blockNumber),
      },
      credentials: [credential, ...s.credentials],
    }));

    sendToTerminal(
      `[Credential] Kartu terdaftar on-chain | ${credential.name} | Kamar ${credential.roomId} | Blok #${blockNumber} | Tx: ${shortHash(txHash)}`,
      'success',
    );
    return credential;
  }

  async revokeCredential(credentialId) {
    const target = this.#state.credentials.find((c) => c.id === credentialId);
    try {
      if (!target) throw new ServiceError('NOT_FOUND', 'Kredensial tidak ditemukan.');
      this.#assertInternet('Pencabutan akses');

      sendToTerminal(
        `[Credential] Mencabut akses ${target.name} (Kamar ${target.roomId}) via revokeCredentialHash()...`,
        'process',
      );

      const uidHash = target.uid ? await sha256Hex(target.uid) : target.uidHash;
      const cardUidHashBytes32 = toBytes32Hash(uidHash);

      const { txHash, blockNumber } = await this.#client.enqueueWrite(async () => {
        const contract = await this.#client.getWriteContract();
        const tx = await contract.revokeCredentialHash(target.roomId, cardUidHashBytes32);
        const receipt = await tx.wait();
        this.#rpcReady = true;
        return {
          txHash: tx.hash ?? receipt.hash,
          blockNumber: Number(receipt.blockNumber),
        };
      });

      this.#update((s) => ({
        ledger: {
          ...s.ledger,
          blockNumber: Math.max(s.ledger.blockNumber, blockNumber),
        },
        credentials: s.credentials.map((c) =>
          c.id === credentialId
            ? { ...c, status: 'revoked', revokedAt: Date.now(), revokeTxHash: txHash }
            : c,
        ),
      }));

      sendToTerminal(
        `[Credential] Akses ${target.name} DICABUT on-chain | Blok #${blockNumber} | Tx: ${shortHash(txHash)}`,
        'success',
      );
      return { txHash };
    } catch (error) {
      const serviceError = wrapRpcError(error, 'Pencabutan akses kartu', this.#client.rpcUrl);
      sendToTerminal(
        `[Credential] Pencabutan akses GAGAL | ${serviceError.code}: ${serviceError.message}`,
        'error',
      );
      throw serviceError;
    }
  }
}
