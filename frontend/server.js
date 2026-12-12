import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/* ------------------------------------------------------------------ *
 * DormChain Frontend Live HTML Server (Pure Node.js ESM, Zero Build)
 * Menyajikan index.html, styles/, src/, /vendor/ethers.js, /api/config,
 * dan /api/terminal-log tanpa bundler.
 * ------------------------------------------------------------------ */

const __filename = fileURLToPath(import.meta.url);
const ROOT_DIR = path.dirname(__filename);
const ENV_PATH = path.join(ROOT_DIR, '.env');
const ETHERS_BUNDLE_PATH = path.join(ROOT_DIR, 'node_modules', 'ethers', 'dist', 'ethers.min.js');

/** Muat variabel dari frontend/.env tanpa menimpa process.env yang sudah ada. */
function loadEnvFile(envPath) {
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    if (!key || Object.prototype.hasOwnProperty.call(process.env, key)) continue;
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

loadEnvFile(ENV_PATH);

const parsedPort = Number.parseInt(process.env.PORT ?? '5173', 10);
const PORT = Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535 ? parsedPort : 5173;
const HOST = process.env.HOST || '127.0.0.1';

function getRuntimeConfig() {
  return {
    dataSource: (process.env.DATA_SOURCE || process.env.VITE_DATA_SOURCE || 'simulation').trim().toLowerCase(),
    rpcUrl: (process.env.RPC_URL || process.env.VITE_RPC_URL || 'http://127.0.0.1:8545').trim(),
    apiUrl: (process.env.API_URL || process.env.VITE_API_URL || 'http://127.0.0.1:4000').trim(),
  };
}

/* ------------------------------------------------------------------ *
 * Terminal log simulasi blockchain (POST /api/terminal-log)
 * ------------------------------------------------------------------ */

const LOG_ENDPOINT = '/api/terminal-log';
const MAX_BODY_BYTES = 16 * 1024;
const MAX_MESSAGE_LENGTH = 400;

const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';
const GRAY = '\x1b[90m';
const CYAN = '\x1b[36m';
const MAGENTA = '\x1b[35m';
const GREEN = '\x1b[32m';
const RED = '\x1b[31m';

/** type -> [kode warna ANSI, label] */
const LOG_TYPES = {
  success: ['\x1b[32m', 'SUCCESS'],
  hashing: ['\x1b[33m', 'HASHING'],
  process: ['\x1b[33m', 'PROCESS'],
  block: ['\x1b[35m', 'BLOCK'],
  queue: ['\x1b[33m', 'QUEUE'],
  error: ['\x1b[31m', 'FAILED'],
  info: ['\x1b[36m', 'INFO'],
};

/** Buang karakter kontrol (termasuk ESC) agar payload tidak bisa menyuntik ANSI ke terminal. */
// eslint-disable-next-line no-control-regex
const stripControl = (value) => String(value).replace(/[\u0000-\u001F\u007F-\u009F]/g, '').slice(0, MAX_MESSAGE_LENGTH);

function printLog({ message, type }) {
  const [color, label] = LOG_TYPES[type] ?? LOG_TYPES.info;
  const time = new Date().toLocaleTimeString('en-GB');
  console.log(
    `${GRAY}${time}${RESET} ${BOLD}${MAGENTA}[DormChain]${RESET} ${color}${BOLD}[${label}]${RESET} ${color}${stripControl(message)}${RESET}`,
  );
}

function handleTerminalLog(req, res) {
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.setHeader('Allow', 'POST');
    res.end();
    return;
  }

  const chunks = [];
  let totalBytes = 0;
  let tooLarge = false;

  req.on('data', (chunk) => {
    if (tooLarge) return;
    totalBytes += chunk.length;
    if (totalBytes > MAX_BODY_BYTES) {
      tooLarge = true;
      return;
    }
    chunks.push(chunk);
  });

  req.on('end', () => {
    if (tooLarge) {
      res.statusCode = 413;
      res.end();
      return;
    }
    try {
      const body = Buffer.concat(chunks).toString('utf8');
      const payload = JSON.parse(body);
      if (!payload || typeof payload.message !== 'string') {
        throw new Error('message wajib berupa string');
      }
      printLog(payload);
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end('{"ok":true}');
    } catch (error) {
      console.log(`${RED}[DormChain] Payload /api/terminal-log tidak valid: ${stripControl(error.message)}${RESET}`);
      res.statusCode = 400;
      res.end();
    }
  });

  req.on('error', () => {
    res.statusCode = 400;
    res.end();
  });
}

/* ------------------------------------------------------------------ *
 * Static File Server & API Handlers
 * ------------------------------------------------------------------ */

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
};

const BLOCKED_TOP_LEVEL = new Set([
  'server.js',
  'package.json',
  'package-lock.json',
  'node_modules',
]);

