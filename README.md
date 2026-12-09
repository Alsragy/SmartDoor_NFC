# DormChain — SmartDoor NFC & Local EVM Audit Ledger

Proyek **DormChain** mengintegrasikan dashboard manajemen kunci pintu pintar NFC berbasis IoT (simulasi 24 node ESP32 Mesh, pembaca kartu MIFARE, baterai UPS, dan antrean *store-and-forward* luring) dengan buku besar audit *append-only* pada jaringan blockchain lokal **Hardhat (EVM)**.

Seluruh UID kartu fisik di-hash menggunakan **SHA-256** sebelum dicatat ke smart contract demi menjaga privasi penghuni.

---

## Struktur Folder

```text
SmartDoor_NFC/
├── blockchain/                         # Proyek Hardhat (Solidity 0.8.24 + Ethers.js v6)
│   ├── contracts/
│   │   └── DormChainAudit.sol          # Smart contract append-only audit & kredensial NFC
│   ├── scripts/
│   │   ├── deploy.js                   # Deploy kontrak & auto-export ABI/alamat ke backend & frontend
│   │   └── smoke.js                    # Uji cepat transaksi pada jaringan lokal
│   ├── test/
│   │   └── DormChainAudit.test.js      # Unit test bukti audit (Chai / Hardhat)
│   ├── hardhat.config.js               # Konfigurasi Solidity 0.8.24 & localhost (31337)
│   └── package.json
├── backend/                            # Node.js Backend IoT Gateway (Express + SSE + Ethers.js v6)
│   ├── src/
│   │   ├── blockchain/
│   │   │   ├── dormChainArtifact.json  # Dihasilkan otomatis oleh blockchain/scripts/deploy.js
│   │   │   └── blockchainClient.js     # JsonRpcProvider, Gateway Signer & FIFO write queue
│   │   ├── mqtt/
│   │   │   └── mqttBrokerSim.js        # Simulator Broker MQTT (pub/sub wildcard, retain, histori)
│   │   ├── services/
│   │   │   ├── gatewayService.js       # Orkestrasi MQTT -> SHA-256 -> Store-and-Forward -> Hardhat
│   │   │   └── seedData.js             # Seed awal 24 node ESP32 & kredensial SHA-256
│   │   ├── routes/
│   │   │   └── api.js                  # REST API & SSE real-time stream (/api/events)
│   │   ├── utils/                      # SHA-256 native crypto, sanitasi, error & logger terminal
│   │   ├── app.js                      # Factory Express app
│   │   └── index.js                    # Entry point server HTTP (port 4000)
│   ├── test/
│   │   └── backend.test.js             # Unit & integration test (node:test)
│   ├── .env.example
│   └── package.json
└── frontend/                           # Dashboard Admin (Vite + React 19 + Tailwind CSS v4)
    ├── src/
    │   ├── blockchain/
    │   │   └── dormChainArtifact.json  # Dihasilkan otomatis oleh scripts/deploy.js
    │   ├── services/
    │   │   ├── contract.js             # Kontrak antarmuka DataSource & ServiceError
    │   │   ├── dataSource.js           # Pemilih adapter ('backend' | 'hardhat' | 'simulation')
    │   │   ├── BackendDataSource.js    # Adapter REST + SSE ke Node.js Backend Gateway (default)
    │   │   ├── hardhatClient.js        # Helper JsonRpcProvider & signer lokal Hardhat
    │   │   ├── HardhatDataSource.js    # Adapter hybrid IoT simulasi + Hardhat langsung
    │   │   └── SimulationService.js    # Adapter murni in-memory (tanpa backend & tanpa Hardhat)
    │   ├── components/
    │   ├── context/
    │   ├── hooks/
    │   ├── pages/
    │   └── utils/
    ├── .env.example
    └── package.json
```

---

## Cara Menjalankan Proyek Secara Lokal (4 Terminal)

Pastikan dependensi sudah terpasang satu kali di ketiga folder (`npm install` di `blockchain/`, `backend/`, dan `frontend/`).

### Terminal 1 — Jalankan Node Blockchain Lokal Hardhat
```powershell
cd blockchain
npx hardhat node
```
Node RPC lokal akan berjalan di `http://127.0.0.1:8545` (`chainId: 31337`). Biarkan terminal ini tetap menyala.

### Terminal 2 — Deploy Smart Contract & Export Artifact ke Backend + Frontend
```powershell
cd blockchain
npx hardhat run scripts/deploy.js --network localhost
```
Skrip ini men-deploy `DormChainAudit` dan otomatis memperbarui `backend/src/blockchain/dormChainArtifact.json` serta `frontend/src/blockchain/dormChainArtifact.json` (berisi `address`, `abi`, `chainId`, dan `deployedAt`).

> **Catatan:** Setiap kali `npx hardhat node` di-restart dari awal, jalankan ulang perintah deploy di Terminal 2 agar kontrak kembali terpasang di node lokal.

### Terminal 3 — Jalankan Node.js Backend IoT Gateway
```powershell
cd backend
npm run dev
```
Server REST API + SSE + Simulator Broker MQTT akan berjalan di `http://127.0.0.1:4000`. Seluruh hashing SHA-256, trafik pub/sub MQTT, antrean *store-and-forward*, dan penandatanganan transaksi ke Hardhat dikelola di terminal ini.

### Terminal 4 — Jalankan Dashboard Frontend
```powershell
cd frontend
npm run dev
```
Buka `http://localhost:5173` di browser. Pastikan `frontend/.env` berisi:
```env
VITE_DATA_SOURCE=backend
VITE_API_URL=http://127.0.0.1:4000
VITE_RPC_URL=http://127.0.0.1:8545
```

Opsi mode lain di `frontend/.env`:
- `VITE_DATA_SOURCE=backend` *(default)* — Dashboard terhubung ke **Node.js Backend Gateway** (`backend/`).
- `VITE_DATA_SOURCE=hardhat` — Browser terhubung langsung ke RPC Hardhat lokal tanpa backend.
- `VITE_DATA_SOURCE=simulation` — Mode demo murni *in-memory* tanpa backend maupun Hardhat.

---

## Menjalankan Pengujian

### 1. Pengujian Smart Contract (`blockchain/`)
```powershell
cd blockchain
npx hardhat compile
npx hardhat test
```

### 2. Pengujian Node.js Backend (`backend/`)
```powershell
cd backend
npm test
```
