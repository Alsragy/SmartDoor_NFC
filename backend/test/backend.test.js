import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { MqttBrokerSimulator, matchMqttTopic } from '../src/mqtt/mqttBrokerSim.js';
import { GatewayService } from '../src/services/gatewayService.js';
import { sha256Bytes32, sha256Hex, toBytes32Hash } from '../src/utils/crypto.js';
import { createLogger } from '../src/utils/logger.js';
import { isoDateFromNow } from '../src/utils/sanitize.js';

function createMockBlockchainClient() {
  const records = [];
  const registeredCredentials = new Map();
  let blockNumber = 1;
  let txSeq = 1;

  const nextTx = (fn) => {
    const num = txSeq++;
    const hash = `0x${crypto.createHash('sha256').update(`mock_tx_${num}`).digest('hex')}`;
    const bn = ++blockNumber;
    fn(bn, hash);
    return {
      hash,
      wait: async () => ({ hash, blockNumber: bn }),
    };
  };

  const contract = {
    filters: {
      AccessRecorded: () => 'AccessRecorded',
    },
    async getRecordsCount() {
      return BigInt(records.length);
    },
    async getRecords(offset, limit) {
      return records.slice(offset, offset + limit);
    },
    async queryFilter() {
      return records.map((rec) => ({
        args: { id: rec.id },
        transactionHash: rec._txHash,
        blockNumber: rec._blockNumber,
      }));
    },
    async recordAccess(doorId, cardUidHash, actorName, direction, deviceTimestamp, syncMode) {
      return nextTx((bn, hash) => {
        records.push({
          id: BigInt(records.length),
          doorId,
          cardUidHash,
          actorName,
          direction: BigInt(direction),
          deviceTimestamp: BigInt(deviceTimestamp),
          blockTimestamp: BigInt(Math.floor(Date.now() / 1000)),
          syncMode: BigInt(syncMode),
          _txHash: hash,
          _blockNumber: bn,
        });
      });
    },
    async recordOfflineBatch(doorIds, cardUidHashes, actorNames, directions, deviceTimestamps) {
      return nextTx((bn, hash) => {
        for (let i = 0; i < doorIds.length; i++) {
          records.push({
            id: BigInt(records.length),
            doorId: doorIds[i],
            cardUidHash: cardUidHashes[i],
            actorName: actorNames[i],
            direction: BigInt(directions[i]),
            deviceTimestamp: BigInt(deviceTimestamps[i]),
            blockTimestamp: BigInt(Math.floor(Date.now() / 1000)),
            syncMode: 1n,
            _txHash: hash,
            _blockNumber: bn,
          });
        }
      });
    },
    async registerCredentialHash(doorId, cardUidHash, role) {
      return nextTx(() => {
        registeredCredentials.set(`${doorId}:${cardUidHash}`, { active: true, role });
      });
    },
    async revokeCredentialHash(doorId, cardUidHash) {
      return nextTx(() => {
        registeredCredentials.set(`${doorId}:${cardUidHash}`, { active: false });
      });
    },
  };

  let writeQueue = Promise.resolve();

  return {
    rpcUrl: 'http://127.0.0.1:8545',
    records,
    registeredCredentials,
    loadArtifact: () => ({
      address: '0x5FbDB2315678afecb367f032d93F642f64180aa3',
      abi: [],
    }),
    getReadContract: async () => contract,
    getWriteContract: async () => contract,
    enqueueWrite(task) {
      const next = writeQueue.then(task, task);
      writeQueue = next.catch(() => {});
      return next;
    },
    ping: async () => ({
      chainId: 31337,
      blockNumber,
      contractAddress: '0x5FbDB2315678afecb367f032d93F642f64180aa3',
      signerAddress: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
      pingMs: 2,
    }),
    destroy: () => {},
  };
}

async function startTestServer() {
  const logger = createLogger({ silent: true });
  const mqttBroker = new MqttBrokerSimulator({ logger });
  const blockchainClient = createMockBlockchainClient();
  const gatewayService = new GatewayService({
    blockchainClient,
    mqttBroker,
    logger,
    autoTraffic: false,
    enableTimers: false,
  });

  await gatewayService.start();
  const app = createApp({ gatewayService, mqttBroker, corsOrigin: true });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const cleanup = async () => {
    gatewayService.stop();
    await new Promise((resolve) => server.close(resolve));
  };

  return { baseUrl, gatewayService, mqttBroker, blockchainClient, cleanup };
}

test('SHA-256 hashing menghasilkan digest deterministik 32-byte (bytes32)', () => {
  const uid = '04:A2:8F:9C';
  const expected = crypto.createHash('sha256').update(uid).digest('hex');

  assert.equal(sha256Hex(uid), expected);
  assert.equal(sha256Bytes32(uid), `0x${expected}`);
  assert.equal(toBytes32Hash(`0x${expected.toUpperCase()}`), `0x${expected}`);
  assert.throws(() => toBytes32Hash('not-a-hash'), /Format hash SHA-256 tidak valid/);
});

