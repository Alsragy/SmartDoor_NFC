import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname);
const ROOT_PREFIX = ROOT_DIR.endsWith(path.sep) ? ROOT_DIR : `${ROOT_DIR}${path.sep}`;
const ENV_PATH = path.join(ROOT_DIR, '.env');

const LOG_ENDPOINT = '/api/terminal-log';
const CONFIG_ENDPOINT = '/api/config';
const ETHERS_VENDOR_ENDPOINT = '/vendor/ethers.js';

const MAX_BODY_BYTES = 16 * 1024;
const MAX_MESSAGE_LENGTH = 400;

const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';
const GRAY = '\x1b[90m';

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

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript',
  '.mjs': 'application/javascript',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

const BLOCKED_TOP_LEVEL = new Set([
  'node_modules',
  'server.js',
  'package.json',
  'package-lock.json',
  'README.md',
]);

/** Buang karakter kontrol (termasuk ESC) agar payload tidak bisa menyuntik ANSI ke terminal. */
// eslint-disable-next-line no-control-regex
const stripControl = (value) =>
  String(value).replace(/[\u0000-\u001F\u007F-\u009F]/g, '').slice(0, MAX_MESSAGE_LENGTH);

function printLog({ message, type }) {
  const [color, label] = LOG_TYPES[type] ?? LOG_TYPES.info;
  const time = new Date().toLocaleTimeString('en-GB');
  console.log(
    `${GRAY}${time}${RESET} ${BOLD}\x1b[35m[DormChain]${RESET} ${color}${BOLD}[${label}]${RESET} ${color}${stripControl(message)}${RESET}`,
  );
}

function parseEnvFile(filePath) {
  const parsed = {};
  if (!fs.existsSync(filePath)) return parsed;

  const raw = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const cleanLine = line.startsWith('export ') ? line.slice(7).trim() : line;
    const eqIndex = cleanLine.indexOf('=');
    if (eqIndex === -1) continue;

    const key = cleanLine.slice(0, eqIndex).trim();
    let value = cleanLine.slice(eqIndex + 1).trim();

    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }

    if (key) {
      parsed[key] = value;
    }
  }
  return parsed;
}

