const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';
const GRAY = '\x1b[90m';

const LOG_TYPES = {
  success: ['\x1b[32m', 'SUCCESS'],
  hashing: ['\x1b[33m', 'HASHING'],
  process: ['\x1b[33m', 'PROCESS'],
  block: ['\x1b[35m', 'BLOCK'],
  queue: ['\x1b[33m', 'QUEUE'],
  mqtt: ['\x1b[36m', 'MQTT'],
  error: ['\x1b[31m', 'FAILED'],
  info: ['\x1b[36m', 'INFO'],
};

// eslint-disable-next-line no-control-regex
const stripControl = (value) => String(value).replace(/[\u0000-\u001F\u007F-\u009F]/g, '').slice(0, 500);

export function createLogger({ silent = false } = {}) {
  return {
    log(message, type = 'info') {
      if (silent) return;
      const [color, label] = LOG_TYPES[type] ?? LOG_TYPES.info;
      const time = new Date().toLocaleTimeString('en-GB');
      console.log(
        `${GRAY}${time}${RESET} ${BOLD}\x1b[35m[DormChain-BE]${RESET} ${color}${BOLD}[${label}]${RESET} ${color}${stripControl(message)}${RESET}`,
      );
    },
  };
}
