# DormChain Admin Dashboard (`frontend/`)

Aplikasi dashboard pemantauan & kontrol akses pintu pintar NFC berbasis **Vanilla JS (native browser ES Modules) + Pure CSS + Node.js HTTP Server (`server.js`) + Ethers.js v6**.

Tanpa bundler atau framework front-end eksternal: modul JavaScript dimuat langsung oleh browser, styling menggunakan CSS modular murni di `styles/`, dan `ethers` dilayani langsung oleh `server.js` di `/vendor/ethers.js`.

Mendukung tiga mode sumber data melalui pola adapter di `src/services/dataSource.js` (`DATA_SOURCE` dari `/api/config`):
- **`backend`** *(default)*: Dashboard terhubung ke **Node.js Backend Gateway** (`backend/`, `API_URL`) via REST + Server-Sent Events (SSE). Gateway mengelola simulasi MQTT, hashing SHA-256, antrean *store-and-forward*, serta penandatanganan transaksi `DormChainAudit`.
- **`hardhat`**: Perangkat keras IoT (24 pintu ESP32, pembaca NFC, baterai UPS, toggle Internet ON/OFF, antrean *store-and-forward*) disimulasikan di browser, sedangkan log akses, sinkronisasi batch luring (`recordOfflineBatch`), serta registrasi/pencabutan hash kartu dicatat langsung ke smart contract `DormChainAudit` di node Hardhat lokal (`RPC_URL`).
- **`simulation`**: Seluruh simulasi IoT dan ledger berjalan *in-memory* (`SimulationService.js`) tanpa perlu menyalakan backend maupun node Hardhat.

---

## Struktur Proyek

```text
SmartDoor_NFC/
├── blockchain/                         # Proyek Hardhat (Solidity 0.8.24, scripts/deploy.js, unit test)
├── backend/                            # Node.js Backend IoT Gateway (Express + SSE + MQTT Sim)
└── frontend/                           # Aplikasi Vanilla JS + Node.js static/API server
    ├── server.js                       # Server HTTP built-in Node.js (static, /api/config, /vendor/ethers.js, /api/terminal-log)
    ├── index.html                      # Halaman utama (#app-root, #modal-root, #toast-root)
    ├── .env.example                    # Contoh konfigurasi PORT, DATA_SOURCE, API_URL & RPC_URL
    ├── package.json                    # Hanya bergantung pada ethers (^6.17.0); scripts: start/dev -> node server.js
    ├── styles/                         # Design system Obsidian Telemetry (CSS murni tanpa Tailwind)
    │   ├── tokens.css                  # Custom properties warna, tipografi, radius, glow & animasi
    │   ├── base.css                    # Reset, scrollbar, tipografi & utility dasar
    │   ├── layout.css                  # Shell aplikasi, sidebar, topbar, mobile nav & grid responsif
    │   └── components.css              # Kartu, tombol, badge, tabel, modal, toast, panel simulasi
    └── src/
        ├── app.js                      # Entry point: inisialisasi config/dataSource, router hash & mount shell
        ├── blockchain/
        │   └── dormChainArtifact.json  # Auto-generated oleh blockchain/scripts/deploy.js
        ├── config/
        │   ├── constants.js            # Konstanta kuota pintu, ambang baterai & timeout
        │   ├── navigation.js           # Daftar route navigasi dashboard
        │   └── runtime.js              # Loader konfigurasi runtime dari GET /api/config
        ├── lib/
        │   ├── dom.js                  # Helper DOM aman-XSS (textContent, tanpa innerHTML)
        │   ├── router.js               # Hash router (#/overview, #/doors, #/users, #/audit)
        │   ├── simulationControls.js   # Binding kontrol simulasi (internet, auto-traffic, tap)
        │   └── toast.js                # Sistem notifikasi toast terisolasi di #toast-root
        ├── services/
        │   ├── contract.js             # Kontrak antarmuka DataSource + ServiceError
        │   ├── dataSource.js           # Pemilih adapter berdasarkan runtime config (backend/hardhat/simulation)
        │   ├── BackendDataSource.js    # Adapter REST + SSE ke Node.js Backend Gateway
        │   ├── hardhatClient.js        # Koneksi JsonRpcProvider & signer dev lokal Hardhat (/vendor/ethers.js)
        │   ├── HardhatDataSource.js    # Adapter IoT simulasi + smart contract DormChainAudit
        │   ├── SimulationService.js    # Mock gateway ESP32 + in-memory ledger
        │   ├── mockData.js             # Data seed awal 24 kamar
        │   └── selectors.js            # Turunan state untuk UI
        ├── components/
        │   ├── ui/                     # Primitif UI (Button, Modal, ConfirmDialog, SearchInput, Table helpers, dll.)
        │   ├── layout/                 # AppShell, Sidebar, Topbar, PageHeader
        │   ├── overview/               # SummaryStats, AlertPanel
        │   ├── doors/                  # BatteryIndicator, DoorCard, DoorGrid
        │   ├── users/                  # CountdownRing, EnrollmentModal, ResidentTable
        │   ├── audit/                  # AuditStream, AuditTable, SyncBadge
        │   └── simulation/             # DevPanel, InternetToggle, LocalQueuePanel, OfflineBanner
        ├── pages/                      # OverviewPage.js, DoorControlPage.js, UsersPage.js, AuditLogPage.js
        └── utils/                      # Sanitize (escapeHtml & validasi), format, ids (SHA-256 Web Crypto), cx
```

---

## Urutan Menjalankan Secara Lokal

### 1. Terminal 1 — Nyalakan Jaringan Lokal Hardhat
```powershell
cd ../blockchain
npx hardhat node
```

### 2. Terminal 2 — Deploy Kontrak & Ekspor Artifact
```powershell
cd ../blockchain
npx hardhat run scripts/deploy.js --network localhost
```

### 3. Terminal 3 — Jalankan Node.js Backend Gateway *(wajib untuk mode `backend`)*
```powershell
cd ../backend
npm install
npm run dev
```

### 4. Terminal 4 — Jalankan Server Frontend (`server.js`)
```powershell
cd ../frontend
npm install
node server.js   # http://localhost:5173 (atau: npm start / npm run dev)
```

---

## Menjalankan Unit Test Audit Blockchain

```powershell
cd ../blockchain
npx hardhat test
```

---

## Konfigurasi Environment (`.env`)

Salin `.env.example` ke `.env` bila belum ada:
```env
PORT=5173
DATA_SOURCE=backend
API_URL=http://127.0.0.1:4000
RPC_URL=http://127.0.0.1:8545
```

- Gunakan `DATA_SOURCE=backend` untuk terhubung ke **Node.js Backend Gateway** (`API_URL`).
- Gunakan `DATA_SOURCE=hardhat` untuk terhubung langsung dari browser ke smart contract lokal Hardhat (`RPC_URL`).
- Gunakan `DATA_SOURCE=simulation` untuk mode demo mandiri *in-memory* tanpa backend maupun Hardhat.
- `server.js` membaca `frontend/.env` secara langsung (tanpa `dotenv`) dan tetap mendukung nama variabel lama (`VITE_DATA_SOURCE`, `VITE_API_URL`, `VITE_RPC_URL`) untuk kompatibilitas mundur.
- **Catatan Keamanan Produksi:** Penggunaan `provider.getSigner(0)` di `hardhatClient.js` khusus untuk simulasi lokal Hardhat. Pada sistem produksi, penandatanganan transaksi blockchain wajib dilakukan oleh layanan *backend gateway* resmi, bukan langsung dari browser.
