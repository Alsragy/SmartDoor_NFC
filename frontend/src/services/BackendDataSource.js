import { ROLES } from '../config/constants.js';
import { DEFAULT_CONFIG, getConfig } from '../config/runtime.js';
import { ServiceError } from './contract.js';
import { createSeedState } from './mockData.js';

export const DEFAULT_API_URL = DEFAULT_CONFIG.apiUrl;

const ERROR_TOAST_COOLDOWN_MS = 6000;
const SSE_RETRY_MS = 3000;

function createInitialBackendState() {
  const seed = createSeedState();
  return {
    ...seed,
    ledger: {
      network: 'Node.js Backend Gateway -> Hardhat (31337)',
      blockNumber: 0,
      contractAddress: '0x0000000000000000000000000000000000000000',
      pingMs: 0,
      lastFlush: null,
    },
    auditLog: [],
    localQueue: [],
  };
}

/**
 * Adapter DataSource yang menghubungkan Web Dashboard ke Node.js Backend Gateway
 * (`backend/`) melalui REST API + Server-Sent Events (SSE).
 *
 * Seluruh hashing SHA-256, simulasi MQTT pub/sub, antrean store-and-forward, dan
 * penandatanganan transaksi smart contract `DormChainAudit` dilakukan di Node.js backend.
 *
 * @implements {import('./contract.js').DataSource}
 */
export class BackendDataSource {
  capabilities = Object.freeze({ simulation: true });

  #apiUrl;
  #state;
  #listeners = new Set();
  #errorListeners = new Set();
  #eventSource = null;
  #reconnectTimer = null;
  #running = false;
  #connected = false;
  #lastErrorToastAt = 0;
  #pendingTap = null;

  constructor(apiUrl) {
    const resolved = apiUrl ?? getConfig().apiUrl ?? DEFAULT_API_URL;
    this.#apiUrl = String(resolved).replace(/\/+$/, '');
    this.#state = createInitialBackendState();
  }

  // ------------------------------------------------------------------ store

  subscribe = (listener) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  subscribeError = (listener) => {
    this.#errorListeners.add(listener);
    return () => this.#errorListeners.delete(listener);
  };

  getState = () => this.#state;

