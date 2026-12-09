import {
  AUTO_RELOCK_MS,
  AUTO_TRAFFIC_INTERVAL_MS,
  DASHBOARD_OPERATOR,
  DIRECTION_LABEL,
  DIRECTION_TO_ENUM,
  ENROLLMENT_TIMEOUT_SECONDS,
  ENUM_TO_DIRECTION,
  HEALTH_POLL_MS,
  MAX_BATCH_SIZE,
  PAGE_READ_LIMIT,
  ROLES,
  ROLE_VALUES,
  SYNC_MODE_ENUM,
} from '../config/constants.js';
import { wrapRpcError } from '../blockchain/blockchainClient.js';
import {
  generateCardUid,
  generateId,
  sha256Hex,
  shortHash,
  toBytes32Hash,
} from '../utils/crypto.js';
import { ServiceError } from '../utils/errors.js';
import { sanitizeDate, sanitizeEnum, sanitizeName, sanitizePhone } from '../utils/sanitize.js';
import { createInitialGatewayState } from './seedData.js';

const randomBetween = (min, max) => min + Math.random() * (max - min);
const pick = (items) => items[Math.floor(Math.random() * items.length)];

function normalizeTimestampMs(raw) {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return Date.now();
  return num < 1_000_000_000_000 ? num * 1000 : num;
}

/**
 * Layanan inti Backend Node.js DormChain Gateway.
 *
 * Alur kerja:
 *   [ESP32 Door Nodes / USB NFC Reader (Simulasi)]
 *         │  (pub/sub topik MQTT)
 *         ▼
 *   [MqttBrokerSimulator]  <──>  [GatewayService (Node.js)]
 *                                    ├── SHA-256 Hashing (`node:crypto`)
 *                                    ├── Store-and-Forward Queue (LittleFS sim)
 *                                    ├── Hardhat Gateway Signer (`DormChainAudit`)
 *                                    └── REST + SSE Broadcast ke Web Dashboard
 */
export class GatewayService {
  #state;
  #blockchain;
  #mqtt;
  #logger;
  #autoTrafficDefault;
  #enableTimers;
  #stateListeners = new Set();
  #eventListeners = new Set();
  #errorListeners = new Set();
  #timers = new Set();
  #mqttUnsubscribers = [];
  #healthInterval = null;
  #running = false;
  #rpcReady = false;
  #syncingBatch = false;
  #pendingNfcSession = null;
  #methodByChainId = new Map();
  #signerAddress = null;

