# DormChain Node.js IoT Gateway Backend (`backend/`)

Layanan backend **Node.js + Express + Ethers.js v6** yang bertindak sebagai **IoT Gateway & Blockchain Signer** resmi antara perangkat ESP32 SmartDoor NFC (simulasi MQTT), smart contract `DormChainAudit` di Hardhat lokal, dan Web Dashboard React.

## Peran Utama

1. **Gateway Signer Smart Contract**: Menandatangani seluruh transaksi tulis (`recordAccess`, `recordOfflineBatch`, `registerCredentialHash`, `revokeCredentialHash`) di sisi server Node.js memakai antrean FIFO (`enqueueWrite`) agar nonce transaksi aman.
2. **SHA-256 Hashing Native (`node:crypto`)**: Seluruh UID kartu MIFARE di-hash menjadi digest SHA-256 (`bytes32`) di backend sebelum dikirim ke smart contract.
3. **MQTT Broker Simulator (`src/mqtt/mqttBrokerSim.js`)**: Mengelola pub/sub topik IoT (`dormchain/doors/{roomId}/nfc`, `/cmd`, `/ack`, `/whitelist`, `/telemetry`, dan `dormchain/reader/com4/*`) serta menyimpan histori paket yang dapat diinspeksi melalui `GET /api/mqtt/messages`.
4. **Store-and-Forward Queue**: Menampung event tap saat internet/node luring lalu menyinkronkannya secara batch (`recordOfflineBatch`) ketika koneksi pulih.
5. **REST API + Server-Sent Events (SSE)**: Menyediakan API kontrol & stream real-time (`/api/events`) ke dashboard frontend.

## Menjalankan Backend

```powershell
cd backend
npm install
npm run dev
```

Server berjalan di `http://127.0.0.1:4000`.

## Endpoint Utama

| Method | Endpoint | Deskripsi |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Status backend, RPC Hardhat, signer, dan broker MQTT |
| `GET` | `/api/state` | Snapshot lengkap state pintu, kredensial, audit log, dan antrean lokal |
| `GET` | `/api/events` | Stream SSE real-time untuk pembaruan dashboard |
| `POST` | `/api/doors/:roomId/unlock` | Kirim perintah buka pintu via MQTT + catat `recordAccess` on-chain |
| `POST` | `/api/doors/:roomId/ping` | Pulihkan node luring & flush antrean via `recordOfflineBatch` |
| `POST` | `/api/doors/:roomId/tap` | Simulasi tap kartu NFC fisik pada pintu via topik MQTT |
| `POST` | `/api/credentials` | Hash UID kartu (SHA-256) + daftarkan via `registerCredentialHash` |
| `POST` | `/api/credentials/:id/revoke` | Cabut kredensial via `revokeCredentialHash` + MQTT whitelist revoke |
| `GET` | `/api/audit` | Riwayat log audit on-chain |
| `GET` | `/api/mqtt/messages` | Histori paket pub/sub MQTT simulasi |
| `POST` | `/api/hash/sha256` | Utilitas verifikasi digest SHA-256 & `bytes32` dari UID kartu |

## Pengujian

```powershell
cd backend
npm test
```
