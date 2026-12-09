import crypto from 'node:crypto';
import { ServiceError } from './errors.js';

/** Menghasilkan string hex acak sepanjang `byteLength` byte. */
export function randomHex(byteLength) {
  return crypto.randomBytes(byteLength).toString('hex');
}

/** Hash transaksi gaya EVM: 0x + 64 karakter hex. */
export function generateTxHash() {
  return `0x${randomHex(32)}`;
}

/** UID kartu MIFARE 4 byte: 04:A2:8F:9C */
export function generateCardUid() {
  const bytes = crypto.randomBytes(4);
  bytes[0] = 0x04;
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0').toUpperCase()).join(':');
}

export function generateId(prefix) {
  return `${prefix}_${randomHex(6)}`;
}

/**
 * Menghitung digest SHA-256 (64 karakter hex lowercase) memakai modul kriptografi native Node.js.
 * Deterministik dan identik dengan Web Crypto API maupun Hardhat scripts.
 */
export function sha256Hex(text) {
  return crypto.createHash('sha256').update(String(text), 'utf8').digest('hex');
}

/**
 * Mengonversi string hex SHA-256 (dengan atau tanpa prefiks `0x`) menjadi `bytes32`
 * sesuai tipe parameter `cardUidHash` pada smart contract `DormChainAudit`.
 */
export function toBytes32Hash(sha256HexString) {
  const clean = String(sha256HexString ?? '')
    .trim()
    .replace(/^0x/i, '')
    .toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(clean)) {
    throw new ServiceError('INVALID', 'Format hash SHA-256 tidak valid (harus 32 byte / 64 karakter hex).');
  }
  return `0x${clean}`;
}

/** Shortcut: hash input mentah dengan SHA-256 langsung ke format `bytes32` (`0x...`). */
export function sha256Bytes32(rawInput) {
  return toBytes32Hash(sha256Hex(rawInput));
}

/** Potong hash untuk tampilan ringkas di terminal log. */
export function shortHash(hash) {
  return `${String(hash).slice(0, 10)}...`;
}