function sendText(res, statusCode, message) {
  res.writeHead(statusCode, {
    'Content-Type': 'text/plain; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(message);
}

function handleConfig(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    res.end();
    return;
  }

  const body = JSON.stringify(getRuntimeConfig());
  res.writeHead(200, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(req.method === 'HEAD' ? undefined : body);
}

async function serveFile(req, res, filePath, { contentType, cacheControl = 'no-cache' } = {}) {
  try {
    const stat = await fs.promises.stat(filePath);
    if (!stat.isFile()) {
      sendText(res, 404, 'Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const mime = contentType || MIME_TYPES[ext] || 'application/octet-stream';

    res.writeHead(200, {
      'Content-Type': mime,
      'Content-Length': stat.size,
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
    });

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) {
        sendText(res, 500, 'Internal Server Error');
      } else {
        res.destroy();
      }
    });
    stream.pipe(res);
  } catch (err) {
    if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) {
      sendText(res, 404, 'Not Found');
      return;
    }
    sendText(res, 500, 'Internal Server Error');
  }
}

async function handleVendorEthers(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    res.end();
    return;
  }

  await serveFile(req, res, ETHERS_BUNDLE_PATH, {
    contentType: 'application/javascript; charset=utf-8',
    cacheControl: 'public, max-age=3600',
  });
}

async function handleStatic(req, res, rawPath, decodedPath) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    res.end();
    return;
  }

  // Tolak null byte, backslash, atau percobaan path traversal sebelum normalisasi URL.
  if (
    rawPath.includes('\0') ||
    decodedPath.includes('\0') ||
    rawPath.includes('\\') ||
    decodedPath.includes('\\')
  ) {
    sendText(res, 403, 'Forbidden');
    return;
  }

  const rawSegments = rawPath.split('/');
  const decodedSegments = decodedPath.split('/');
  if (rawSegments.includes('..') || decodedSegments.includes('..')) {
    sendText(res, 403, 'Forbidden');
    return;
  }

  const targetPath = decodedPath === '/' ? '/index.html' : decodedPath;
  const cleanSegments = targetPath.split('/').filter(Boolean);

  // Blokir dotfile/dotdir (.env, .gitignore, .git, dll.)
  if (cleanSegments.some((segment) => segment.startsWith('.'))) {
    sendText(res, 403, 'Forbidden');
    return;
  }

  // Blokir berkas internal server dan node_modules langsung
  if (cleanSegments.length > 0 && BLOCKED_TOP_LEVEL.has(cleanSegments[0].toLowerCase())) {
    sendText(res, 403, 'Forbidden');
    return;
  }

  const normalized = path.normalize(path.join(...cleanSegments));
  const resolved = path.resolve(ROOT_DIR, normalized);

  if (resolved !== ROOT_DIR && !resolved.startsWith(ROOT_DIR + path.sep)) {
    sendText(res, 403, 'Forbidden');
    return;
  }

  await serveFile(req, res, resolved, { cacheControl: 'no-cache' });
}

const server = http.createServer(async (req, res) => {
  const rawUrl = req.url || '/';
  const queryIndex = rawUrl.indexOf('?');
  const rawPath = queryIndex >= 0 ? rawUrl.slice(0, queryIndex) : rawUrl;

  let decodedPath;
  try {
    decodedPath = decodeURIComponent(rawPath);
  } catch {
    sendText(res, 400, 'Bad Request');
    return;
  }

  if (decodedPath === LOG_ENDPOINT) {
    handleTerminalLog(req, res);
    return;
  }

  if (decodedPath === '/api/config') {
    handleConfig(req, res);
    return;
  }

  if (decodedPath === '/vendor/ethers.js') {
    await handleVendorEthers(req, res);
    return;
  }

  await handleStatic(req, res, rawPath, decodedPath);
});

server.on('error', (error) => {
  console.error(`${RED}[DormChain] Gagal menjalankan server frontend: ${error.message}${RESET}`);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  const cfg = getRuntimeConfig();
  console.log('');
  console.log(`  ${BOLD}${MAGENTA}[DormChain]${RESET} ${GREEN}Live HTML Server aktif${RESET}`);
  console.log(`  ${GRAY}URL          :${RESET} ${CYAN}http://localhost:${PORT}${RESET} ${GRAY}(http://${HOST}:${PORT})${RESET}`);
  console.log(`  ${GRAY}Data Source  :${RESET} ${BOLD}${cfg.dataSource}${RESET}`);
  console.log(`  ${GRAY}API URL      :${RESET} ${cfg.apiUrl}`);
  console.log(`  ${GRAY}RPC URL      :${RESET} ${cfg.rpcUrl}`);
  console.log(`  ${GRAY}Config API   :${RESET} ${CYAN}GET /api/config${RESET}`);
  console.log(`  ${GRAY}Ethers ESM   :${RESET} ${CYAN}GET /vendor/ethers.js${RESET}`);
  console.log(`  ${GRAY}Terminal Log :${RESET} ${CYAN}POST ${LOG_ENDPOINT}${RESET} ${GREEN}(aktif)${RESET}`);
  console.log('');
});
