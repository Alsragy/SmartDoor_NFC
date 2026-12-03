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
│   │   ├── deploy.js                   # Deploy kontrak & auto-export ABI/alamat ke frontend
│   │   └── smoke.js                    # Uji cepat transaksi pada jaringan lokal
│   ├── test/
│   │   └── DormChainAudit.test.js      # Unit test bukti audit (Chai / Hardhat)
│   ├── hardhat.config.js               # Konfigurasi Solidity 0.8.24 & localhost (31337)
│   └── package.json
└── frontend/                           # Dashboard Admin (Vite + React 19 + Tailwind CSS v4)
    ├── src/
    │   ├── blockchain/
    │   │   └── dormChainArtifact.json  # Dihasilkan otomatis oleh scripts/deploy.js
    │   ├── services/
    │   │   ├── contract.js             # Kontrak antarmuka DataSource & ServiceError
    │   │   ├── dataSource.js           # Pemilih adapter ('hardhat' | 'simulation')
    │   │   ├── hardhatClient.js        # Helper JsonRpcProvider & signer lokal Hardhat
    │   │   ├── HardhatDataSource.js    # Adapter hybrid IoT simulasi + Hardhat on-chain
    │   │   └── SimulationService.js    # Adapter murni in-memory (tanpa node Hardhat)
    │   ├── components/
    │   ├── context/
    │   ├── hooks/
    │   ├── pages/
    │   └── utils/
    ├── .env.example
    └── package.json
```

---

## Cara Menjalankan Proyek Secara Lokal (3 Terminal)

Pastikan dependensi sudah terpasang satu kali di kedua folder (`npm install` di `blockchain/` dan `frontend/`).

### Terminal 1 — Jalankan Node Blockchain Lokal Hardhat
```powershell
cd blockchain
npx hardhat node
```
Node RPC lokal akan berjalan di `http://127.0.0.1:8545` (`chainId: 31337`). Biarkan terminal ini tetap menyala.

### Terminal 2 — Deploy Smart Contract & Export Artifact ke Frontend
```powershell
cd blockchain
npx hardhat run scripts/deploy.js --network localhost
```
Skrip ini men-deploy `DormChainAudit` dan otomatis memperbarui `frontend/src/blockchain/dormChainArtifact.json` (berisi `address`, `abi`, `chainId`, dan `deployedAt`).

> **Catatan:** Setiap kali `npx hardhat node` di-restart dari awal, jalankan ulang perintah deploy di Terminal 2 agar kontrak kembali terpasang di node lokal.

### Terminal 3 — Jalankan Dashboard Frontend
```powershell
cd frontend
npm run dev
```
Buka `http://localhost:5173` di browser. Pastikan `frontend/.env` berisi:
```env
VITE_DATA_SOURCE=hardhat
VITE_RPC_URL=http://127.0.0.1:8545
```

Jika ingin menjalankan dashboard murni secara *in-memory* tanpa menyalakan Hardhat, ubah `VITE_DATA_SOURCE=simulation` di `frontend/.env`.

---

## Menjalankan Pengujian Audit Smart Contract

Untuk menjalankan seluruh skenario unit test verifikasi audit (`REALTIME`, `recordOfflineBatch`, registrasi/pencabutan kredensial, otorisasi owner/gateway, dan validasi input):

```powershell
cd blockchain
npx hardhat compile
npx hardhat test
```
