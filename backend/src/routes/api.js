import { Router } from 'express';
import { sha256Hex, toBytes32Hash } from '../utils/crypto.js';
import { ServiceError } from '../utils/errors.js';

const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

/**
 * REST API & Server-Sent Events (SSE) router untuk DormChain Backend Gateway.
 */
export function createApiRouter({ gatewayService, mqttBroker }) {
  const router = Router();

  // ---------------------------------------------------------------- health
  router.get('/health', (_req, res) => {
    res.json(gatewayService.getHealth());
  });

  // ----------------------------------------------------------- state & SSE
  router.get('/state', (_req, res) => {
    res.json(gatewayService.getState());
  });

  router.get('/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const sendSse = (event, data) => {
      res.write(`event: ${event}\n`);
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    // Kirim snapshot state awal segera setelah klien terhubung
    sendSse('state', gatewayService.getState());

    const unsubState = gatewayService.subscribeState((snapshot) => sendSse('state', snapshot));
    const unsubEvent = gatewayService.subscribeEvent((eventName, payload) =>
      sendSse(eventName, payload),
    );
    const unsubError = gatewayService.subscribeError((err) => sendSse('gateway_error', err));

    const heartbeat = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 25_000);

    req.on('close', () => {
      clearInterval(heartbeat);
      unsubState();
      unsubEvent();
      unsubError();
    });
  });

  // ----------------------------------------------------------------- doors
  router.get('/doors', (_req, res) => {
    const state = gatewayService.getState();
    res.json({
      roomIds: state.roomIds,
      nodes: state.nodes,
    });
  });

  router.post(
    '/doors/:roomId/unlock',
    asyncHandler(async (req, res) => {
      const result = await gatewayService.unlockDoor(req.params.roomId);
      res.json(result);
    }),
  );

  router.post(
    '/doors/:roomId/ping',
    asyncHandler(async (req, res) => {
      const result = await gatewayService.pingNode(req.params.roomId);
      res.json(result);
    }),
  );

  router.post('/doors/:roomId/tap', (req, res) => {
    const result = gatewayService.simulateTap(req.params.roomId);
    res.json(result);
  });

  // ----------------------------------------------------------- credentials
  router.get('/credentials', (req, res) => {
    const { roomId, status } = req.query;
    let items = gatewayService.getState().credentials;
    if (roomId) items = items.filter((c) => c.roomId === String(roomId));
    if (status) items = items.filter((c) => c.status === String(status));
    res.json({ total: items.length, credentials: items });
  });

  router.post(
    '/credentials',
    asyncHandler(async (req, res) => {
      const { uid, ...payload } = req.body ?? {};
      const credential = await gatewayService.registerCredential(payload, uid);
      res.status(201).json(credential);
    }),
  );

  router.post(
    '/credentials/:id/revoke',
    asyncHandler(async (req, res) => {
      const result = await gatewayService.revokeCredential(req.params.id);
      res.json(result);
    }),
  );

  // ------------------------------------------------------------ NFC reader
  router.post('/nfc/session', (req, res) => {
    const { timeoutMs } = req.body ?? {};
    const session = gatewayService.startNfcSession(timeoutMs);
    res.status(201).json(session);
  });

  router.delete('/nfc/session', (_req, res) => {
    const cancelled = gatewayService.cancelNfcSession();
    res.json({ cancelled });
  });

  router.post('/nfc/simulate-tap', (req, res) => {
    const { uid } = req.body ?? {};
    const result = gatewayService.simulateCardTap(uid);
    res.json(result);
  });

  // ---------------------------------------------------- audit, MQTT & hash
  router.get('/audit', (req, res) => {
    const { roomId, syncMode, limit } = req.query;
    let entries = gatewayService.getState().auditLog;
    if (roomId) entries = entries.filter((e) => e.roomId === String(roomId));
    if (syncMode) entries = entries.filter((e) => e.syncMode === String(syncMode));
    const total = entries.length;
    if (limit) {
      const n = Math.max(1, Math.min(Number(limit) || 50, 500));
      entries = entries.slice(0, n);
    }
    res.json({ total, entries });
  });

  router.get('/mqtt/messages', (req, res) => {
    const limit = Number(req.query.limit) || 30;
    res.json({
      stats: mqttBroker.getStats(),
      messages: mqttBroker.getRecentMessages(limit),
    });
  });

  router.post('/hash/sha256', (req, res) => {
    const input = req.body?.uid ?? req.body?.input;
    if (typeof input !== 'string' || input.trim().length === 0) {
      throw new ServiceError('INVALID', 'Field "uid" atau "input" wajib berupa string tidak kosong.');
    }
    const clean = input.trim();
    const hex = sha256Hex(clean);
    res.json({
      algorithm: 'SHA-256',
      input: clean,
      hex,
      bytes32: toBytes32Hash(hex),
    });
  });

  // ------------------------------------------------------------ simulation
  router.post('/simulation/internet', (req, res) => {
    if (typeof req.body?.online !== 'boolean') {
      throw new ServiceError('INVALID', 'Field "online" wajib berupa boolean.');
    }
    const result = gatewayService.setInternet(req.body.online);
    res.json(result);
  });

  router.post('/simulation/auto-traffic', (req, res) => {
    if (typeof req.body?.enabled !== 'boolean') {
      throw new ServiceError('INVALID', 'Field "enabled" wajib berupa boolean.');
    }
    const result = gatewayService.setAutoTraffic(req.body.enabled);
    res.json(result);
  });

  router.post(
    '/simulation/reset',
    asyncHandler(async (_req, res) => {
      const state = await gatewayService.reset();
      res.json({ ok: true, blockNumber: state.ledger.blockNumber });
    }),
  );

  return router;
}
