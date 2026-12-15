`# DOCME — Dokumentasi Lengkap Proyek DormChain (SmartDoor NFC & Local EVM Audit Ledger)

Dokumen ini disusun sebagai acuan terpusat untuk kebutuhan **pengujian dosen**, **pemeriksaan auditor**, dan **panduan operator/presentasi akhir** proyek **DormChain**. Seluruh isi dokumen mengacu langsung pada implementasi aktual di repositori saat ini.

---

## 1. Source Code & Active Git Repository

| Informasi | Detail |
| :--- | :--- |
| **URL Repository (`origin`)** | `https://github.com/Alsragy/SmartDoor_NFC.git` |
| **Branch Lokal Aktif** | `No-React-Fix` *(branch lain di repositori: `Alternative`, `main`, `remove_react_tailwind_vite`)* |
| **Kontributor Terdeteksi di Riwayat Git** | `Alsragy` (16 commit), `Altair` (1 commit) |
| **Struktur Monorepo** | `blockchain/` (Hardhat + Solidity), `backend/` (Node.js Gateway + MQTT Sim), `frontend/` (Vanilla HTML5 + Pure CSS3 + Native ES Modules + Node.js Live Server) |

### Catatan Kondisi Git Saat Ini & Alur Push Mingguan
Pada branch aktif `No-React-Fix`, seluruh migrasi arsitektur frontend ke **Vanilla HTML5, Pure CSS3, Native ES Modules, dan pure Node.js live HTML server (`frontend/server.js`)** sudah terintegrasi (penghapusan React, ReactDOM, Vite, dan Tailwind CSS; pembaruan `frontend/package.json`, `frontend/index.html`, `frontend/styles/*`, `frontend/src/app.js`, halaman & komponen `.js`, serta pembaruan `README.md` dan `frontend/README.md`).

Agar riwayat commit tetap aktif sesuai ketentuan minimal 1x push per anggota per minggu sejak Checkpoint 2, gunakan alur standar berikut setiap kali ada pembaruan sebelum presentasi/pengumpulan:

```powershell
# 1. Cek status perubahan lokal
git status

# 2. Pastikan tidak meng-commit file rahasia (.env) atau node_modules
# (.gitignore sudah terpasang di root/subfolder)
git add .

# 3. Commit dengan pesan deskriptif per fitur/stage
git commit -m "docs: perbarui DOCME sesuai implementasi frontend Vanilla HTML/CSS/JS"

# 4. Push ke branch aktif di GitHub
git push origin No-React-Fix
```

> **Tip Pembuktian Aktivitas Git untuk Dosen/Auditor:** Jalankan `git log --oneline --graph --all` atau buka tab **Insights -> Contributors / Commits** di GitHub untuk memverifikasi frekuensi push tiap anggota per minggu.

---

## 2. Dokumentasi Teknis

### 2.1 System Architecture Diagram

