# DormChain — SmartDoor NFC & Local EVM Audit Ledger

Proyek **DormChain** mengintegrasikan dashboard manajemen kunci pintu pintar NFC berbasis IoT (simulasi 24 node ESP32 Mesh, pembaca kartu MIFARE, baterai UPS, dan antrean *store-and-forward* luring) dengan buku besar audit *append-only* pada jaringan blockchain lokal **Hardhat (EVM)**.

Antarmuka frontend dibangun sepenuhnya menggunakan **Vanilla HTML5**, **Pure CSS3**, **Vanilla JavaScript (Native ES Modules)**, dan **pure Node.js live HTML server (`frontend/server.js`)** tanpa framework maupun langkah *build*/*bundling*. Seluruh UID kartu fisik di-hash menggunakan **SHA-256** sebelum dicatat ke smart contract demi menjaga privasi penghuni.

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
│   │   ├── config/                     # Konstanta domain & konfigurasi env backend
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
└── frontend/                           # Dashboard Admin (Vanilla HTML5 + Pure CSS3 + Native ES Modules)
    ├── index.html                      # Entry HTML (#app-root, #modal-root, #toast-root)
    ├── server.js                       # Pure Node.js live HTML server (/api/config, /vendor/ethers.js, /api/terminal-log)
    ├── styles/
    │   ├── tokens.css                  # Design tokens Obsidian Telemetry (warna, tipografi, spacing, keyframes)
    │   ├── base.css                    # Reset CSS, tipografi, ikon Material Symbols, utilitas aksesibilitas
    │   ├── layout.css                  # AppShell, Sidebar/MobileNav, Topbar, PageHeader, OfflineBanner, grid
    │   └── components.css              # Gaya semantik seluruh komponen UI, kartu pintu, tabel, modal & toast
    ├── src/
    │   ├── app.js                      # Entry point aplikasi (bootstrap async dataSource, hash routing, mount roots)
    │   ├── blockchain/
    │   │   └── dormChainArtifact.json  # Dihasilkan otomatis oleh blockchain/scripts/deploy.js
    │   ├── config/
    │   │   ├── constants.js            # Konstanta kuota pintu (1 Penghuni + 2 Admin), baterai, timeout 30s & 5s auto-lock
    │   │   └── navigation.js           # Daftar rute hash (#/overview, #/doors, #/users, #/audit)
    │   ├── services/
    │   │   ├── contract.js             # Kontrak antarmuka DataSource & ServiceError
    │   │   ├── dataSource.js           # Loader /api/config & pemilih adapter ('backend' | 'hardhat' | 'simulation')
    │   │   ├── BackendDataSource.js    # Adapter REST + SSE ke Node.js Backend Gateway
    │   │   ├── hardhatClient.js        # Koneksi JsonRpcProvider & signer lokal Hardhat via /vendor/ethers.js
    │   │   ├── HardhatDataSource.js    # Adapter hybrid IoT simulasi + Hardhat langsung
    │   │   ├── SimulationService.js    # Adapter murni in-memory (tanpa backend & tanpa Hardhat)
    │   │   ├── mockData.js             # Seed awal 24 kamar & kredensial
    │   │   └── selectors.js            # Turunan state untuk UI
    │   ├── components/
    │   │   ├── ui/                     # Primitif DOM (dom.js, Button, Modal, ConfirmDialog, ToastManager, dll.)
    │   │   ├── layout/                 # AppShell, Sidebar, Topbar, PageHeader
    │   │   ├── overview/               # SummaryStats, AlertPanel
    │   │   ├── doors/                  # DoorGrid, DoorCard, BatteryIndicator
    │   │   ├── users/                  # ResidentTable, EnrollmentModal, CountdownRing
    │   │   ├── audit/                  # AuditStream, AuditTable, SyncBadge
    │   │   └── simulation/             # DevPanel, InternetToggle, LocalQueuePanel, OfflineBanner
    │   ├── pages/
    │   │   ├── OverviewPage.js         # Halaman Ringkasan (#/overview)
    │   │   ├── DoorControlPage.js      # Halaman Kontrol Pintu (#/doors)
    │   │   ├── UsersPage.js            # Halaman Penghuni & Kartu (#/users)
    │   │   └── AuditLogPage.js         # Halaman Log Audit (#/audit)
    │   └── utils/                      # Sanitasi & escapeHtml, format waktu, SHA-256 Web Crypto, cx
    ├── .env.example
    └── package.json
```

---

## Endpoint Server Frontend (`frontend/server.js`)

Server HTTP murni Node.js (`node:http`, `node:fs`, `node:path`, `node:url`) menyajikan berkas statis secara langsung dan menyediakan 3 endpoint runtime:

- `GET /api/config` — Mengembalikan konfigurasi JSON `{ dataSource, rpcUrl, apiUrl }` dari variabel lingkungan atau `frontend/.env`.
- `GET /vendor/ethers.js` — Menyajikan bundel ESM `ethers.min.js` dari `node_modules/ethers/dist/` agar browser dapat menjalankan `import { ethers } from '/vendor/ethers.js'`.
- `POST /api/terminal-log` — Menerima payload `{ message, type }` untuk mencetak log telemetri/audit berwarna ANSI di terminal server (dengan batas ukuran 16 KB dan sanitasi karakter kontrol).

---

## Persiapan Awal (Sekali Saja)

Pasang dependensi pada folder yang akan digunakan:

```powershell
cd blockchain; npm install
cd ..\backend; npm install
cd ..\frontend; npm install
```

Salin berkas contoh environment jika `.env` belum tersedia (`backend/.env.example` -> `backend/.env` dan `frontend/.env.example` -> `frontend/.env`).

---

## Cara Menjalankan Proyek Dari Awal

Pilih salah satu dari 3 mode sumber data sesuai kebutuhan:

### Opsi A — Mode Backend IoT Gateway (4 Terminal, Direkomendasikan)

Dashboard terhubung ke Node.js Backend Gateway (`backend/`) yang mengelola simulator MQTT, hashing SHA-256, antrean *store-and-forward*, dan penandatanganan transaksi ke Hardhat.

**Terminal 1 — Jalankan Node Blockchain Lokal Hardhat**
```powershell
cd blockchain
npx hardhat node
```
Node RPC lokal berjalan di `http://127.0.0.1:8545` (`chainId: 31337`). Biarkan terminal ini tetap menyala.

**Terminal 2 — Deploy Smart Contract & Export Artifact**
```powershell
cd blockchain
npx hardhat run scripts/deploy.js --network localhost
```
Skrip ini men-deploy `DormChainAudit` dan otomatis memperbarui `backend/src/blockchain/dormChainArtifact.json` serta `frontend/src/blockchain/dormChainArtifact.json`.

> **Catatan:** Setiap kali `npx hardhat node` dimulai ulang dari awal, jalankan ulang perintah deploy di Terminal 2 agar kontrak kembali terpasang di node lokal.

**Terminal 3 — Jalankan Node.js Backend IoT Gateway**
```powershell
cd backend
npm run dev
```
Server REST API + SSE + Simulator Broker MQTT berjalan di `http://127.0.0.1:4000`. (Gunakan `npm start` untuk menjalankan tanpa `--watch`.)

**Terminal 4 — Jalankan Live HTML Server Frontend**
Pastikan `frontend/.env` berisi:
```env
PORT=5173
DATA_SOURCE=backend
API_URL=http://127.0.0.1:4000
RPC_URL=http://127.0.0.1:8545
```
Lalu jalankan server:
```powershell
cd frontend
node server.js
```
*(Alternatif: `npm start` atau `npm run dev`.)* Buka `http://localhost:5173` di browser.

---

### Opsi B — Mode Hardhat Langsung (3 Terminal, Tanpa Backend)

Browser terhubung langsung ke RPC Hardhat lokal untuk mencatat transaksi `DormChainAudit`, sementara perangkat keras IoT tetap disimulasikan di sisi klien.

**Terminal 1 — Jalankan Node Blockchain Lokal Hardhat**
```powershell
cd blockchain
npx hardhat node
```

**Terminal 2 — Deploy Smart Contract & Export Artifact**
```powershell
cd blockchain
npx hardhat run scripts/deploy.js --network localhost
```

**Terminal 3 — Jalankan Live HTML Server Frontend dalam Mode `hardhat`**
Ubah `DATA_SOURCE=hardhat` di `frontend/.env`, atau override langsung lewat PowerShell:
```powershell
cd frontend
$env:DATA_SOURCE="hardhat"
node server.js
```
Buka `http://localhost:5173` di browser.

---

### Opsi C — Mode Simulasi Mandiri (1 Terminal, Tanpa Backend & Tanpa Hardhat)

Seluruh 24 node pintu ESP32, antrean *store-and-forward* luring, serta ledger berjalan sepenuhnya *in-memory* di browser — cocok untuk demo cepat.

**Terminal 1 — Jalankan Live HTML Server Frontend dalam Mode `simulation`**
Ubah `DATA_SOURCE=simulation` di `frontend/.env`, atau override langsung lewat PowerShell:
```powershell
cd frontend
$env:DATA_SOURCE="simulation"
node server.js
```
Buka `http://localhost:5173` di browser.

---

## Ringkasan Konfigurasi `frontend/.env`

| Variabel | Default | Keterangan |
| :--- | :--- | :--- |
| `PORT` | `5173` | Port server HTTP live HTML (`http://localhost:<PORT>`) |
| `DATA_SOURCE` | `backend` *(di `.env.example`)* / `simulation` *(fallback)* | Mode sumber data: `backend`, `hardhat`, atau `simulation` |
| `API_URL` | `http://127.0.0.1:4000` | URL REST API & SSE milik Node.js Backend Gateway |
| `RPC_URL` | `http://127.0.0.1:8545` | URL JSON-RPC node Hardhat lokal |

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
