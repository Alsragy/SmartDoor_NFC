# DormChain Admin Dashboard (`frontend/`)

Aplikasi dashboard pemantauan & kontrol akses pintu pintar NFC berbasis **Vanilla HTML5**, **Pure CSS3 (`styles/`)**, **Vanilla JavaScript (Native ES Modules di `src/`)**, **Ethers.js v6**, dan **pure Node.js live HTML server (`server.js`)** tanpa bundler maupun langkah kompilasi.

Mendukung tiga mode sumber data melalui pola adapter asinkron di `src/services/dataSource.js` yang membaca konfigurasi runtime dari `GET /api/config` (`DATA_SOURCE`):
- **`backend`** *(direkomendasikan / default di `.env.example`)*: Dashboard terhubung via REST API & SSE ke Node.js Backend IoT Gateway (`../backend/`), yang menangani simulasi broker MQTT, hashing SHA-256, antrean *store-and-forward*, dan penandatanganan transaksi Hardhat.
- **`hardhat`**: Perangkat keras IoT (24 pintu ESP32, pembaca NFC, baterai UPS, toggle Internet ON/OFF, antrean *store-and-forward*) berjalan secara simulasi di browser, sedangkan log akses, sinkronisasi batch luring (`recordOfflineBatch`), serta registrasi/pencabutan hash kartu dicatat langsung ke smart contract `DormChainAudit` di node Hardhat lokal.
- **`simulation`**: Seluruh simulasi IoT dan ledger berjalan *in-memory* (`SimulationService.js`) tanpa perlu menyalakan backend maupun node Hardhat.

---

## Struktur Proyek

```text
SmartDoor_NFC/
├── blockchain/                         # Proyek Hardhat (Solidity 0.8.24, scripts/deploy.js, unit test)
├── backend/                            # Node.js Backend IoT Gateway (Express REST/SSE + MQTT Simulator)
└── frontend/                           # Dashboard Vanilla HTML5 + Pure CSS3 + Native ES Modules
    ├── index.html                      # Entry HTML (#app-root, #modal-root, #toast-root + CSS & /src/app.js)
    ├── server.js                       # Pure Node.js live HTML server (static + /api/config + /vendor/ethers.js + /api/terminal-log)
    ├── package.json                    # Hanya dependensi runtime `ethers` & skrip `start` / `dev`
    ├── .env.example                    # Contoh konfigurasi PORT, DATA_SOURCE, API_URL, RPC_URL
    ├── styles/
    │   ├── tokens.css                  # CSS custom properties Obsidian Telemetry & keyframes animasi
    │   ├── base.css                    # Reset CSS, tipografi, Material Symbols (.icon-glyph), fokus & aksesibilitas
    │   ├── layout.css                  # AppShell, Sidebar/MobileNav, Topbar, PageHeader, OfflineBanner, grid responsif
    │   └── components.css              # Kelas semantik untuk panel, tombol, chip, kartu pintu, tabel, modal & toast
    └── src/
        ├── app.js                      # Entry point modul ES (initDataSource, hash router, mount root terpisah)
        ├── blockchain/
        │   └── dormChainArtifact.json  # Auto-generated oleh blockchain/scripts/deploy.js (dimuat via fetch)
        ├── config/
        │   ├── constants.js            # Konstanta kuota pintu (1 Penghuni + 2 Admin), ambang baterai, timeout 30s & 5s auto-lock
        │   └── navigation.js           # Definisi rute hash (#/overview, #/doors, #/users, #/audit)
        ├── services/
        │   ├── contract.js             # Kontrak antarmuka DataSource + ServiceError
        │   ├── dataSource.js           # Loader GET /api/config & pemilih adapter ('backend' | 'hardhat' | 'simulation')
        │   ├── BackendDataSource.js    # Adapter REST + SSE ke Node.js Backend Gateway
        │   ├── hardhatClient.js        # Koneksi JsonRpcProvider & signer dev lokal Hardhat (import dari /vendor/ethers.js)
        │   ├── HardhatDataSource.js    # Adapter IoT simulasi + smart contract DormChainAudit
        │   ├── SimulationService.js    # Mock gateway ESP32 + in-memory ledger + terminal log sender
        │   ├── mockData.js             # Data seed awal 24 kamar
        │   └── selectors.js            # Turunan state untuk UI
        ├── components/
        │   ├── ui/                     # dom.js, Button, ConfirmDialog, DetailList, FormField, HashText, Icon, Modal, Pagination, Panel, ProgressBar, SearchInput, SegmentedControl, StatCard, StatusChip, Switch, ToastManager
        │   ├── layout/                 # AppShell, PageHeader, Sidebar, Topbar
        │   ├── overview/               # AlertPanel, SummaryStats
        │   ├── doors/                  # BatteryIndicator, DoorCard, DoorGrid
        │   ├── users/                  # CountdownRing, EnrollmentModal, ResidentTable
        │   ├── audit/                  # AuditStream, AuditTable, SyncBadge
        │   └── simulation/             # DevPanel, InternetToggle, LocalQueuePanel, OfflineBanner, simulationControls
        ├── pages/
        │   ├── OverviewPage.js         # Ringkasan telemetri & peringatan (#/overview)
        │   ├── DoorControlPage.js      # Grid 24 pintu, buka jarak jauh & auto-lock 5 detik (#/doors)
        │   ├── UsersPage.js            # Manajemen penghuni/admin, kuota & pendaftaran kartu NFC 30 detik (#/users)
        │   └── AuditLogPage.js         # Pencarian, filter & tabel log audit Real-time / Susulan Luring (#/audit)
        └── utils/
            ├── cx.js                   # Helper penggabung nama kelas CSS
            ├── format.js               # Pemformat tanggal, waktu, angka & hash
            ├── ids.js                  # Generator ID & SHA-256 via Web Crypto API
            └── sanitize.js             # Validasi input, sanitasi & escapeHtml() untuk proteksi XSS
```