DormChain menggunakan arsitektur **3-Lapis (*Three-Tier*)**:
1. **Lapis Presentasi (`frontend/`)**: Dashboard Web berbasis **Vanilla HTML5 + Pure CSS3 (`frontend/styles/`) + Vanilla JavaScript Native ES Modules (`frontend/src/app.js`)**, disajikan langsung oleh **pure Node.js live HTML server (`frontend/server.js`)** tanpa langkah *build*/*bundler*.
2. **Lapis Gateway & IoT Simulation (`backend/`)**: Server Node.js (Express REST + SSE), Simulator Broker MQTT *in-process*, Hashing SHA-256 (`node:crypto`), dan antrean penandatanganan transaksi blockchain (*FIFO Write Queue*).
3. **Lapis Immutable Ledger (`blockchain/`)**: Node EVM lokal Hardhat (`chainId: 31337`) yang menjalankan smart contract `DormChainAudit.sol`.

```mermaid
flowchart TD
    SRV["Node.js Live HTML Server (frontend/server.js: static, /api/config, /vendor/ethers.js, /api/terminal-log)"]
    UI["Web Dashboard Vanilla HTML/CSS/JS (frontend/src/app.js + #app-root/#modal-root/#toast-root)"]
    ADAPTER["DataSource Adapter (BackendDataSource / HardhatDataSource / SimulationService)"]
    API["Express REST API & SSE /api/events (backend/src/routes/api.js)"]
    GW["GatewayService (Orkestrasi, Store-and-Forward, Validasi Kuota)"]
    MQTT["MqttBrokerSimulator (Pub/Sub Wildcard + / #, QoS, Retain)"]
    HASH["SHA-256 Hashing (node:crypto -> bytes32)"]
    QUEUE["FIFO Write Queue & Signer (blockchainClient.js)"]
    EVM["Hardhat Local Blockchain RPC 127.0.0.1:8545 (chainId 31337)"]
    SC["Smart Contract DormChainAudit.sol (Append-Only Ledger)"]

    SRV -->|"HTML5, Pure CSS3, Native ESM, Config"| UI
    UI <-->|"dataSource.subscribe() & DOM"| ADAPTER
    ADAPTER <-->|"HTTP REST & SSE Stream"| API
    API <--> GW
    GW <-->|"dormchain/doors/+/nfc, /cmd, /ack, /whitelist"| MQTT
    GW -->|"Hash UID Kartu MIFARE"| HASH
    HASH -->|"0x + 64 hex (bytes32)"| GW
    GW -->|"recordAccess / recordOfflineBatch / registerCredentialHash"| QUEUE
    QUEUE -->|"Ethers.js v6 Signed Tx"| EVM
    EVM --> SC
```

#### Diagram Alur Skenario Online (*Real-time*) vs Internet Padam (*Store-and-Forward*)

```mermaid
sequenceDiagram
    participant ESP as "Node Pintu ESP32 (Simulasi)"
    participant MQTT as "MqttBrokerSimulator"
    participant GW as "GatewayService (Node.js)"
    participant Q as "Antrean Lokal LittleFS (localQueue)"
    participant SC as "DormChainAudit.sol (Hardhat)"
    participant UI as "Web Dashboard (SSE)"

    Note over ESP,UI: Kondisi 1 - Internet ON (Real-time)
    ESP->>MQTT: Publish dormchain/doors/101/nfc (uid, actorName, direction)
    MQTT->>GW: Deliver packet ke subscriber
    GW->>GW: Hitung SHA-256(uid) -> bytes32
    GW->>SC: recordAccess(..., SyncMode.REALTIME)
    SC-->>GW: Tx Confirmed + Event AccessRecorded
    GW-->>UI: Broadcast SSE state (badge "Real-time")

    Note over ESP,UI: Kondisi 2 - Internet OFF (Mode Luring / Store-and-Forward)
    UI->>GW: POST /api/simulation/internet { online: false }
    GW->>MQTT: setConnected(false)
    ESP->>MQTT: Publish tap kartu saat luring
    MQTT->>GW: Deliver ke #handleIncomingMqttNfcTap
    GW->>Q: Simpan ke localQueue (reason: "internet")
    GW-->>UI: Broadcast SSE state (tampil di Antrean Lokal ESP32)

    Note over ESP,UI: Kondisi 3 - Internet Kembali ON (Auto-Flush Batch)
    UI->>GW: POST /api/simulation/internet { online: true }
    GW->>SC: recordOfflineBatch(doorIds[], hashes[], ...) max 50/tx
    SC-->>GW: Tx Confirmed + Event OfflineBatchSynced
    GW-->>UI: Broadcast SSE state (badge "Susulan Luring")
```

> **Catatan Kejujuran Arsitektur:**
> Pada beberapa label tampilan UI (seperti *header* halaman Ringkasan & Log Audit), terdapat teks domain *"Polygon L2"*, namun jaringan eksekusi aktual di konfigurasi Hardhat dan Backend adalah **Hardhat Localhost (`chainId: 31337`)**. Selain itu, trafik perangkat keras ESP32 dan USB Reader COM4 dijalankan secara simulasi *in-process* oleh `MqttBrokerSimulator`, sedangkan proses **hashing SHA-256** dan **eksekusi transaksi smart contract** berjalan nyata.

---

### 2.2 Data Structure (Struktur Data Lengkap)

#### A. Struktur Data On-Chain (`blockchain/contracts/DormChainAudit.sol`)

Smart contract menyimpan data secara *append-only* menggunakan Solidity `0.8.24`:

| Komponen Solidity | Tipe / Definisi | Keterangan |
| :--- | :--- | :--- |
| `enum SyncMode` | `REALTIME` (`0`), `OFFLINE_SYNC` (`1`) | Membedakan log langsung vs log susulan dari antrean luring. |
| `enum Direction` | `IN` (`0`), `OUT` (`1`) | Arah pergerakan penghuni (`Masuk` / `Keluar`). |
| `struct AccessRecord` | `uint256 id`<br>`string doorId`<br>`bytes32 cardUidHash`<br>`string actorName`<br>`Direction direction`<br>`uint256 deviceTimestamp`<br>`uint256 blockTimestamp`<br>`SyncMode syncMode`<br>`address recordedBy` | Rekaman audit permanen per kejadian akses. `deviceTimestamp` mencatat waktu asli tap di node, sedangkan `blockTimestamp` mencatat waktu konfirmasi blok EVM. |
| `_records` | `AccessRecord[] private` | Array buku besar *append-only* (tanpa fungsi edit/hapus). |
| `_activeCredentials` | `mapping(bytes32 => bool) private` | Status aktif/dicabut kartu per pintu dengan kunci `keccak256(abi.encode(doorId, cardUidHash))`. |
| `isGateway` | `mapping(address => bool) public` | Whitelist alamat signer Node.js Gateway yang diotorisasi oleh `owner`. |
| Konstanta Batas | `MAX_BATCH_SIZE = 50`<br>`MAX_PAGE_SIZE = 200` | Pembatas ukuran batch luring dan paginasi `getRecords(offset, limit)` agar aman dari *out-of-gas*. |

**Events On-Chain yang Dipancarkan:**
- `AccessRecorded(id, doorId, cardUidHash, actorName, direction, deviceTimestamp, blockTimestamp, syncMode, recordedBy)`
- `OfflineBatchSynced(firstId, lastId, count, recordedBy)`
- `CredentialRegistered(doorId, cardUidHash, role, timestamp, recordedBy)`
- `CredentialRevoked(doorId, cardUidHash, timestamp, recordedBy)`
- `GatewayUpdated(gateway, allowed)` & `OwnershipTransferred(previousOwner, newOwner)`

---

#### B. Struktur Data Backend Gateway & MQTT (`backend/src/`)

1. **State Utama Gateway (`GatewayService` / `seedData.js`)**:
   - `internetOnline`: `boolean` — status saklar konektivitas gateway ke broker & RPC.
   - `autoTraffic`: `boolean` — mengaktifkan generator tap acak tiap `6–11` detik.
   - `ledger`: `{ network, blockNumber, contractAddress, pingMs, lastFlush: { count, at } | null }`.
   - `roomIds`: `string[]` — 24 kamar di 3 lantai (`101`–`108`, `201`–`208`, `301`–`308`).
   - `nodes`: `Record<string, DoorNode>` — state tiap node ESP32 kamar.
   - `credentials`: `Credential[]` — daftar kredensial kartu (awal: 18 `resident`, 3 `admin`).
   - `auditLog`: `AuditEntry[]` — salinan terurut terbaru dari on-chain (`chain_{id}`) + entri optimistik `pending_{id}` saat flush berlangsung.
   - `localQueue`: `QueuedEvent[]` — antrean *store-and-forward* saat internet atau node luring.
   - `mqtt` & `gateway`: statistik broker MQTT (`connected`, `brokerUrl`, `activeSubscriptions`, `retainedTopics`, `messagesPublished`) dan status RPC signer (`rpcUrl`, `rpcReady`, `signerAddress`).

2. **Struktur Paket MQTT Simulasi (`MqttBrokerSimulator`)**:
   ```json
   {
     "id": "mqtt_a1b2c3d4e5f6",
     "topic": "dormchain/doors/101/nfc",
     "payload": {
       "roomId": "101",
       "uid": "04:53:30:31",
       "uidHash": "9f86d081...",
       "actorName": "Budi Santoso",
       "direction": "in",
       "eventAt": 1733112000000,
       "fromAutoTraffic": false
     },
     "qos": 1,
     "retain": false,
     "source": "esp32-101",
     "timestamp": 1733112000010
   }
   ```
   **Daftar Topik MQTT yang Digunakan:**
   - `dormchain/gateway/status` (`retain: true`) — status online/offline gateway & jumlah antrean.
   - `dormchain/doors/{roomId}/nfc` — publikasi event tap kartu NFC dari node kamar ke gateway.
   - `dormchain/doors/{roomId}/cmd` — perintah buka solenoid jarak jauh (`UNLOCK`, `pulseMs: 5000`).
   - `dormchain/doors/{roomId}/ack` — konfirmasi status solenoid (`unlocked` / `auto-relock` `locked`).
   - `dormchain/doors/{roomId}/whitelist` — pembaruan daftar izin kartu (`ADD` / `REVOKE`) beserta `cardUidHash`.
   - `dormchain/doors/{roomId}/telemetry` (`retain: true`) — status pemulihan keep-alive (`pong`, `rssi: -64`).
   - `dormchain/reader/com4/session` & `dormchain/reader/com4/tap` — sesi pendaftaran kartu baru di reader USB simulasi.

---

#### C. Struktur Data Kontrak Frontend (`frontend/src/services/contract.js` & `frontend/server.js`)

Server live HTML menyediakan konfigurasi runtime melalui `GET /api/config`:
- **`RuntimeConfig`**: `{ dataSource ('backend' | 'hardhat' | 'simulation'), rpcUrl, apiUrl }`

UI hanya berkomunikasi melalui kontrak interface `DataSource` dengan tipe objek utama berikut:

- **`DoorNode`**:
  `{ roomId, floor, hardwareOnline, battery, voltage, rssi, lockState ('locked' | 'unlocked'), presence ('inside' | 'outside'), lastAccess: { at, by, method } | null }`
- **`Credential`**:
  `{ id, name, phone, roomId, role ('resident' | 'admin'), uid, uidHash, validUntil ('YYYY-MM-DD'), status ('active' | 'revoked'), registeredAt, txHash }`
- **`AuditEntry`**:
  `{ id, chainRecordId?, eventAt, syncedAt, roomId, name, direction ('in' | 'out'), method ('nfc' | 'remote' | 'sensor'), syncMode ('realtime' | 'offline'), cardUidHash?, txHash, blockNumber, pendingSync? }`
- **`QueuedEvent`**:
  `{ id, eventAt, roomId, name, uid?, direction, method, reason ('internet' | 'node') }`
- **Aturan Kuota & Ambang Konstanta (`constants.js`)**:
  - `QUOTA_PER_DOOR`: `{ resident: 1, admin: 2 }`
  - `LOW_BATTERY_THRESHOLD`: `20` (%)
  - `ENROLLMENT_TIMEOUT_SECONDS`: `30` (detik)
  - `AUTO_RELOCK_MS`: `5000` (ms / 5 detik)
  - `EXPIRING_SOON_DAYS`: `3` (hari)

---

### 2.3 Penjelasan Setiap Stage Implementasi

Proyek dibangun secara bertahap dalam 6 stage berikut:

#### Stage 1 — Perancangan Smart Contract & Lingkungan Hardhat Lokal (`blockchain/`)
- Mengimplementasikan [DormChainAudit.sol](file:///d:/Installed%20Apps/Github_Project/SmartDoor_NFC/blockchain/contracts/DormChainAudit.sol) dengan fokus pada sifat **immutable audit ledger** (tidak ada fungsi ubah/hapus riwayat), pembatasan hak tulis (`onlyOwner` / `onlyAuthorized`), dan dukungan sinkronisasi batch luring (`recordOfflineBatch`).
- Mengonfigurasi [hardhat.config.js](file:///d:/Installed%20Apps/Github_Project/SmartDoor_NFC/blockchain/hardhat.config.js) dengan compiler Solidity `0.8.24` (optimizer 200 runs) dan jaringan `localhost` (`127.0.0.1:8545`, `chainId: 31337`).
- Membuat skrip [deploy.js](file:///d:/Installed%20Apps/Github_Project/SmartDoor_NFC/blockchain/scripts/deploy.js) yang men-deploy kontrak sekaligus menyalin `address`, `abi`, `chainId`, dan `deployedAt` ke `backend/src/blockchain/dormChainArtifact.json` dan `frontend/src/blockchain/dormChainArtifact.json` agar backend dan frontend selalu sinkron dengan alamat kontrak terbaru.

#### Stage 2 — Lapis Kriptografi Privasi SHA-256 & Sanitasi Input (`backend/src/utils/` & `frontend/src/utils/`)
- Menerapkan [crypto.js](file:///d:/Installed%20Apps/Github_Project/SmartDoor_NFC/backend/src/utils/crypto.js) berbasis modul native `node:crypto` (`sha256Hex`, `toBytes32Hash`, `sha256Bytes32`) untuk mengubah UID kartu MIFARE mentah menjadi format `bytes32` (`0x` + 64 karakter hex) sebelum dikirim ke smart contract.
- Menerapkan [sanitize.js](file:///d:/Installed%20Apps/Github_Project/SmartDoor_NFC/backend/src/utils/sanitize.js) di backend maupun [sanitize.js](file:///d:/Installed%20Apps/Github_Project/SmartDoor_NFC/frontend/src/utils/sanitize.js) di frontend (`sanitizeText`, `sanitizeName`, `sanitizePhone`, `sanitizeSearch`, `sanitizeEnum`, `sanitizeDate`, `validateEnrollmentForm`, serta `escapeHtml` untuk proteksi XSS di Vanilla DOM).

#### Stage 3 — Simulator Broker MQTT & Topik IoT (`backend/src/mqtt/mqttBrokerSim.js`)
- Membangun broker MQTT *in-process* (`MqttBrokerSimulator`) yang mendukung pola *publish/subscribe* standar IoT, pencocokan wildcard (`+` dan `#` lewat `matchMqttTopic`), penyimpanan *retained message*, saklar putus/sambung broker (`setConnected`), serta pencatatan 100 paket terakhir untuk diaudit lewat endpoint `GET /api/mqtt/messages`.

#### Stage 4 — Node.js Backend Gateway, FIFO Signer, Store-and-Forward & SSE (`backend/src/services/` & `routes/`)
- Membangun [blockchainClient.js](file:///d:/Installed%20Apps/Github_Project/SmartDoor_NFC/backend/src/blockchain/blockchainClient.js) yang bertindak sebagai **Gateway Signer Resmi** di sisi server. Dilengkapi `enqueueWrite()` (antrean FIFO) agar transaksi beruntun tidak bentrok *nonce*.
- Mengimplementasikan [gatewayService.js](file:///d:/Installed%20Apps/Github_Project/SmartDoor_NFC/backend/src/services/gatewayService.js) untuk menghubungkan event MQTT ke smart contract, menangani logika *store-and-forward* (`localQueue` -> `recordOfflineBatch` maksimal 50 item per transaksi saat pulih), *auto-relock* solenoid 5 detik, sesi pendaftaran reader NFC 30 detik, dan *health polling* RPC tiap 5 detik.
- Menyediakan REST API dan aliran real-time **Server-Sent Events (SSE)** pada `/api/events` di [api.js](file:///d:/Installed%20Apps/Github_Project/SmartDoor_NFC/backend/src/routes/api.js).

#### Stage 5 — Web Dashboard Vanilla HTML/CSS/JS, Live Server Node.js & Pola Adapter `DataSource` (`frontend/`)
- Membangun [server.js](file:///d:/Installed%20Apps/Github_Project/SmartDoor_NFC/frontend/server.js) menggunakan modul bawaan Node.js (`node:http`, `node:fs`, `node:path`, `node:url`) tanpa Vite maupun *bundler*: melayani berkas statis dengan proteksi *path traversal* & pemblokiran berkas sensitif, menyediakan `GET /api/config` (membaca `PORT`, `DATA_SOURCE`, `API_URL`, `RPC_URL` dari `.env` / `process.env`), menyajikan `ethers.min.js` melalui `GET /vendor/ethers.js`, dan mencetak log simulasi berwarna ANSI via `POST /api/terminal-log`.
- Merancang antarmuka [contract.js](file:///d:/Installed%20Apps/Github_Project/SmartDoor_NFC/frontend/src/services/contract.js) dan pemilih mode asinkron [dataSource.js](file:///d:/Installed%20Apps/Github_Project/SmartDoor_NFC/frontend/src/services/dataSource.js) (`loadConfig()`, `createDataSource()`, `initDataSource()`) agar UI dapat beralih mode (`backend` sebagai default `.env`, `hardhat` via `/vendor/ethers.js` + `fetch('/src/blockchain/dormChainArtifact.json')`, atau `simulation` *in-memory*) tanpa `import.meta.env`.
- Menghubungkan UI Vanilla JS dengan backend melalui [BackendDataSource.js](file:///d:/Installed%20Apps/Github_Project/SmartDoor_NFC/frontend/src/services/BackendDataSource.js) (`EventSource` SSE) dan `dataSource.subscribe()` di [app.js](file:///d:/Installed%20Apps/Github_Project/SmartDoor_NFC/frontend/src/app.js) dengan hash router (`#/overview`, `#/doors`, `#/users`, `#/audit`) serta tiga mount container terpisah (`#app-root`, `#modal-root`, `#toast-root`) di [index.html](file:///d:/Installed%20Apps/Github_Project/SmartDoor_NFC/frontend/index.html) agar modal dan input tetap stabil saat pembaruan latar belakang.
- Membangun arsitektur **Pure CSS3** modular (*Obsidian Telemetry*) di `frontend/styles/` ([tokens.css](file:///d:/Installed%20Apps/Github_Project/SmartDoor_NFC/frontend/styles/tokens.css), [base.css](file:///d:/Installed%20Apps/Github_Project/SmartDoor_NFC/frontend/styles/base.css), [layout.css](file:///d:/Installed%20Apps/Github_Project/SmartDoor_NFC/frontend/styles/layout.css), [components.css](file:///d:/Installed%20Apps/Github_Project/SmartDoor_NFC/frontend/styles/components.css)) serta 4 halaman operasional ([OverviewPage.js](file:///d:/Installed%20Apps/Github_Project/SmartDoor_NFC/frontend/src/pages/OverviewPage.js), [DoorControlPage.js](file:///d:/Installed%20Apps/Github_Project/SmartDoor_NFC/frontend/src/pages/DoorControlPage.js), [UsersPage.js](file:///d:/Installed%20Apps/Github_Project/SmartDoor_NFC/frontend/src/pages/UsersPage.js), [AuditLogPage.js](file:///d:/Installed%20Apps/Github_Project/SmartDoor_NFC/frontend/src/pages/AuditLogPage.js)) dan 32 komponen modular di `frontend/src/components/`.

#### Stage 6 — Verifikasi & Pengujian Terautomasi (`blockchain/test/`, `backend/test/`, & QA Frontend)
- **Smart Contract Test ([DormChainAudit.test.js](file:///d:/Installed%20Apps/Github_Project/SmartDoor_NFC/blockchain/test/DormChainAudit.test.js))**: Menguji 5 skenario inti (pencatatan `REALTIME`, `recordOfflineBatch` + paginasi, registrasi/pencabutan hash kartu, penolakan akun `intruder`, dan penolakan input tidak valid / melebihi `MAX_BATCH_SIZE`).
- **Backend Test ([backend.test.js](file:///d:/Installed%20Apps/Github_Project/SmartDoor_NFC/backend/test/backend.test.js))**: Menguji determinisme SHA-256, wildcard & retained message MQTT, serta integrasi REST API lengkap (`/api/health`, `/api/hash/sha256`, `/api/doors/101/unlock`, skenario internet OFF -> tap -> internet ON batch sync, sesi reader NFC -> register -> revoke, dan inspeksi `/api/mqtt/messages`).
- **Verifikasi Frontend Vanilla HTML/CSS/JS**: Menguji endpoint HTTP `frontend/server.js` (`/`, `/api/config`, `/vendor/ethers.js`, `/styles/*.css`, `/api/terminal-log`, blokir *path traversal*), memastikan 0 sisa React/Vite/Tailwind/JSX, 100% relative import `.js` valid, bebas raw `innerHTML`, serta verifikasi E2E alur bisnis pada 4 halaman di browser.

---

## 3. Final Presentation: Struktur Slide & Panduan Arahan Demo di UI

### 3.1 Kerangka Slide Presentasi (Siap Ekspor PDF / PowerPoint)

Susunan slide yang disarankan (10 slide padat dan berorientasi audiens dosen, auditor, dan user):

1. **Slide 1 — Judul & Identitas Proyek**: *DormChain: SmartDoor NFC & Local EVM Audit Ledger* + link GitHub `https://github.com/Alsragy/SmartDoor_NFC.git` + daftar anggota tim.
2. **Slide 2 — Latar Belakang & Masalah**: Risiko manipulasi log akses konvensional, ketergantungan penuh pada internet (pintu macet/log hilang saat Wi-Fi mati), dan privasi UID kartu fisik.
3. **Slide 3 — Solusi & Mandatory Components**: Pemetaan 7 komponen wajib (Hardhat, Solidity, MQTT Simulation, SHA-256, Node.js Backend, Web Dashboard, Active Git Repo).
4. **Slide 4 — Arsitektur Sistem (3-Lapis)**: Diagram alir `Dashboard Vanilla HTML/CSS/JS <-> Node.js Gateway (MQTT + SHA-256 + FIFO Signer) <-> Hardhat EVM`.
5. **Slide 5 — Desain Smart Contract & Keamanan Audit**: Penjelasan `DormChainAudit.sol` (*append-only*, `onlyAuthorized`, `bytes32 cardUidHash`, `deviceTimestamp` vs `blockTimestamp`).
6. **Slide 6 — Mekanisme Privasi SHA-256 & Protokol MQTT**: Transformasi UID MIFARE (`04:A2:8F:9C`) -> SHA-256 `bytes32` dan peta topik `dormchain/doors/{roomId}/*`.
7. **Slide 7 — Struktur Data & Aturan Bisnis**: Skema `AccessRecord`, `DoorNode`, `Credential`, `QueuedEvent`, kuota per pintu (`1 Penghuni, 2 Admin`), dan *fail-safe* baterai UPS `< 20%`.
8. **Slide 8 — Skenario Ketahanan Luring (*Store-and-Forward*)**: Penjelasan alur saat internet padam hingga auto-flush `recordOfflineBatch()` saat koneksi pulih.
9. **Slide 9 — Hasil Pengujian (Unit & Integration Test)**: Ringkasan 5 test Hardhat (`DormChainAudit.test.js`) dan test Node.js (`backend.test.js`).
10. **Slide 10 — Demo Langsung & Kesimpulan**: Ringkasan pencapaian sistem, keterbatasan simulasi saat ini (Hardhat lokal & MQTT in-process), dan rencana pengembangan ke hardware ESP32 fisik / L2 publik.

---

### 3.2 Arahan Demo Langsung di UI Secara Teks (Step-by-Step)

Pastikan sebelum demo dimulai, keempat proses lokal sudah berjalan:
1. Terminal 1: `cd blockchain; npx hardhat node`
2. Terminal 2: `cd blockchain; npx hardhat run scripts/deploy.js --network localhost`
3. Terminal 3: `cd backend; npm run dev`
4. Terminal 4: `cd frontend; node server.js` *(atau `npm start` / `npm run dev`)* -> buka `http://localhost:5173` di browser. *(Untuk demo cepat tanpa backend & Hardhat, cukup jalankan `$env:DATA_SOURCE="simulation"; node server.js` di folder `frontend/`.)*

Ikuti urutan arahan teks di UI berikut saat melakukan demo langsung:

#### Tahap 1 — Pengenalan Kondisi Awal & Telemetri (`Ringkasan & Monitoring`)
1. Mulai dari halaman default **Ringkasan & Monitoring** (`#/overview`).
2. Arahkan perhatian audiens ke **Topbar** bagian atas:
   - Tunjukkan indikator status jaringan berwarna hijau berkedip, nama jaringan (`Node.js Backend Gateway -> Hardhat (31337)`), nomor blok terkini (`#...`), dan latensi ping (`Ping ...ms`).
   - Tunjukkan tombol saklar **`Simulasi Internet: ON`**.
3. Arahkan perhatian ke kartu ringkasan dan panel samping kanan:
   - Pada **Peringatan Sistem**, tunjukkan sistem otomatis mendeteksi anomali awal: **`Node Kamar 203 hilang kontak`** (status Offline) serta peringatan **`Baterai kritis`** pada kamar **`104` (12%)**, **`208` (15%)**, dan **`302` (8%)**.
   - Pada **Antrean Lokal ESP32**, tunjukkan kondisi awal kosong (`0 event`).
   - Pada **Grid Kamar**, tunjukkan 24 node kamar lintas 3 lantai beserta status `Online`, kekuatan sinyal `RSSI`, persentase baterai, dan status `Solenoid Terkunci`.

#### Tahap 2 — Demo Buka Pintu Jarak Jauh & Auto-Relock (`Kontrol Pintu & Kamar`)
1. Klik menu navigasi kiri **`Kontrol Pintu & Kamar`** (`#/doors`).
2. Gunakan filter di bagian atas (misalnya klik chip **`Lantai 1`** dan **`Terisi`**, atau ketik `101` di kolom **`Cari kamar atau penghuni...`**).
3. Pada kartu kamar **`101`** (Budi Santoso), klik tombol **`Buka Pintu Jarak Jauh`**.
4. Pada dialog konfirmasi **`Buka Pintu Kamar 101?`**, tunjukkan detail kamar, sinyal node, dan baterai UPS, lalu klik **`Ya, Buka Pintu`**.
5. Amati langsung pada kartu kamar `101`:
   - Muncul notifikasi toast sukses berisi potongan **`txHash`**.
   - Status pada kartu berubah menjadi **`Solenoid Terbuka`** dengan keterangan **`Auto-relock dalam 5 detik`** (menghitung mundur) dan tombol berubah menjadi **`Pintu Terbuka (5 dtk)`** (nonaktif sementara).
   - Tunggu 5 detik tanpa menyentuh apa pun: kartu otomatis kembali menjadi **`Solenoid Terkunci`**.

#### Tahap 3 — Demo Pemulihan Node Offline Tunggal (`Ping Node`)
1. Kembali ke menu **`Ringkasan & Monitoring`** (`#/overview`).
2. Buka tombol bulat **Developer Mode** (ikon kode/chip mengambang di pojok kanan bawah layar) untuk membuka **`Panel Developer`**.
3. Pada bagian *Simulasikan tap kartu NFC di pintu*, pilih **`203 - Kevin Wijaya`** lalu klik **`Tap`**.
4. Tutup atau geser perhatian ke panel samping: karena Kamar `203` sedang offline meski internet ON, event tap tidak langsung ke blockchain melainkan masuk ke **Antrean Lokal ESP32** dengan label **`Node luring`**.
5. Pada panel **Peringatan Sistem**, klik tombol **`Ping Node`** di item **`Node Kamar 203 hilang kontak`**.
6. Tunjukkan hasilnya: Kamar `203` kembali online, antrean lokalnya kosong (`0 event`), dan notifikasi muncul bahwa 1 log susulan berhasil dikirim ke ledger.

#### Tahap 4 — Demo Simulasi Internet Padam & Sinkronisasi Batch (`Store-and-Forward`)
1. Pada **Topbar** bagian atas, klik saklar **`Simulasi Internet: ON`** agar berubah menjadi **`Simulasi Internet: OFF`** (warna merah).
2. Amati perubahan UI yang langsung terlihat:
   - Muncul banner peringatan oranye: **`Mode Luring: koneksi internet gateway terputus`**.
   - Seluruh 24 kartu pintu berubah menjadi badge **`Offline`** dengan keterangan **`Internet gateway OFF`**, dan tombol **`Buka Pintu Jarak Jauh`** serta **`Tambah Kartu`** menjadi nonaktif.
3. Buka kembali **Panel Developer** di kanan bawah:
   - Pilih salah satu kamar (misal **`101 - Budi Santoso`**), klik **`Tap`** sebanyak 2–3 kali (atau ubah ke kamar lain seperti **`102 - Siti Rahmawati`** lalu klik **`Tap`**).
   - Tunjukkan angka badge di tombol Topbar **`Simulasi Internet: OFF`** dan panel **Antrean Lokal ESP32** bertambah sesuai jumlah tap dengan keterangan **`Internet OFF`**.
4. Klik kembali tombol Topbar **`Simulasi Internet: OFF`** menjadi **`Simulasi Internet: ON`**.
5. Amati hasilnya: banner luring menghilang, muncul notifikasi hijau **`X log susulan tersinkron`**, dan panel **Antrean Lokal ESP32** kembali kosong (`0 event`) disertai waktu sinkronisasi terakhir.

#### Tahap 5 — Demo Pendaftaran & Pencabutan Kartu NFC (`Manajemen Pengguna NFC`)
1. Klik menu navigasi kiri **`Manajemen Pengguna NFC`** (`#/users`).
2. Tunjukkan 3 kartu ringkasan kuota di atas tabel (**Kredensial Aktif**, **Slot Penghuni Terpakai `Maks 1/pintu`**, **Slot Admin Terpakai `Maks 2/pintu`**).
3. Klik tombol **`Tambah Kartu`** di pojok kanan atas.
4. Pada modal **`Daftarkan Kartu NFC Baru`**:
   - Isi **Nama lengkap** (contoh: `Dewi Anggraini`), **Nomor telepon** (contoh: `+62 812-1111-2222`).
   - Pilih tipe **`Penghuni`**.
   - Buka dropdown **Kamar / node pintu**: tunjukkan bahwa kamar yang sudah penuh bertuliskan `(penuh)` dan tidak bisa dipilih, lalu pilih kamar kosong seperti **`Kamar 105`**.
   - Klik tombol **`Tambah Kartu`**.
5. Modal masuk ke tahap hitung mundur **30 detik** (*Menunggu kartu ditempel pada reader...*):
   - *(Opsional untuk menunjukkan timeout ke penguji: jelaskan jika dibiarkan 30 detik akan muncul layar `Waktu tunggu habis` dengan tombol `Coba Lagi`).*
   - Klik tombol **`Simulasikan Tap Sukses`**.
6. Tunjukkan layar **`Kredensial aktif`**: tampilkan **UID kartu**, **UID hash** (hasil SHA-256), dan **Tx hash** transaksi smart contract, lalu klik **`Selesai`**.
7. *(Opsional uji pencabutan/revoke)*: Cari baris **`Dewi Anggraini`** di tabel, klik tombol **`Cabut Akses`** pada baris tersebut, lalu klik **`Ya, Cabut Akses`** pada dialog konfirmasi untuk memperlihatkan perubahan status menjadi **`Dicabut`** (*revoked*).

#### Tahap 6 — Pembuktian Audit Blockchain (`Log Audit & Blockchain`)
1. Klik menu navigasi kiri **`Log Audit & Blockchain`** (`#/audit`).
2. Tunjukkan ringkasan di atas tabel: **Blok Terkini**, **Registry Kontrak** (alamat kontrak hasil deploy), **Akses Hari Ini** (rincian *real-time* vs *luring*), dan **Antrean Lokal ESP32**.
3. Gunakan filter status sinkronisasi:
   - Klik **`Real-time`** untuk melihat log buka pintu jarak jauh / tap saat online.
   - Klik **`Susulan Luring`** untuk membuktikan bahwa log saat internet/node mati tetap tercatat permanen lengkap dengan waktu kejadian asli vs waktu masuk blok, nomor blok, dan `txHash`.
4. Klik **`Semua Status`** lalu ketik nama atau nomor kamar di kolom **`Cari nama, kamar, atau hash...`** untuk mendemonstrasikan fitur pencarian audit bagi auditor.
