import { FLOORS, HARDHAT_NETWORK_LABEL } from '../config/constants.js';
import { generateTxHash, sha256Hex } from '../utils/crypto.js';
import { isoDateFromNow } from '../utils/sanitize.js';

const ROOMS_PER_FLOOR = 8;

/** Penghuni utama per kamar. Kamar yang tidak ada di sini = kosong. */
const RESIDENTS = [
  ['101', 'Budi Santoso', '+62 812-8890-1123', 'BS01'],
  ['102', 'Siti Rahmawati', '+62 856-4200-8819', 'SR02'],
  ['103', 'Andi Wijaya', '+62 813-2201-7781', 'AW03'],
  ['104', 'Dimas Arya', '+62 822-7711-0099', 'DA04', 1],
  ['106', 'Nadia Putri', '+62 811-4456-2210', 'NP06'],
  ['107', 'Fajar Nugraha', '+62 857-3321-9087', 'FN07'],
  ['108', 'Rina Kartika', '+62 819-2234-5567', 'RK08'],
  ['201', 'Rian Pratama', '+62 899-2311-6678', 'RP21'],
  ['202', 'Yoga Saputra', '+62 812-6654-3321', 'YS22'],
  ['203', 'Kevin Wijaya', '+62 813-9002-3341', 'KW23'],
  ['204', 'Lestari Ayu', '+62 838-1209-4456', 'LA24'],
  ['205', 'Bagas Pranata', '+62 821-7790-1123', 'BP25'],
  ['206', 'Maya Sari', '+62 852-3398-7765', 'MS26'],
  ['208', 'Aulia Putri', '+62 878-1122-9904', 'AP28'],
  ['301', 'Farhan Malik', '+62 815-6678-2234', 'FM31'],
  ['302', 'Bayu Nugroho', '+62 817-4410-9988', 'BN32'],
  ['304', 'Citra Lestari', '+62 856-1123-4490', 'CL34'],
  ['306', 'Gilang Ramadhan', '+62 812-0098-7765', 'GR36'],
];

const ADMINS = [
  ['101', 'Pak Hendra', '+62 811-3444-9001', 'PH01'],
  ['201', 'Pak Hendra', '+62 811-3444-9001', 'PH21'],
  ['105', 'Bu Nur', '+62 821-6550-9988', 'BN05'],
];

/** Kondisi hardware awal yang menyimpang dari normal untuk memicu peringatan di dashboard. */
const NODE_OVERRIDES = {
  104: { battery: 12, voltage: 3.2, rssi: -61 },
  203: { hardwareOnline: false, battery: 65, rssi: -78 },
  208: { battery: 15, voltage: 3.3, rssi: -55 },
  302: { battery: 8, voltage: 2.9, rssi: -66 },
};

const uidFromSeed = (seed) => {
  const hex = Array.from(seed, (c) => c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'));
  return ['04', ...hex.slice(1, 4)].join(':');
};

function buildNodes(roomIds) {
  return Object.fromEntries(
    roomIds.map((roomId, index) => {
      const battery = 72 + ((index * 7) % 27);
      return [
        roomId,
        {
          roomId,
          floor: Number(roomId[0]),
          hardwareOnline: true,
          battery,
          voltage: Number((3.6 + battery / 250).toFixed(2)),
          rssi: -48 - ((index * 3) % 14),
          lockState: 'locked',
          presence: 'outside',
          lastAccess: null,
          ...NODE_OVERRIDES[roomId],
        },
      ];
    }),
  );
}

function buildCredentials(now) {
  const make = (role) => ([roomId, name, phone, seed, expiresInDays], i) => {
    const uid = uidFromSeed(seed);
    return {
      id: `cred_${seed.toLowerCase()}`,
      name,
      phone,
      roomId,
      role,
      uid,
      // Hash SHA-256 asli dihitung oleh Node.js crypto sejak awal
      uidHash: sha256Hex(uid),
      validUntil: isoDateFromNow(expiresInDays ?? (role === 'admin' ? 365 : 60 + i * 9)),
      status: 'active',
      registeredAt: now - (40 + i) * 86_400_000,
      txHash: generateTxHash(),
    };
  };
  return [...RESIDENTS.map(make('resident')), ...ADMINS.map(make('admin'))];
}

export function createInitialGatewayState({
  contractAddress = '0x0000000000000000000000000000000000000000',
  autoTraffic = true,
  now = Date.now(),
} = {}) {
  const roomIds = FLOORS.flatMap((floor) =>
    Array.from({ length: ROOMS_PER_FLOOR }, (_, i) => `${floor}${String(i + 1).padStart(2, '0')}`),
  );

  return {
    internetOnline: true,
    autoTraffic,
    ledger: {
      network: HARDHAT_NETWORK_LABEL,
      blockNumber: 0,
      contractAddress,
      pingMs: 0,
      lastFlush: null,
    },
    roomIds,
    nodes: buildNodes(roomIds),
    credentials: buildCredentials(now),
    auditLog: [],
    localQueue: [],
  };
}