---

## Arsitektur Server Live HTML (`server.js`)

`frontend/server.js` ditulis murni menggunakan modul bawaan Node.js (`node:http`, `node:fs`, `node:path`, `node:url`) dalam format ESM tanpa dependensi server tambahan:

| Endpoint | Metode | Deskripsi |
| :--- | :--- | :--- |
| `/` atau `/index.html`, `/styles/*`, `/src/*` | `GET`, `HEAD` | Menyajikan berkas HTML, CSS, ES Module JS, dan JSON dengan MIME type akurat serta proteksi path traversal dan pemblokiran berkas sensitif (`.env`, `server.js`, `package.json`, `node_modules/`). |
| `/api/config` | `GET`, `HEAD` | Mengembalikan JSON `{ "dataSource", "rpcUrl", "apiUrl" }` dengan `Cache-Control: no-store`. |
| `/vendor/ethers.js` | `GET`, `HEAD` | Menyajikan bundel ESM `node_modules/ethers/dist/ethers.min.js` (`application/javascript`) untuk `import { ethers } from '/vendor/ethers.js'`. |
| `/api/terminal-log` | `POST` | Mencetak log telemetri/simulasi ke terminal server dengan warna ANSI dan sanitasi karakter kontrol (maks. 16 KB, respons `200 {"ok":true}`). |

---

## Cara Menjalankan Secara Lokal

Pastikan dependensi `ethers` sudah terpasang sekali di `frontend/`:
```powershell
cd frontend
npm install
```

### 1. Mode Hardhat Langsung (3 Terminal)

**Terminal 1 — Nyalakan Jaringan Lokal Hardhat**
```powershell
cd blockchain
npx hardhat node
```

**Terminal 2 — Deploy Kontrak & Ekspor Artifact**
```powershell
cd blockchain
npx hardhat run scripts/deploy.js --network localhost
```

**Terminal 3 — Jalankan Server Frontend (`DATA_SOURCE=hardhat`)**
```powershell
cd frontend
$env:DATA_SOURCE="hardhat"
node server.js
```
*(Atau atur `DATA_SOURCE=hardhat` di `frontend/.env`, lalu jalankan `node server.js` / `npm start` / `npm run dev`.)*
Buka `http://localhost:5173` di browser.

### 2. Mode Backend IoT Gateway (4 Terminal)

Jalankan Terminal 1 & Terminal 2 di atas, lalu:

**Terminal 3 — Jalankan Backend Gateway**
```powershell
cd backend
npm run dev
```

**Terminal 4 — Jalankan Server Frontend (`DATA_SOURCE=backend`)**
```powershell
cd frontend
node server.js
```
Buka `http://localhost:5173` di browser.

### 3. Mode Simulasi Mandiri (1 Terminal, Tanpa Hardhat & Tanpa Backend)

```powershell
cd frontend
$env:DATA_SOURCE="simulation"
node server.js
```
Buka `http://localhost:5173` di browser.

---

## Konfigurasi Environment (`.env`)

Salin `.env.example` ke `.env` bila belum ada:

```env
PORT=5173
DATA_SOURCE=backend
API_URL=http://127.0.0.1:4000
RPC_URL=http://127.0.0.1:8545
```

- `PORT` — Port server HTTP lokal (default `5173`).
- `DATA_SOURCE` — Pilih `backend`, `hardhat`, atau `simulation` (default fallback `simulation` jika tidak diatur).
- `API_URL` — Alamat REST API & SSE milik Node.js Backend Gateway (dipakai saat `DATA_SOURCE=backend`).
- `RPC_URL` — Alamat JSON-RPC node Hardhat lokal (dipakai saat `DATA_SOURCE=hardhat`).
- Variabel environment shell (`$env:DATA_SOURCE=...`) selalu memiliki prioritas lebih tinggi dibanding isi berkas `.env`.
- **Catatan Keamanan Produksi:** Penggunaan `provider.getSigner(0)` di `src/services/hardhatClient.js` khusus untuk simulasi lokal Hardhat. Pada sistem produksi, penandatanganan transaksi blockchain wajib dilakukan oleh layanan *backend gateway* resmi, bukan langsung dari browser.

---

## Menjalankan Unit Test Audit Blockchain

```powershell
cd ../blockchain
npx hardhat test
```
