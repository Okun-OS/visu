/** Einheitliche Fehlerantworten `{ error, message? }` (ErrorSchema des Vertrags). */
import type { ErrorCode } from '@/domain/online/contract';

const STATUS: Record<ErrorCode, number> = {
  bad_request: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  rate_limited: 429,
  blocked: 403,
  suspended: 403,
  age_verification_required: 403,
  limit_reached: 403,
  locked: 403,
  payload_too_large: 413,
  internal: 500,
};

export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly statusCode: number;
  readonly headers: Record<string, string>;

  constructor(code: ErrorCode, message?: string, opts: { status?: number; headers?: Record<string, string> } = {}) {
    super(message ?? code);
    this.code = code;
    this.statusCode = opts.status ?? STATUS[code];
    this.headers = opts.headers ?? {};
  }

  body(): { error: ErrorCode; message?: string } {
    return this.message && this.message !== this.code ? { error: this.code, message: this.message } : { error: this.code };
  }
}

export const badRequest = (message?: string) => new ApiError('bad_request', message);
export const notFound = (message = 'Nicht gefunden') => new ApiError('not_found', message);
export const forbidden = (message = 'Keine Berechtigung') => new ApiError('forbidden', message);
export const unauthorized = (message = 'Anmeldung erforderlich') => new ApiError('unauthorized', message);
export const conflict = (message?: string) => new ApiError('conflict', message);