function getRuntimeConfig() {
  const fileEnv = parseEnvFile(ENV_PATH);
  const pick = (...keys) => {
    for (const key of keys) {
      const value = process.env[key] ?? fileEnv[key];
      if (value !== undefined && String(value).trim() !== '') {
        return String(value).trim();
      }
    }
    return '';
  };

  const rawPort = Number(pick('PORT'));
  const port = Number.isInteger(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : 5173;

  return {
    port,
    dataSource: (pick('DATA_SOURCE', 'VITE_DATA_SOURCE') || 'backend').toLowerCase(),
    rpcUrl: pick('RPC_URL', 'VITE_RPC_URL') || 'http://127.0.0.1:8545',
    apiUrl: pick('API_URL', 'VITE_API_URL') || 'http://127.0.0.1:4000',
  };
}

function sendResponse(res, statusCode, contentType, body, method = 'GET') {
  res.statusCode = statusCode;
  if (contentType) {
    res.setHeader('Content-Type', contentType);
  }
  if (method === 'HEAD') {
    res.end();
    return;
  }
  res.end(body);
}

function resolveEthersBundlePath() {
  const distDir = path.join(ROOT_DIR, 'node_modules', 'ethers', 'dist');
  const candidates = ['ethers.min.js', 'ethers.js'];
  for (const fileName of candidates) {
    const candidate = path.join(distDir, fileName);
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function handleTerminalLog(req, res) {
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.setHeader('Allow', 'POST');
    res.end();
    return;
  }

  let body = '';
  let tooLarge = false;
  let handled = false;

  req.on('data', (chunk) => {
    if (tooLarge) return;
    body += chunk;
    if (Buffer.byteLength(body, 'utf8') > MAX_BODY_BYTES) {
      tooLarge = true;
    }
  });

  req.on('end', () => {
    if (handled) return;
    handled = true;

    if (tooLarge) {
      res.statusCode = 413;
      res.end();
      return;
    }

    try {
      const payload = JSON.parse(body);
      if (!payload || typeof payload.message !== 'string') {
        throw new Error('message wajib berupa string');
      }
      printLog(payload);
      sendResponse(res, 200, 'application/json; charset=utf-8', '{"ok":true}');
    } catch (error) {
      console.log(
        `\x1b[31m[DormChain] Payload /api/terminal-log tidak valid: ${stripControl(error.message)}${RESET}`,
      );
      res.statusCode = 400;
      res.end();
    }
  });

  req.on('error', () => {
    if (handled) return;
    handled = true;
    res.statusCode = 400;
    res.end();
  });
}

async function handleStaticFile(req, res, rawUrlPath) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(rawUrlPath);
  } catch {
    sendResponse(res, 400, 'text/plain; charset=utf-8', 'Bad Request', req.method);
    return;
  }

  if (
    rawUrlPath.includes('\0') ||
    decodedPath.includes('\0') ||
    decodedPath.includes('\\') ||
    /(^|\/)\.\.(\/|$)/.test(rawUrlPath) ||
    /(^|\/)\.\.(\/|$)/.test(decodedPath)
  ) {
    sendResponse(res, 403, 'text/plain; charset=utf-8', 'Forbidden', req.method);
    return;
  }

  const relativeUrlPath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
  const resolvedPath = path.resolve(ROOT_DIR, relativeUrlPath);

  if (resolvedPath !== ROOT_DIR && !resolvedPath.startsWith(ROOT_PREFIX)) {
    sendResponse(res, 403, 'text/plain; charset=utf-8', 'Forbidden', req.method);
    return;
  }

  const relativeFromRoot = path.relative(ROOT_DIR, resolvedPath).split(path.sep).join('/');
  const pathSegments = relativeFromRoot.split('/');
  if (
    !relativeFromRoot ||
    pathSegments.some((segment) => segment.startsWith('.')) ||
    BLOCKED_TOP_LEVEL.has(pathSegments[0])
  ) {
    sendResponse(res, 403, 'text/plain; charset=utf-8', 'Forbidden', req.method);
    return;
  }

  try {
    const stat = await fs.promises.stat(resolvedPath);
    if (!stat.isFile()) {
      sendResponse(res, 404, 'text/plain; charset=utf-8', 'Not Found', req.method);
      return;
    }

    const ext = path.extname(resolvedPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const content = await fs.promises.readFile(resolvedPath);
    sendResponse(res, 200, contentType, content, req.method);
  } catch (error) {
    if (error && (error.code === 'ENOENT' || error.code === 'ENOTDIR')) {
      sendResponse(res, 404, 'text/plain; charset=utf-8', 'Not Found', req.method);
      return;
    }
    sendResponse(res, 500, 'text/plain; charset=utf-8', 'Internal Server Error', req.method);
  }
}

const startupConfig = getRuntimeConfig();

const server = http.createServer(async (req, res) => {
  const method = req.method || 'GET';
  const rawUrl = req.url || '/';
  const rawPath = rawUrl.split('?')[0] || '/';

  if (rawPath === LOG_ENDPOINT) {
    handleTerminalLog(req, res);
    return;
  }

  if (method !== 'GET' && method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET, HEAD');
    res.end();
    return;
  }

  if (rawPath === CONFIG_ENDPOINT) {
    const { dataSource, rpcUrl, apiUrl } = getRuntimeConfig();
    res.setHeader('Cache-Control', 'no-store');
    sendResponse(
      res,
      200,
      'application/json; charset=utf-8',
      JSON.stringify({ dataSource, rpcUrl, apiUrl }),
      method,
    );
    return;
  }

  if (rawPath === ETHERS_VENDOR_ENDPOINT) {
    const bundlePath = resolveEthersBundlePath();
    if (!bundlePath) {
      sendResponse(
        res,
        404,
        'text/plain; charset=utf-8',
        'ethers ESM bundle not found in node_modules/ethers/dist/',
        method,
      );
      return;
    }
    try {
      const bundleContent = await fs.promises.readFile(bundlePath);
      sendResponse(res, 200, 'application/javascript', bundleContent, method);
    } catch {
      sendResponse(res, 500, 'text/plain; charset=utf-8', 'Failed to read ethers bundle', method);
    }
    return;
  }

  await handleStaticFile(req, res, rawPath);
});

server.listen(startupConfig.port, () => {
  console.log('');
  console.log(
    `  ${BOLD}\x1b[35m[DormChain]${RESET} Frontend server aktif di \x1b[36mhttp://localhost:${startupConfig.port}${RESET}`,
  );
  console.log(
    `  ${BOLD}\x1b[35m[DormChain]${RESET} Mode sumber data aktif (\x1b[36mGET ${CONFIG_ENDPOINT}\x1b[0m): \x1b[32m${startupConfig.dataSource}${RESET}`,
  );
  console.log(
    `  ${BOLD}\x1b[35m[DormChain]${RESET} Terminal log simulasi aktif di \x1b[36mPOST ${LOG_ENDPOINT}${RESET}`,
  );
  console.log('');
});
