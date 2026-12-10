/**
 * HTTP-Schutzmaßnahmen: Sicherheits-Header, CORS nur für konfigurierte Origins (mit Anmeldedaten) und CSRF-Schutz
 * (Pflicht-Header `X-Visu-Client: 1` und Origin-Prüfung bei verändernden Anfragen, zusätzlich zu SameSite=Strict).
 */
import type { FastifyReply, FastifyRequest } from 'fastify';
import { CLIENT_HEADER } from '@/domain/online/contract';
import type { ServerConfig } from '../config';
import { ApiError } from '../http/errors';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function securityHeaders(config: ServerConfig): Record<string, string> {
  return {
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
    'content-security-policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    'cross-origin-opener-policy': 'same-origin',
    'cross-origin-resource-policy': 'same-site',
    'permissions-policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
    'cache-control': 'no-store',
    ...(config.production ? { 'strict-transport-security': 'max-age=31536000; includeSubDomains' } : {}),
  };
}

function corsHeaders(origin: string): Record<string, string> {
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-credentials': 'true',
    // ETag: Version des Datentresors (ADR-0020)
    'access-control-expose-headers': 'retry-after, etag',
  };
}

/** onRequest-Hook: setzt Header, beantwortet Preflights und weist CSRF-verdächtige Anfragen ab. */
export function httpGuard(config: ServerConfig) {
  const headers = securityHeaders(config);
  const allowed = new Set(config.appOrigins);
  return async (req: FastifyRequest, reply: FastifyReply): Promise<FastifyReply | undefined> => {
    reply.headers(headers);
    reply.header('vary', 'Origin');
    const origin = req.headers.origin;
    const originAllowed = typeof origin === 'string' && allowed.has(origin);
    if (originAllowed) reply.headers(corsHeaders(origin));

    if (req.method === 'OPTIONS') {
      if (!originAllowed) throw new ApiError('forbidden', 'Origin nicht erlaubt');
      // Früh antworten: bei async-Hooks `reply` zurückgeben, damit der Lebenszyklus endet.
      return reply
        .code(204)
        .header('access-control-allow-methods', 'GET, POST, PUT, PATCH, DELETE')
        // If-Match/If-None-Match: optimistische Nebenläufigkeit des Datentresors (ADR-0020)
        .header('access-control-allow-headers', `content-type, ${CLIENT_HEADER}, if-match, if-none-match`)
        .header('access-control-max-age', '600')
        .send();
    }
    if (SAFE_METHODS.has(req.method)) return undefined;
    if (req.headers[CLIENT_HEADER] !== '1') throw new ApiError('forbidden', `Header ${CLIENT_HEADER}: 1 fehlt`);
    // Ohne Origin-Header (z. B. Kommandozeilen-Clients) greifen Pflicht-Header und SameSite-Cookie.
    if (origin !== undefined && !originAllowed) throw new ApiError('forbidden', 'Origin nicht erlaubt');
    const site = req.headers['sec-fetch-site'];
    if (site === 'cross-site' && !originAllowed) throw new ApiError('forbidden', 'Websiteübergreifende Anfrage');
    return undefined;
  };
}

/** URL ohne Abfrageteil (für Protokolle – keine Werte aus Query-Strings in Logs). */
export function pathOnly(url: string | undefined): string {
  if (!url) return '';
  const i = url.indexOf('?');
  return i === -1 ? url : url.slice(0, i);
}
