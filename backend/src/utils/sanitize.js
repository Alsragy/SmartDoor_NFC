// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2060-\u206F]/g;
const MARKUP_CHARS = /[<>`"\\{}$;]/g;
const NAME_DISALLOWED = /[^\p{L}\p{M}\s.'-]/gu;

export function sanitizeText(value, { maxLength = 80, trim = true } = {}) {
  if (typeof value !== 'string') return '';
  const cleaned = value
    .normalize('NFKC')
    .replace(CONTROL_CHARS, '')
    .replace(MARKUP_CHARS, '')
    .replace(/\s+/g, ' ')
    .trimStart()
    .slice(0, maxLength);
  return trim ? cleaned.trimEnd() : cleaned;
}

export function sanitizeName(value, options) {
  return sanitizeText(value, { maxLength: 60, ...options }).replace(NAME_DISALLOWED, '');
}

export function sanitizePhone(value, { trim = true } = {}) {
  if (typeof value !== 'string') return '';
  const cleaned = value
    .replace(/[^\d+\s-]/g, '')
    .replace(/(?!^)\+/g, '')
    .replace(/\s+/g, ' ')
    .trimStart()
    .slice(0, 20);
  return trim ? cleaned.trimEnd() : cleaned;
}

export function sanitizeEnum(value, allowed, fallback = '') {
  return allowed.includes(value) ? value : fallback;
}

export function sanitizeDate(value) {
  if (typeof value !== 'string') return '';
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '';
}

export function isoDateFromNow(offsetDays) {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