  #setState(nextState) {
    this.#state = nextState;
    this.#listeners.forEach((listener) => listener());
  }

  #patchState(producer) {
    this.#state = { ...this.#state, ...producer(this.#state) };
    this.#listeners.forEach((listener) => listener());
  }

  #emitError(error, title = 'Koneksi Node.js Backend Bermasalah', { throttle = false } = {}) {
    const now = Date.now();
    if (throttle && now - this.#lastErrorToastAt < ERROR_TOAST_COOLDOWN_MS) return;
    this.#lastErrorToastAt = now;

    const code = error?.code ?? 'OFFLINE';
    const message =
      error?.message ||
      `Backend Node.js di ${this.#apiUrl} tidak dapat dijangkau. Pastikan "npm run dev" di folder backend/ sedang berjalan.`;

    this.#errorListeners.forEach((listener) => listener({ code, title, message }));
  }

  // -------------------------------------------------------------- HTTP / SSE

  async #request(path, { method = 'GET', body } = {}) {
    let response;
    try {
      response = await fetch(`${this.#apiUrl}${path}`, {
        method,
        headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new ServiceError(
        'OFFLINE',
        `Backend Node.js di ${this.#apiUrl} tidak dapat dijangkau. Pastikan server backend sedang berjalan.`,
      );
    }

    const contentType = response.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await response.json() : null;

    if (!response.ok) {
      const errCode = data?.error?.code || (response.status >= 500 ? 'OFFLINE' : 'INVALID');
      const errMsg = data?.error?.message || `Permintaan gagal dengan status HTTP ${response.status}.`;
      throw new ServiceError(errCode, errMsg);
    }

    return data;
  }

  async #fetchInitialState() {
    try {
      const snapshot = await this.#request('/api/state');
      if (this.#running && snapshot) {
        this.#connected = true;
        this.#setState(snapshot);
      }
    } catch (error) {
      this.#connected = false;
      this.#emitError(error, 'Server Backend Node.js Belum Berjalan', { throttle: true });
    }
  }

  #connectEventStream() {
    if (!this.#running || typeof EventSource === 'undefined') return;
    this.#closeEventStream();

    const es = new EventSource(`${this.#apiUrl}/api/events`);
    this.#eventSource = es;

    es.addEventListener('state', (event) => {
      try {
        const snapshot = JSON.parse(event.data);
        this.#connected = true;
        this.#setState(snapshot);
      } catch {
        // Abaikan payload malformed
      }
    });

    es.addEventListener('nfc_tap', (event) => {
      try {
        const { uid } = JSON.parse(event.data);
        if (uid && this.#pendingTap) {
          this.#pendingTap.resolve({ uid });
        }
      } catch {
        // Abaikan payload malformed
      }
    });

    es.addEventListener('nfc_timeout', () => {
      if (this.#pendingTap) {
        this.#pendingTap.reject(
          new ServiceError('TIMEOUT', 'Tidak ada kartu terdeteksi dalam batas waktu.'),
        );
      }
    });

    es.addEventListener('gateway_error', (event) => {
      try {
        const err = JSON.parse(event.data);
        this.#emitError(err, err.title || 'Koneksi Blockchain Hardhat Bermasalah', {
          throttle: true,
        });
      } catch {
        // Abaikan
      }
    });

    es.onerror = () => {
      if (!this.#running) return;
      const wasConnected = this.#connected;
      this.#connected = false;
      this.#closeEventStream();
      if (wasConnected) {
        this.#emitError(
          new ServiceError('OFFLINE', `Koneksi real-time ke backend (${this.#apiUrl}) terputus. Mencoba menyambung ulang...`),
          'Koneksi Backend Terputus',
          { throttle: true },
        );
      }
      this.#reconnectTimer = setTimeout(() => {
        if (this.#running) this.#connectEventStream();
      }, SSE_RETRY_MS);
    };
  }

  #closeEventStream() {
    if (this.#reconnectTimer) {
      clearTimeout(this.#reconnectTimer);
      this.#reconnectTimer = null;
    }
    if (this.#eventSource) {
      this.#eventSource.close();
      this.#eventSource = null;
    }
  }

  // -------------------------------------------------------------- lifecycle

  start() {
    if (this.#running) return;
    this.#running = true;
    void this.#fetchInitialState();
    this.#connectEventStream();
  }

  stop() {
    this.#running = false;
    this.#connected = false;
    this.#closeEventStream();
    this.#pendingTap?.reject(new ServiceError('ABORTED', 'Layanan dihentikan.'));
    this.#pendingTap = null;
  }

  reset() {
    void this.#request('/api/simulation/reset', { method: 'POST' })
      .then(() => this.#fetchInitialState())
      .catch((error) => this.#emitError(error, 'Gagal Reset Simulasi Backend'));
  }

  // ----------------------------------------------------------- connectivity

  setInternet(online) {
    const nextOnline = Boolean(online);
    const estimatedFlushed = nextOnline
      ? this.#state.localQueue.filter((e) => Boolean(this.#state.nodes[e.roomId]?.hardwareOnline))
          .length
      : 0;

    this.#patchState(() => ({ internetOnline: nextOnline }));

    void this.#request('/api/simulation/internet', {
      method: 'POST',
      body: { online: nextOnline },
    }).catch((error) => {
      this.#emitError(error, 'Gagal Mengubah Status Internet Simulasi');
    });

    return { flushed: estimatedFlushed };
  }

  setAutoTraffic(enabled) {
    const next = Boolean(enabled);
    this.#patchState(() => ({ autoTraffic: next }));

    void this.#request('/api/simulation/auto-traffic', {
      method: 'POST',
      body: { enabled: next },
    }).catch((error) => {
      this.#emitError(error, 'Gagal Mengubah Pengaturan Auto-Traffic');
    });
  }

  async pingNode(roomId) {
    return this.#request(`/api/doors/${encodeURIComponent(roomId)}/ping`, { method: 'POST' });
  }

  // ----------------------------------------------------------------- doors

  async unlockDoor(roomId) {
    return this.#request(`/api/doors/${encodeURIComponent(roomId)}/unlock`, { method: 'POST' });
  }

  simulateTap(roomId) {
    const node = this.#state.nodes[roomId];
    if (!node) {
      throw new ServiceError('NOT_FOUND', `Kamar ${roomId} tidak ditemukan.`);
    }
    const activeCreds = this.#state.credentials.filter(
      (c) => c.roomId === roomId && c.status === 'active',
    );
    if (activeCreds.length === 0) {
      throw new ServiceError('NOT_FOUND', `Kamar ${roomId} belum punya kredensial aktif.`);
    }

    const queued = !(this.#state.internetOnline && Boolean(node.hardwareOnline));

    void this.#request(`/api/doors/${encodeURIComponent(roomId)}/tap`, { method: 'POST' }).catch(
      (error) => {
        this.#emitError(error, `Simulasi Tap Kamar ${roomId} Gagal`);
      },
    );

    return { queued };
  }

  // ----------------------------------------------------------- credentials

  getQuota(roomId, role) {
    const used = this.#state.credentials.filter(
      (c) => c.roomId === roomId && c.status === 'active' && c.role === role,
    ).length;
    return { used, limit: ROLES[role]?.limit ?? 0 };
  }

  waitForCardTap({ timeoutMs, signal }) {
    if (this.#pendingTap) {
      return Promise.reject(new ServiceError('BUSY', 'Reader sedang menunggu kartu lain.'));
    }

    return new Promise((resolve, reject) => {
      let settled = false;

      const cleanup = () => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        this.#pendingTap = null;
      };

      const finishResolve = (value) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value);
      };

      const finishReject = (error) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(error);
      };

      const onAbort = () => {
        void this.#request('/api/nfc/session', { method: 'DELETE' }).catch(() => {});
        finishReject(new ServiceError('ABORTED', 'Pendaftaran dibatalkan.'));
      };

      const timer = setTimeout(() => {
        void this.#request('/api/nfc/session', { method: 'DELETE' }).catch(() => {});
        finishReject(new ServiceError('TIMEOUT', 'Tidak ada kartu terdeteksi dalam batas waktu.'));
      }, timeoutMs);

      if (signal?.aborted) return onAbort();
      signal?.addEventListener('abort', onAbort, { once: true });

      this.#pendingTap = {
        resolve: finishResolve,
        reject: finishReject,
      };

      void this.#request('/api/nfc/session', {
        method: 'POST',
        body: { timeoutMs },
      }).catch((error) => {
        finishReject(error);
      });
    });
  }

  simulateCardTap() {
    if (!this.#pendingTap) return false;
    void this.#request('/api/nfc/simulate-tap', { method: 'POST' })
      .then((res) => {
        if (res?.uid && this.#pendingTap) {
          this.#pendingTap.resolve({ uid: res.uid });
        }
      })
      .catch((error) => {
        if (this.#pendingTap) {
          this.#pendingTap.reject(error);
        } else {
          this.#emitError(error, 'Simulasi Tap Reader NFC Gagal');
        }
      });
    return true;
  }

  async registerCredential(payload, uid) {
    return this.#request('/api/credentials', {
      method: 'POST',
      body: { ...payload, uid },
    });
  }

  async revokeCredential(credentialId) {
    return this.#request(`/api/credentials/${encodeURIComponent(credentialId)}/revoke`, {
      method: 'POST',
    });
  }
}
