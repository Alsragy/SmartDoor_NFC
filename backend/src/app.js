import cors from 'cors';
import express from 'express';
import { createApiRouter } from './routes/api.js';
import { ServiceError } from './utils/errors.js';

/**
 * Factory aplikasi Express DormChain Backend.
 * Dipisahkan dari `index.js` agar mudah diuji secara otomatis tanpa perlu membuka port tetap.
 */
export function createApp({ gatewayService, mqttBroker, corsOrigin = true }) {
  const app = express();

  app.disable('x-powered-by');
  app.use(
    cors({
      origin: corsOrigin,
      methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type'],
    }),
  );
  app.use(express.json({ limit: '64kb' }));

  app.get('/', (_req, res) => {
    res.json({
      name: 'DormChain Node.js IoT Gateway Backend',
      status: 'running',
      endpoints: {
        health: 'GET /api/health',
        state: 'GET /api/state',
        events: 'GET /api/events (SSE)',
        doors: 'GET /api/doors',
        unlockDoor: 'POST /api/doors/:roomId/unlock',
        pingNode: 'POST /api/doors/:roomId/ping',
        simulateTap: 'POST /api/doors/:roomId/tap',
        credentials: 'GET/POST /api/credentials',
        revokeCredential: 'POST /api/credentials/:id/revoke',
        audit: 'GET /api/audit',
        mqttMessages: 'GET /api/mqtt/messages',
        sha256: 'POST /api/hash/sha256',
      },
    });
  });

  app.use('/api', createApiRouter({ gatewayService, mqttBroker }));

  // 404 handler untuk rute API tidak dikenal
  app.use((req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: `Endpoint ${req.method} ${req.originalUrl} tidak ditemukan.`,
      },
    });
  });

  // Error handler terpusat (ServiceError -> JSON bersih)
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof ServiceError) {
      res.status(err.statusCode).json({
        error: {
          code: err.code,
          message: err.message,
        },
      });
      return;
    }

    if (err?.type === 'entity.parse.failed') {
      res.status(400).json({
        error: {
          code: 'INVALID',
          message: 'Body JSON tidak valid.',
        },
      });
      return;
    }

    res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: err?.message || 'Terjadi kesalahan internal pada server backend.',
      },
    });
  });

  return app;
}