  constructor({
    blockchainClient,
    mqttBroker,
    logger,
    autoTraffic = true,
    enableTimers = true,
  }) {
    this.#blockchain = blockchainClient;
    this.#mqtt = mqttBroker;
    this.#logger = logger;
    this.#autoTrafficDefault = autoTraffic;
    this.#enableTimers = enableTimers;

    let initialAddress = '0x0000000000000000000000000000000000000000';
    try {
      initialAddress = this.#blockchain.loadArtifact().address;
    } catch {
      // Artifact belum tersedia; akan dicek ulang saat initializeBlockchain()
    }

    this.#state = createInitialGatewayState({
      contractAddress: initialAddress,
      autoTraffic,
    });
  }

  // --------------------------------------------------------- subscriptions

  subscribeState(listener) {
    this.#stateListeners.add(listener);
    return () => this.#stateListeners.delete(listener);
  }

  subscribeEvent(listener) {
    this.#eventListeners.add(listener);
    return () => this.#eventListeners.delete(listener);
  }

  subscribeError(listener) {
    this.#errorListeners.add(listener);
    return () => this.#errorListeners.delete(listener);
  }

  getState() {
    return {
      ...this.#state,
      mqtt: this.#mqtt.getStats(),
      gateway: {
        rpcUrl: this.#blockchain.rpcUrl,
        rpcReady: this.#rpcReady,
        signerAddress: this.#signerAddress,
      },
    };
  }

  getHealth() {
    return {
      ok: true,
      service: 'dormchain-backend',
      timestamp: Date.now(),
      rpcUrl: this.#blockchain.rpcUrl,
      rpcReady: this.#rpcReady,
      signerAddress: this.#signerAddress,
      contractAddress: this.#state.ledger.contractAddress,
      blockNumber: this.#state.ledger.blockNumber,
      internetOnline: this.#state.internetOnline,
      localQueueLength: this.#state.localQueue.length,
      mqtt: this.#mqtt.getStats(),
    };
  }

  #update(producer) {
    this.#state = { ...this.#state, ...producer(this.#state) };
    const snapshot = this.getState();
    for (const listener of this.#stateListeners) {
      listener(snapshot);
    }
  }

  #updateNode(roomId, patch) {
    this.#update((s) => ({
      nodes: { ...s.nodes, [roomId]: { ...s.nodes[roomId], ...patch } },
    }));
  }

  #emitEvent(eventName, payload) {
    for (const listener of this.#eventListeners) {
      listener(eventName, payload);
    }
  }

  #emitError(error, title = 'Koneksi Blockchain Hardhat Bermasalah') {
    const serviceError = wrapRpcError(error, 'Operasi blockchain', this.#blockchain.rpcUrl);
    for (const listener of this.#errorListeners) {
      listener({
        code: serviceError.code,
        title,
        message: serviceError.message,
      });
    }
  }

  #later(fn, ms) {
    const id = setTimeout(() => {
      this.#timers.delete(id);
      fn();
    }, ms);
    this.#timers.add(id);
    return id;
  }

  #latency(min = 120, max = 260) {
    if (!this.#enableTimers) return Promise.resolve();
    return new Promise((resolve) => this.#later(resolve, randomBetween(min, max)));
  }

  // ------------------------------------------------------------- lifecycle

  async start() {
    if (this.#running) return;
    this.#running = true;

    this.#bindMqttSubscriptions();
    this.#mqtt.publish(
      'dormchain/gateway/status',
      { online: true, service: 'dormchain-backend', startedAt: Date.now() },
      { qos: 1, retain: true, source: 'gateway' },
    );

    await this.#initializeBlockchain();

    if (this.#enableTimers) {
      this.#healthInterval = setInterval(() => {
        if (this.#running && this.#state.internetOnline) {
          void this.#pollLedgerHealth();
        }
      }, HEALTH_POLL_MS);
      this.#scheduleTraffic();
    }
  }

  stop() {
    this.#running = false;
    if (this.#healthInterval) {
      clearInterval(this.#healthInterval);
      this.#healthInterval = null;
    }
    for (const timer of this.#timers) {
      clearTimeout(timer);
    }
    this.#timers.clear();
    for (const unsub of this.#mqttUnsubscribers) {
      unsub();
    }
    this.#mqttUnsubscribers = [];
    this.cancelNfcSession('Layanan backend dihentikan.');
    this.#blockchain.destroy();
  }

  async reset() {
    for (const timer of this.#timers) {
      clearTimeout(timer);
    }
    this.#timers.clear();
    this.cancelNfcSession('Simulasi di-reset.');
    this.#mqtt.reset();

    let contractAddress = this.#state.ledger.contractAddress;
    try {
      contractAddress = this.#blockchain.loadArtifact().address;
    } catch {
      // Gunakan alamat terakhir jika artifact belum ada
    }

    this.#rpcReady = false;
    this.#update(() =>
      createInitialGatewayState({
        contractAddress,
        autoTraffic: this.#autoTrafficDefault,
      }),
    );

    this.#logger.log(
      '[Gateway] State simulasi IoT & MQTT di-reset. Memuat ulang riwayat immutable dari smart contract...',
      'info',
    );
    await this.#initializeBlockchain();
    if (this.#running && this.#enableTimers) {
      this.#scheduleTraffic();
    }
    return this.getState();
  }

  #bindMqttSubscriptions() {
    // Subscribe ke event tap NFC yang dipublikasikan oleh node pintu ESP32 simulasi
    const unsubNfc = this.#mqtt.subscribe('dormchain/doors/+/nfc', (packet) => {
      this.#handleIncomingMqttNfcTap(packet);
    });

    // Subscribe ke paket tap dari reader USB pendaftaran kartu (COM4)
    const unsubReader = this.#mqtt.subscribe('dormchain/reader/com4/tap', (packet) => {
      const uid = packet.payload?.uid;
      if (uid && this.#pendingNfcSession) {
        const session = this.#pendingNfcSession;
        this.#clearNfcSession();
        this.#logger.log(`[NFC] Kartu MIFARE terdeteksi di reader USB | UID: ${uid}`, 'info');
        this.#emitEvent('nfc_tap', { sessionId: session.id, uid });
      }
    });

    this.#mqttUnsubscribers.push(unsubNfc, unsubReader);
  }

  async #initializeBlockchain() {
    try {
      const status = await this.#blockchain.ping();
      this.#rpcReady = true;
      this.#signerAddress = status.signerAddress;
      this.#update((s) => ({
        ledger: {
          ...s.ledger,
          blockNumber: status.blockNumber,
          contractAddress: status.contractAddress,
          pingMs: status.pingMs,
        },
      }));
      this.#logger.log(
        `[Blockchain] Terhubung ke Hardhat RPC (${this.#blockchain.rpcUrl}) | Signer: ${shortHash(status.signerAddress ?? '0x0')} | Kontrak: ${shortHash(status.contractAddress)} | Blok #${status.blockNumber}`,
        'success',
      );
      await this.#loadOnChainRecords();
      if (this.#state.internetOnline && this.#state.localQueue.length > 0) {
        void this.#flushQueueAsync({ rethrowOnError: false });
      }
    } catch (error) {
      this.#rpcReady = false;
      const serviceError = wrapRpcError(error, 'Inisialisasi koneksi Hardhat', this.#blockchain.rpcUrl);
      this.#logger.log(`[Blockchain] ${serviceError.message}`, 'error');
      this.#emitError(serviceError, 'Node Hardhat Belum Terjangkau');
    }
  }

  async #pollLedgerHealth() {
    try {
      const wasReady = this.#rpcReady;
      const status = await this.#blockchain.ping();
      this.#rpcReady = true;
      this.#signerAddress = status.signerAddress ?? this.#signerAddress;
      this.#update((s) => ({
        ledger: {
          ...s.ledger,
          blockNumber: Math.max(s.ledger.blockNumber, status.blockNumber),
          contractAddress: status.contractAddress,
          pingMs: status.pingMs,
        },
      }));
      if (!wasReady) {
        this.#logger.log(
          `[Blockchain] Koneksi RPC Hardhat pulih di blok #${status.blockNumber}. Memuat riwayat kontrak...`,
          'success',
        );
        await this.#loadOnChainRecords();
        if (this.#state.internetOnline && this.#state.localQueue.length > 0) {
          void this.#flushQueueAsync({ rethrowOnError: false });
        }
      }
    } catch {
      this.#rpcReady = false;
    }
  }

  async #loadOnChainRecords() {
    const contract = await this.#blockchain.getReadContract();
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
      // Fallback ke metadata lokal bila queryFilter gagal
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
          cardUidHash: rec.cardUidHash,
          txHash: meta?.txHash ?? this.#state.ledger.contractAddress,
          blockNumber: meta?.blockNumber ?? this.#state.ledger.blockNumber,
        });
      }
    }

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

      return { auditLog: merged, nodes: nextNodes };
    });
  }

  // ---------------------------------------------------------- connectivity

  #isReachable(roomId) {
    return this.#state.internetOnline && Boolean(this.#state.nodes[roomId]?.hardwareOnline);
  }

  #assertRoom(roomId) {
    if (!this.#state.nodes[roomId]) {
      throw new ServiceError('NOT_FOUND', `Kamar ${roomId} tidak ditemukan.`);
    }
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

  setInternet(online) {
    const nextOnline = Boolean(online);
    this.#mqtt.setConnected(nextOnline);
    this.#update(() => ({ internetOnline: nextOnline }));

    this.#mqtt.publish(
      'dormchain/gateway/status',
      { online: nextOnline, queued: this.#state.localQueue.length },
      { qos: 1, retain: true, source: 'gateway', silent: true },
    );

    this.#logger.log(
      nextOnline
        ? `[Network] Simulasi Internet: ON | Broker MQTT & Hardhat RPC terhubung | Antrean lokal: ${this.#state.localQueue.length}`
        : '[Network] Simulasi Internet: OFF | Gateway luring, tap baru disimpan ke antrean lokal ESP32',
      nextOnline ? 'info' : 'error',
    );

    const readyCount = nextOnline
      ? this.#state.localQueue.filter((e) => this.#isReachable(e.roomId)).length
      : 0;

    if (nextOnline && readyCount > 0 && !this.#syncingBatch) {
      void this.#flushQueueAsync({ rethrowOnError: false });
    }

    return { internetOnline: nextOnline, flushed: readyCount };
  }

  setAutoTraffic(enabled) {
    const next = Boolean(enabled);
    this.#update(() => ({ autoTraffic: next }));
    return { autoTraffic: next };
  }

  async pingNode(roomId) {
    this.#assertRoom(roomId);
    this.#assertInternet('Ping node');
    await this.#latency(180, 350);

    const pingStatus = await this.#blockchain.ping();
    this.#rpcReady = true;
    this.#signerAddress = pingStatus.signerAddress ?? this.#signerAddress;

    this.#update((s) => ({
      ledger: {
        ...s.ledger,
        blockNumber: Math.max(s.ledger.blockNumber, pingStatus.blockNumber),
        pingMs: pingStatus.pingMs,
      },
    }));

    this.#updateNode(roomId, { hardwareOnline: true, rssi: -64 });
    this.#mqtt.publish(
      `dormchain/doors/${roomId}/telemetry`,
      { roomId, online: true, rssi: -64, keepAlive: 'pong' },
      { qos: 0, retain: true, source: `esp32-${roomId}` },
    );
    this.#logger.log(
      `[Mesh] Ping Node Kamar ${roomId} berhasil | Keep-alive MQTT pulih | RSSI -64 dBm`,
      'success',
    );

    const flushed = await this.#flushQueueAsync({ rethrowOnError: true });
    return { flushed };
  }

  // -------------------------------------------------------- ledger writes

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
    this.#logger.log(
      `[Queue] ${queued.reason === 'internet' ? 'Internet OFF' : `Node Kamar ${queued.roomId} luring`}. Tap ${queued.name} (${DIRECTION_LABEL[queued.direction]}) disimpan ke antrean LittleFS | Total: ${this.#state.localQueue.length}`,
      'queue',
    );
    return queued;
  }

  async #sendRealtimeRecord(event) {
    const eventAt = event.eventAt ?? Date.now();
    const uidSource = event.uid ?? `ACCESS:${event.method}:${event.roomId}:${event.name}`;
    const uidHex = sha256Hex(uidSource);
    const cardUidHash = toBytes32Hash(uidHex);
    const directionEnum = DIRECTION_TO_ENUM[event.direction] ?? 0;

    return this.#blockchain.enqueueWrite(async () => {
      try {
        this.#logger.log(
          `[Blockchain] Signer mengirim recordAccess Kamar ${event.roomId} (${event.name}) | SHA-256: ${shortHash(cardUidHash)}`,
          'process',
        );
        const contract = await this.#blockchain.getWriteContract();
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
          cardUidHash,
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

        this.#logger.log(
          `[Ledger] Akses REAL-TIME tercatat on-chain | Kamar ${entry.roomId} | ${entry.name} | ${DIRECTION_LABEL[entry.direction]} | Blok #${blockNumber} | Tx: ${shortHash(txHash)}`,
          'block',
        );

        return entry;
      } catch (error) {
        this.#rpcReady = false;
        throw wrapRpcError(error, `Pencatatan akses Kamar ${event.roomId}`, this.#blockchain.rpcUrl);
      }
    });
  }

  async #flushQueueAsync({ rethrowOnError = false } = {}) {
    if (this.#syncingBatch) return 0;

    const ready = this.#state.localQueue.filter((e) => this.#isReachable(e.roomId));
    if (ready.length === 0) return 0;

    this.#syncingBatch = true;
    const readyIds = new Set(ready.map((e) => e.id));
    const optimisticMap = new Map(ready.map((e) => [e.id, `pending_${e.id}`]));
    const optimisticSyncedAt = Date.now();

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

    this.#logger.log(
      `[Sync] Koneksi pulih. Mengirim ${ready.length} antrean luring via recordOfflineBatch() ke Hardhat...`,
      'process',
    );

    let syncedCount = 0;

    try {
      for (let offset = 0; offset < ready.length; offset += MAX_BATCH_SIZE) {
        const chunk = ready.slice(offset, offset + MAX_BATCH_SIZE);
        const chunkPendingIds = new Set(chunk.map((e) => optimisticMap.get(e.id)));

        const doorIds = chunk.map((e) => e.roomId);
        const cardUidHashes = chunk.map((e) => {
          const rawUid = e.uid ?? `OFFLINE:${e.roomId}:${e.name}`;
          return toBytes32Hash(sha256Hex(rawUid));
        });
        const actorNames = chunk.map((e) => e.name);
        const directions = chunk.map((e) => DIRECTION_TO_ENUM[e.direction] ?? 0);
        const deviceTimestamps = chunk.map((e) => BigInt(Math.trunc(e.eventAt)));

        await this.#blockchain.enqueueWrite(async () => {
          const contract = await this.#blockchain.getWriteContract();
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
              cardUidHash: cardUidHashes[idx],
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
          this.#logger.log(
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

      this.#update((s) => ({
        auditLog: s.auditLog.filter((item) => !unsyncedPendingIds.has(item.id)),
        localQueue: [...unsynced, ...s.localQueue],
      }));

      const serviceError = wrapRpcError(error, 'Sinkronisasi batch luring', this.#blockchain.rpcUrl);
      this.#logger.log(`[Sync] ${serviceError.message}`, 'error');
      if (rethrowOnError) throw serviceError;
      this.#emitError(serviceError, 'Sinkronisasi Batch Luring Gagal');
      return syncedCount;
    } finally {
      this.#syncingBatch = false;
    }
  }

  // ----------------------------------------------------------------- doors

  async unlockDoor(roomId) {
    this.#logger.log(
      `[Door] Perintah Buka Pintu Jarak Jauh Kamar ${roomId} oleh ${DASHBOARD_OPERATOR.name} via MQTT TLS...`,
      'process',
    );

    try {
      this.#assertRoom(roomId);
      this.#assertReachable(roomId);

      this.#mqtt.publish(
        `dormchain/doors/${roomId}/cmd`,
        { action: 'UNLOCK', operator: DASHBOARD_OPERATOR.name, pulseMs: AUTO_RELOCK_MS },
        { qos: 1, source: 'gateway' },
      );

      await this.#latency(100, 220);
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
      this.#mqtt.publish(
        `dormchain/doors/${roomId}/ack`,
        { roomId, lockState: 'unlocked', txHash: entry.txHash },
        { qos: 1, source: `esp32-${roomId}` },
      );

      this.#logger.log(
        `[Door] Solenoid Kamar ${roomId} TERBUKA | Tx: ${shortHash(entry.txHash)} | Auto-relock dalam ${AUTO_RELOCK_MS / 1000} detik`,
        'success',
      );

      if (this.#enableTimers) {
        this.#later(() => {
          this.#updateNode(roomId, { lockState: 'locked' });
          this.#mqtt.publish(
            `dormchain/doors/${roomId}/ack`,
            { roomId, lockState: 'locked', reason: 'auto-relock' },
            { qos: 0, source: `esp32-${roomId}`, silent: true },
          );
          this.#logger.log(`[Door] Solenoid Kamar ${roomId} terkunci otomatis (auto-relock)`, 'info');
        }, AUTO_RELOCK_MS);
      }

      return { txHash: entry.txHash, blockNumber: entry.blockNumber };
    } catch (error) {
      const serviceError = wrapRpcError(error, `Buka Pintu Kamar ${roomId}`, this.#blockchain.rpcUrl);
      this.#logger.log(
        `[Door] Buka Pintu Kamar ${roomId} DITOLAK | ${serviceError.code}: ${serviceError.message}`,
        'error',
      );
      throw serviceError;
    }
  }

  /**
   * Simulasi ESP32 mempublikasikan tap kartu NFC ke topik MQTT `dormchain/doors/{roomId}/nfc`.
   * Subscriber Gateway akan menangkap paket tersebut, melakukan hashing SHA-256, dan menulis ke Hardhat.
   */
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
    const queued = !this.#isReachable(roomId);

    this.#mqtt.publish(
      `dormchain/doors/${roomId}/nfc`,
      {
        roomId,
        uid: holder.uid,
        uidHash: holder.uidHash,
        actorName: holder.name,
        direction,
        eventAt,
        fromAutoTraffic,
      },
      { qos: 1, source: `esp32-${roomId}` },
    );

    return { queued };
  }

  #handleIncomingMqttNfcTap(packet) {
    const { roomId, uid, actorName, direction, eventAt, fromAutoTraffic } = packet.payload ?? {};
    if (!roomId || !this.#state.nodes[roomId]) return;

    const computedHash = sha256Hex(uid ?? `ACCESS:nfc:${roomId}:${actorName}`);
    this.#updateNode(roomId, { presence: direction === 'in' ? 'inside' : 'outside' });
    this.#logger.log(
      `[NFC] Tap kartu Kamar ${roomId} (${actorName}) | SHA-256: 0x${shortHash(computedHash)} | Akses Diberikan`,
      'hashing',
    );

    const tapEvent = {
      roomId,
      name: actorName,
      uid,
      direction: direction === 'out' ? 'out' : 'in',
      method: 'nfc',
      eventAt: eventAt ?? Date.now(),
    };

    if (!this.#isReachable(roomId)) {
      this.#enqueueLocal(tapEvent);
      return;
    }

    void this.#sendRealtimeRecord(tapEvent).catch((error) => {
      this.#enqueueLocal({ ...tapEvent, reason: 'internet' });
      this.#emitError(error, 'Transaksi Akses Gagal Dikirim ke Hardhat');
      if (!fromAutoTraffic) {
        this.#logger.log(`[Blockchain] Fallback ke antrean lokal untuk Kamar ${roomId}`, 'queue');
      }
    });
  }

  #scheduleTraffic() {
    if (!this.#running || !this.#enableTimers) return;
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
            // Abaikan bila kredensial kamar baru saja dicabut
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

  startNfcSession(timeoutMs = ENROLLMENT_TIMEOUT_SECONDS * 1000) {
    if (this.#pendingNfcSession) {
      this.#logger.log('[NFC] Reader sibuk: sesi pendaftaran lain masih menunggu kartu', 'error');
      throw new ServiceError('BUSY', 'Reader sedang menunggu kartu lain.');
    }

    const safeTimeout = Math.max(2000, Math.min(Number(timeoutMs) || 30000, 120000));
    const sessionId = generateId('nfc');
    const timer = setTimeout(() => {
      if (this.#pendingNfcSession?.id === sessionId) {
        this.#clearNfcSession();
        this.#logger.log('[NFC] Sesi NFC TIMEOUT: tidak ada kartu terdeteksi dalam batas waktu', 'error');
        this.#emitEvent('nfc_timeout', { sessionId });
      }
    }, safeTimeout);
    this.#timers.add(timer);

    this.#pendingNfcSession = { id: sessionId, timer, startedAt: Date.now(), timeoutMs: safeTimeout };
    this.#mqtt.publish(
      'dormchain/reader/com4/session',
      { sessionId, action: 'WAIT_TAP', timeoutMs: safeTimeout },
      { qos: 1, source: 'gateway' },
    );
    this.#logger.log(
      `[NFC] Memulai sesi NFC (${sessionId})... Menunggu tap fisik (batas ${Math.round(safeTimeout / 1000)} dtk, reader USB ESP32 COM4)`,
      'process',
    );

    return { sessionId, timeoutMs: safeTimeout };
  }

  cancelNfcSession(reason = 'Sesi NFC dibatalkan oleh admin') {
    if (!this.#pendingNfcSession) return false;
    const { id } = this.#pendingNfcSession;
    this.#clearNfcSession();
    this.#logger.log(`[NFC] ${reason} (${id})`, 'info');
    return true;
  }

  #clearNfcSession() {
    if (!this.#pendingNfcSession) return;
    clearTimeout(this.#pendingNfcSession.timer);
    this.#timers.delete(this.#pendingNfcSession.timer);
    this.#pendingNfcSession = null;
  }

  simulateCardTap(customUid) {
    if (!this.#pendingNfcSession) {
      throw new ServiceError('NOT_FOUND', 'Tidak ada sesi pendaftaran NFC yang sedang menunggu kartu.');
    }
    const uid = customUid && typeof customUid === 'string' ? customUid.trim().toUpperCase() : generateCardUid();
    const sessionId = this.#pendingNfcSession.id;

    // Publish ke broker MQTT simulasi; subscriber reader akan membersihkan sesi & broadcast SSE `nfc_tap`
    this.#mqtt.publish(
      'dormchain/reader/com4/tap',
      { sessionId, uid, reader: 'ESP32-USB-COM4' },
      { qos: 1, source: 'nfc-reader-com4' },
    );

    return { sessionId, uid };
  }

  async registerCredential(payload, uid) {
    try {
      const clean = {
        name: sanitizeName(payload?.name),
        phone: sanitizePhone(payload?.phone),
        roomId: sanitizeEnum(payload?.roomId, this.#state.roomIds),
        role: sanitizeEnum(payload?.role, ROLE_VALUES),
        validUntil: sanitizeDate(payload?.validUntil),
      };

      if (clean.name.length < 3 || !clean.phone || !clean.roomId || !clean.role || !clean.validUntil) {
        throw new ServiceError('INVALID', 'Data pendaftaran tidak valid atau tidak lengkap.');
      }
      if (!uid || typeof uid !== 'string' || uid.trim().length < 4) {
        throw new ServiceError('INVALID', 'UID kartu NFC tidak valid.');
      }

      const cleanUid = uid.trim().toUpperCase();
      this.#assertInternet('Pendaftaran kartu');

      const { used, limit } = this.getQuota(clean.roomId, clean.role);
      if (used >= limit) {
        throw new ServiceError(
          'QUOTA_EXCEEDED',
          `Kuota ${ROLES[clean.role].label} Kamar ${clean.roomId} penuh (${used}/${limit}).`,
        );
      }

      if (this.#state.credentials.some((c) => c.uid === cleanUid && c.status === 'active')) {
        throw new ServiceError('DUPLICATE_UID', 'Kartu NFC ini sudah terdaftar pada pengguna aktif lain.');
      }

      this.#logger.log(
        `[NFC] Hashing UID kartu (${cleanUid}) dengan SHA-256 (Node.js crypto) untuk ${clean.name} (Kamar ${clean.roomId})...`,
        'hashing',
      );
      const uidHash = sha256Hex(cleanUid);
      const cardUidHashBytes32 = toBytes32Hash(uidHash);

      this.#logger.log(
        `[Blockchain] Signer menulis registerCredentialHash(${clean.roomId}, ${shortHash(cardUidHashBytes32)}, ${clean.role})...`,
        'process',
      );

      const { txHash, blockNumber } = await this.#blockchain.enqueueWrite(async () => {
        const contract = await this.#blockchain.getWriteContract();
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
        uid: cleanUid,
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

      this.#mqtt.publish(
        `dormchain/doors/${credential.roomId}/whitelist`,
        {
          action: 'ADD',
          roomId: credential.roomId,
          cardUidHash: cardUidHashBytes32,
          role: credential.role,
          txHash,
        },
        { qos: 1, source: 'gateway' },
      );

      this.#logger.log(
        `[Credential] Kartu aktif on-chain | ${credential.name} | Kamar ${credential.roomId} | ${ROLES[credential.role].label} | SHA-256: ${shortHash(cardUidHashBytes32)} | Blok #${blockNumber} | Tx: ${shortHash(txHash)}`,
        'success',
      );

      return credential;
    } catch (error) {
      const serviceError = wrapRpcError(error, 'Pendaftaran kartu NFC', this.#blockchain.rpcUrl);
      this.#logger.log(
        `[NFC] Pendaftaran kartu GAGAL | ${serviceError.code}: ${serviceError.message}`,
        'error',
      );
      throw serviceError;
    }
  }

  async revokeCredential(credentialId) {
    const target = this.#state.credentials.find((c) => c.id === credentialId);
    try {
      if (!target) throw new ServiceError('NOT_FOUND', 'Kredensial tidak ditemukan.');
      this.#assertInternet('Pencabutan akses');

      this.#logger.log(
        `[Credential] Mencabut akses ${target.name} (Kamar ${target.roomId}) via revokeCredentialHash()...`,
        'process',
      );

      const uidHash = target.uid ? sha256Hex(target.uid) : target.uidHash;
      const cardUidHashBytes32 = toBytes32Hash(uidHash);

      const { txHash, blockNumber } = await this.#blockchain.enqueueWrite(async () => {
        const contract = await this.#blockchain.getWriteContract();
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

      this.#mqtt.publish(
        `dormchain/doors/${target.roomId}/whitelist`,
        {
          action: 'REVOKE',
          roomId: target.roomId,
          cardUidHash: cardUidHashBytes32,
          txHash,
        },
        { qos: 1, source: 'gateway' },
      );

      this.#logger.log(
        `[Credential] Akses ${target.name} DICABUT on-chain | Blok #${blockNumber} | Tx: ${shortHash(txHash)}`,
        'success',
      );

      return { txHash, blockNumber };
    } catch (error) {
      const serviceError = wrapRpcError(error, 'Pencabutan akses kartu', this.#blockchain.rpcUrl);
      this.#logger.log(
        `[Credential] Pencabutan akses GAGAL | ${serviceError.code}: ${serviceError.message}`,
        'error',
      );
      throw serviceError;
    }
  }
}
