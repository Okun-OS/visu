/**
 * HTTP-Client des verschlüsselten Datentresors (ADR-0020): `GET /vault` (bedingt mit `If-None-Match`), `PUT /vault`
 * und `PUT /vault/keys` (beide mit `If-Match`). Gleiche Regeln wie `api.ts`: Sitzungs-Cookie, `X-Visu-Client: 1` bei
 * verändernden Anfragen, Körper vor dem Senden und Antworten danach per Vertragsschema geprüft, Fehler als `ApiError`.
 * Der Inhalt ist hier bereits verschlüsselt – dieser Client sieht keine Klartexte.
 */
import type { z } from 'zod';
import {
  API_PREFIX,
  CLIENT_HEADER,
  ENDPOINTS,
  ErrorSchema,
  parseVaultEtag,
  VaultKeysPutSchema,
  VaultMetaSchema,
  VaultPutSchema,
  VaultSchema,
  vaultEtag,
  type ErrorCode,
  type Vault,
  type VaultKeysPut,
  type VaultMeta,
  type VaultPut,
} from '@/domain/online/contract';
import { ApiError, CLIENT_HEADER_VALUE } from './api';
import { useOnline } from './session';

/** 409: Der Tresor hat inzwischen eine andere Version (`currentVersion` aus dem `ETag`, falls geliefert). */
export class VaultConflictError extends ApiError {
  constructor(readonly currentVersion: number | null) {
    super('conflict', 409);
    this.name = 'VaultConflictError';
  }
}

/** Ergebnis eines Abrufs: unverändert (304) oder der vollständige Tresor. */
export type VaultFetch = { notModified: true; version: number } | { notModified: false; vault: Vault };

const STATUS: Record<number, ErrorCode> = {
  400: 'bad_request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not_found',
  409: 'conflict',
  413: 'payload_too_large',
  429: 'rate_limited',
};

const path = (key: 'vault' | 'vaultPut' | 'vaultKeys'): string => ENDPOINTS[key].split(' ')[1]!;

export interface VaultApiOptions {
  /** Basisadresse des Servers ohne `/api/v1` (leer = gleiche Herkunft). */
  serverUrl: string;
  fetch?: typeof fetch;
}

export function createVaultApi(opts: VaultApiOptions) {
  const base = opts.serverUrl.replace(/\/+$/, '') + API_PREFIX;
  const doFetch = opts.fetch ?? ((...a: Parameters<typeof fetch>) => globalThis.fetch(...a));

  async function send(method: 'GET' | 'PUT', p: string, headers: Record<string, string>, body?: unknown): Promise<Response> {
    const h: Record<string, string> = { Accept: 'application/json', ...headers };
    const init: RequestInit = { method, headers: h, credentials: 'include', cache: 'no-store', referrerPolicy: 'no-referrer' };
    if (method !== 'GET') h[CLIENT_HEADER] = CLIENT_HEADER_VALUE;
    if (body !== undefined) {
      h['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    let res: Response;
    try {
      res = await doFetch(base + p, init);
    } catch {
      throw new ApiError('network', 0);
    }
    if (res.ok || res.status === 304) return res;
    if (res.status === 409) throw new VaultConflictError(parseVaultEtag(res.headers.get('etag')));
    let code: ErrorCode = STATUS[res.status] ?? (res.status >= 500 ? 'internal' : 'bad_request');
    let message: string | undefined;
    try {
      const err = ErrorSchema.safeParse(await res.json());
      if (err.success) {
        code = err.data.error;
        message = err.data.message?.slice(0, 300);
      }
    } catch {
      /* kein JSON – Code aus dem Status */
    }
    throw new ApiError(code, res.status, message);
  }

  async function parse<T extends z.ZodType>(schema: T, res: Response): Promise<z.infer<T>> {
    let json: unknown;
    try {
      json = await res.json();
    } catch {
      throw new ApiError('invalid_response', res.status);
    }
    const r = schema.safeParse(json);
    if (!r.success) throw new ApiError('invalid_response', res.status);
    return r.data;
  }

  function check<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
    const r = schema.safeParse(value);
    if (!r.success) throw new ApiError('invalid_request', 0);
    return r.data;
  }

  return {
    serverUrl: opts.serverUrl,
    /** Tresor abrufen; mit `knownVersion` antwortet der Server bei unverändertem Stand nur „304“. */
    async get(knownVersion?: number): Promise<VaultFetch> {
      const res = await send('GET', path('vault'), knownVersion !== undefined && knownVersion > 0 ? { 'If-None-Match': vaultEtag(knownVersion) } : {});
      if (res.status === 304) return { notModified: true, version: knownVersion ?? 0 };
      return { notModified: false, vault: await parse(VaultSchema, res) };
    },
    /** Neuen Stand speichern (Version `baseVersion + 1`); veraltete `baseVersion` → `VaultConflictError`. */
    async put(baseVersion: number, body: VaultPut): Promise<VaultMeta> {
      const res = await send('PUT', path('vaultPut'), { 'If-Match': vaultEtag(baseVersion) }, check(VaultPutSchema, body));
      return parse(VaultMetaSchema, res);
    },
    /** Nur Schlüsselfächer ändern (z. B. Wiederherstellungsfach); veraltete `baseVersion` → `VaultConflictError`. */
    async putKeys(baseVersion: number, body: VaultKeysPut): Promise<VaultMeta> {
      const res = await send('PUT', path('vaultKeys'), { 'If-Match': vaultEtag(baseVersion) }, check(VaultKeysPutSchema, body));
      return parse(VaultMetaSchema, res);
    },
  };
}

export type VaultApi = ReturnType<typeof createVaultApi>;

let cached: { url: string; api: VaultApi } | null = null;

/** Tresor-Client für die eingestellte Server-Adresse (oder `null`, wenn die Online-Funktionen aus sind). */
export function getVaultApi(): VaultApi | null {
  const { enabled, serverUrl } = useOnline.getState();
  if (!enabled || !serverUrl) return null;
  if (cached?.url !== serverUrl) cached = { url: serverUrl, api: createVaultApi({ serverUrl }) };
  return cached.api;
}
