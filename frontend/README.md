# DormChain Admin Dashboard (`frontend/`)

Aplikasi dashboard pemantauan & kontrol akses pintu pintar NFC berbasis **Vite + React 19 + Tailwind CSS v4 + Ethers.js v6**.

Mendukung dua mode sumber data melalui pola adapter di `src/services/dataSource.js` (`VITE_DATA_SOURCE`):
- **`hardhat`** *(default)*: Perangkat keras IoT (24 pintu ESP32, pembaca NFC, baterai UPS, toggle Internet ON/OFF, antrean *store-and-forward*) berjalan secara simulasi, sedangkan log akses, sinkronisasi batch luring (`recordOfflineBatch`), serta registrasi/pencabutan hash kartu dicatat langsung ke smart contract `DormChainAudit` di node Hardhat lokal.
- **`simulation`**: Seluruh simulasi IoT dan ledger berjalan *in-memory* (`SimulationService.js`) tanpa perlu menyalakan node Hardhat.

---

## Struktur Proyek

```text
SmartDoor_NFC/
├── blockchain/                         # Proyek Hardhat (Solidity 0.8.24, scripts/deploy.js, unit test)
└── frontend/                           # Aplikasi Vite + React
    ├── vite.config.js                  # Konfigurasi Vite + middleware log terminal (/api/terminal-log)
    ├── .env.example                    # Contoh konfigurasi VITE_DATA_SOURCE & VITE_RPC_URL
    └── src/
        ├── blockchain/
        │   └── dormChainArtifact.json  # Auto-generated oleh blockchain/scripts/deploy.js
        ├── config/                     # Konstanta kuota pintu, ambang baterai, timeout & navigasi
        ├── services/
        │   ├── contract.js             # Kontrak antarmuka DataSource + ServiceError
        │   ├── dataSource.js           # Pemilih adapter berdasarkan VITE_DATA_SOURCE
        │   ├── hardhatClient.js        # Koneksi JsonRpcProvider & signer dev lokal Hardhat
        │   ├── HardhatDataSource.js    # Adapter IoT simulasi + smart contract DormChainAudit
        │   ├── SimulationService.js    # Mock gateway ESP32 + in-memory ledger
        │   ├── mockData.js             # Data seed awal 24 kamar
        │   └── selectors.js            # Turunan state untuk UI
        ├── context/                    # DormChainProvider & ToastProvider
        ├── hooks/                      # Router hash, countdown, pagination, kontrol simulasi
        ├── components/                 # Komponen UI, pintu, pengguna, audit, dan panel simulasi
        ├── pages/                      # OverviewPage, DoorControlPage, UsersPage, AuditLogPage
        └── utils/                      # Sanitize, format, ids (SHA-256 Web Crypto), cx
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

### 3. Terminal 3 — Jalankan Frontend Vite
```powershell
cd ../frontend
npm install
npm run dev      # http://localhost:5173
```

Untuk memeriksa *production bundle*:
```powershell
npm run build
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
VITE_DATA_SOURCE=hardhat
VITE_RPC_URL=http://127.0.0.1:8545
```

- Gunakan `VITE_DATA_SOURCE=hardhat` untuk terhubung ke smart contract lokal Hardhat.
- Gunakan `VITE_DATA_SOURCE=simulation` untuk mode demo mandiri tanpa Hardhat.
- **Catatan Keamanan Produksi:** Penggunaan `provider.getSigner(0)` di `hardhatClient.js` khusus untuk simulasi lokal Hardhat. Pada sistem produksi, penandatanganan transaksi blockchain wajib dilakukan oleh layanan *backend gateway* resmi, bukan langsung dari browser.
