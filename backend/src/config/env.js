import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKEND_ROOT = path.resolve(__dirname, '../..');

function parseOrigins(raw) {
  if (!raw || raw.trim() === '*') return true;
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseBool(raw, fallback = true) {
  if (raw === undefined || raw === '') return fallback;
  return !['0', 'false', 'no', 'off'].includes(String(raw).trim().toLowerCase());
}

export const env = Object.freeze({
  port: Number(process.env.PORT) || 4000,
  host: process.env.HOST || '127.0.0.1',
  corsOrigin: parseOrigins(process.env.CORS_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173'),
  hardhatRpcUrl: process.env.HARDHAT_RPC_URL || 'http://127.0.0.1:8545',
  gatewayPrivateKey: (process.env.GATEWAY_PRIVATE_KEY || '').trim(),
  mqttBrokerLabel: process.env.MQTT_BROKER_LABEL || 'mqtts://sim-broker.dormchain.local:8883',
  autoTrafficEnabled: parseBool(process.env.AUTO_TRAFFIC_ENABLED, true),
  artifactPaths: [
    path.resolve(BACKEND_ROOT, 'src/blockchain/dormChainArtifact.json'),
    path.resolve(BACKEND_ROOT, '../frontend/src/blockchain/dormChainArtifact.json'),
  ],
});
