/**
 * Error terstruktur untuk batas layanan DormChain Backend.
 * Kode error diselaraskan dengan `ServiceError` di frontend (`frontend/src/services/contract.js`).
 */
export class ServiceError extends Error {
  /**
   * @param {'OFFLINE' | 'NODE_OFFLINE' | 'QUOTA_EXCEEDED' | 'DUPLICATE_UID' | 'TIMEOUT' | 'ABORTED' | 'NOT_FOUND' | 'INVALID' | 'BUSY'} code
   * @param {string} message
   * @param {number} [statusCode]
   */
  constructor(code, message, statusCode) {
    super(message);
    this.name = 'ServiceError';
    this.code = code;
    this.statusCode = statusCode ?? statusCodeForError(code);
  }
}

export function statusCodeForError(code) {
  switch (code) {
    case 'INVALID':
      return 400;
    case 'NOT_FOUND':
      return 404;
    case 'TIMEOUT':
      return 408;
    case 'QUOTA_EXCEEDED':
    case 'DUPLICATE_UID':
    case 'BUSY':
      return 409;
    case 'ABORTED':
      return 499;
    case 'OFFLINE':
    case 'NODE_OFFLINE':
      return 503;
    default:
      return 500;
  }
}