test('MqttBrokerSimulator mendukung wildcard (+ dan #), retained message, dan histori', () => {
  assert.equal(matchMqttTopic('dormchain/doors/+/nfc', 'dormchain/doors/101/nfc'), true);
  assert.equal(matchMqttTopic('dormchain/doors/+/nfc', 'dormchain/doors/101/cmd'), false);
  assert.equal(matchMqttTopic('dormchain/#', 'dormchain/doors/101/telemetry'), true);

  const broker = new MqttBrokerSimulator();
  const received = [];

  broker.publish('dormchain/gateway/status', { online: true }, { retain: true, silent: true });
  const unsub = broker.subscribe('dormchain/gateway/+', (pkt) => received.push(pkt));
  assert.equal(received.length, 1);
  assert.deepEqual(received[0].payload, { online: true });

  broker.publish('dormchain/gateway/ping', { ok: true }, { silent: true });
  assert.equal(received.length, 2);
  assert.equal(broker.getRecentMessages(10).length, 2);
  unsub();
});

test('REST API: health, SHA-256, remote unlock, offline batch sync, dan registrasi/pencabutan kartu', async () => {
  const ctx = await startTestServer();
  try {
    // 1. Health & state
    const healthRes = await fetch(`${ctx.baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert.equal(health.rpcReady, true);

    // 2. Endpoint utilitas SHA-256
    const hashRes = await fetch(`${ctx.baseUrl}/api/hash/sha256`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uid: '04:A2:8F:9C' }),
    });
    assert.equal(hashRes.status, 200);
    const hashData = await hashRes.json();
    assert.equal(hashData.bytes32, sha256Bytes32('04:A2:8F:9C'));

    // 3. Remote unlock kamar 101 -> MQTT cmd + recordAccess on-chain
    const unlockRes = await fetch(`${ctx.baseUrl}/api/doors/101/unlock`, { method: 'POST' });
    assert.equal(unlockRes.status, 200);
    const unlockData = await unlockRes.json();
    assert.match(unlockData.txHash, /^0x[0-9a-f]{64}$/);
    assert.equal(ctx.blockchainClient.records.length, 1);

    // 4. Simulasi Internet OFF -> Tap kartu masuk antrean -> Internet ON -> recordOfflineBatch
    await fetch(`${ctx.baseUrl}/api/simulation/internet`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ online: false }),
    });

    const tapRes = await fetch(`${ctx.baseUrl}/api/doors/101/tap`, { method: 'POST' });
    assert.equal(tapRes.status, 200);
    const tapData = await tapRes.json();
    assert.equal(tapData.queued, true);

    const stateWhileOffline = await (await fetch(`${ctx.baseUrl}/api/state`)).json();
    assert.equal(stateWhileOffline.localQueue.length, 1);

    await fetch(`${ctx.baseUrl}/api/simulation/internet`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ online: true }),
    });

    // Beri sedikit waktu agar async flush selesai
    await new Promise((r) => setTimeout(r, 40));

    const auditAfterSync = await (await fetch(`${ctx.baseUrl}/api/audit`)).json();
    assert.equal(auditAfterSync.total, 2);
    assert.equal(
      auditAfterSync.entries.some((e) => e.syncMode === 'offline' && e.roomId === '101'),
      true,
    );

    // 5. Sesi NFC + Registrasi kredensial baru di kamar kosong (105) + Pencabutan
    const sessionRes = await fetch(`${ctx.baseUrl}/api/nfc/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ timeoutMs: 10000 }),
    });
    assert.equal(sessionRes.status, 201);

    const simTapRes = await fetch(`${ctx.baseUrl}/api/nfc/simulate-tap`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uid: '04:DE:AD:BE' }),
    });
    assert.equal(simTapRes.status, 200);
    const { uid } = await simTapRes.json();
    assert.equal(uid, '04:DE:AD:BE');

    const regRes = await fetch(`${ctx.baseUrl}/api/credentials`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Dewi Anggraini',
        phone: '+62 812-1111-2222',
        roomId: '105',
        role: 'resident',
        validUntil: isoDateFromNow(90),
        uid,
      }),
    });
    assert.equal(regRes.status, 201);
    const cred = await regRes.json();
    assert.equal(cred.uidHash, sha256Hex('04:DE:AD:BE'));
    assert.equal(
      ctx.blockchainClient.registeredCredentials.get(`105:${sha256Bytes32('04:DE:AD:BE')}`)?.active,
      true,
    );

    const revokeRes = await fetch(`${ctx.baseUrl}/api/credentials/${cred.id}/revoke`, {
      method: 'POST',
    });
    assert.equal(revokeRes.status, 200);
    assert.equal(
      ctx.blockchainClient.registeredCredentials.get(`105:${sha256Bytes32('04:DE:AD:BE')}`)?.active,
      false,
    );

    // 6. Verifikasi histori paket MQTT
    const mqttRes = await fetch(`${ctx.baseUrl}/api/mqtt/messages?limit=50`);
    assert.equal(mqttRes.status, 200);
    const mqttData = await mqttRes.json();
    const topics = mqttData.messages.map((m) => m.topic);
    assert.equal(topics.includes('dormchain/doors/101/cmd'), true);
    assert.equal(topics.includes('dormchain/doors/101/nfc'), true);
    assert.equal(topics.includes('dormchain/doors/105/whitelist'), true);
  } finally {
    await ctx.cleanup();
  }
});
