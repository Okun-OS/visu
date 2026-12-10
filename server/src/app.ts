/**
 * Fastify-Anwendung der optionalen Online-Funktionen (ADR-0018). `buildApp` startet keinen Port – Tests verwenden
 * `app.inject()`, `main.ts` ruft `listen` auf.
 */
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import { ErrorCodeSchema, type ErrorCode } from '@/domain/online/contract';
import { MockAgeFlow, type AgeFlowProvider } from './age/flow';
import { OidcAgeFlow } from './age/oidc';
import { SelfDeclarationVerifier, type AgeVerifier } from './age/verifier';
import { isFlowMode, startupPolicy, type ServerConfig } from './config';
import type { AppContext } from './context';
import { Db } from './db/database';
import { EventBus } from './events/bus';
import { ApiError } from './http/errors';
import { createRouter } from './http/route';
import { accountRoutes } from './routes/account';
import { ageRoutes } from './routes/age';
import { cardRoutes } from './routes/cards';
import { competitionRoutes } from './routes/competitions';
import { forumRoutes } from './routes/forum';
import { groupRoutes } from './routes/groups';
import { messageRoutes } from './routes/messages';
import { moderationRoutes } from './routes/moderation';
import { userRoutes } from './routes/users';
import { vaultRoutes } from './routes/vault';
import { verificationRoutes } from './routes/verification';
import { randomSecret } from './security/crypto';
import { httpGuard, pathOnly } from './security/http';
import { sessionResolver } from './security/session';
import { LoginThrottle } from './security/throttle';
import { expireSubmissions } from './services/verification';

export interface AppDeps {
  /** Anbindung eines Altersverifikationsdienstes (Pflicht bei `ageVerification: 'external'`). */
  ageVerifier?: AgeVerifier;
  /** Anbieter-Ablauf der Altersbestätigung (Pflicht bei `provider`; bei `oidc`/`mock` optional zum Ersetzen in Tests). */
  ageFlow?: AgeFlowProvider;
  /** HTTP-Client für Anfragen an den Altersprüfdienst (Tests). */
  fetch?: typeof fetch;
  /** Vorhandene Datenbank (sonst `config.dbPath`). Wird dann beim Schließen nicht geschlossen. */
  db?: Db;
  /** Ziel der Protokolle (Standard: stdout); nur bei `config.logger`. */
  logStream?: NodeJS.WritableStream;
}

const STATUS_CODES: Partial<Record<number, ErrorCode>> = {
  400: 'bad_request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not_found',
  409: 'conflict',
  413: 'payload_too_large',
  429: 'rate_limited',
};

export async function buildApp(config: ServerConfig, deps: AppDeps = {}): Promise<FastifyInstance> {
  const policy = startupPolicy(config);
  if (policy.error) throw new Error(policy.error);
  let ageVerifier: AgeVerifier;
  if (config.ageVerification === 'external') {
    if (!deps.ageVerifier || deps.ageVerifier.mode !== 'external') throw new Error('AGE_VERIFICATION=external erfordert eine AgeVerifier-Implementierung.');
    ageVerifier = deps.ageVerifier;
  } else {
    // Selbstauskunft bei der Registrierung; bei Anbieter-Abläufen folgt die echte Bestätigung danach (ADR-0019)
    ageVerifier = new SelfDeclarationVerifier();
  }
  let ageFlow: AgeFlowProvider | null = null;
  if (config.ageVerification === 'oidc') {
    if (!config.ageOidc) throw new Error('AGE_VERIFICATION=oidc erfordert VISU_AGE_OIDC_ISSUER und VISU_AGE_OIDC_CLIENT_ID.');
    ageFlow = deps.ageFlow ?? new OidcAgeFlow(config.ageOidc, { production: config.production, ...(deps.fetch ? { fetch: deps.fetch } : {}) });
  } else if (config.ageVerification === 'mock') {
    ageFlow = deps.ageFlow ?? new MockAgeFlow();
  } else if (config.ageVerification === 'provider') {
    if (!deps.ageFlow || deps.ageFlow.kind !== 'provider') throw new Error('AGE_VERIFICATION=provider erfordert eine Anbindung (AGE_FLOW_MODULE).');
    ageFlow = deps.ageFlow;
  }

  const db = deps.db ?? new Db(config.dbPath);
  let secret = config.serverSecret ?? db.meta('server_secret');
  if (!secret) {
    secret = randomSecret();
    db.setMeta('server_secret', secret);
  }
  const ctx: AppContext = {
    config,
    db,
    bus: new EventBus(),
    ageVerifier,
    ageFlow,
    throttle: new LoginThrottle(config.loginThrottle),
    recoveryThrottle: new LoginThrottle(config.loginThrottle),
    secret,
    streams: new Set(),
    now: config.now,
  };

  const app = Fastify({
    logger: config.logger
      ? {
          level: 'info',
          // Keine Query-Strings, Header oder Bodies in Protokollen (keine Messwerte, keine Tokens).
          serializers: {
            // Routenmuster statt konkretem Pfad: keine Pseudonyme oder IDs im Log.
            req: (req) => ({ method: req.method, url: req.routeOptions?.url ?? pathOnly(req.url), id: req.id }),
            res: (res) => ({ statusCode: res.statusCode }),
          },
          ...(deps.logStream ? { stream: deps.logStream } : {}),
        }
      : false,
    bodyLimit: config.bodyLimit,
    // Anzahl Hops als Funktion (wie proxy-addr), sonst true/Adressliste.
    trustProxy: typeof config.trustProxy === 'number' ? ((hops: number) => (_addr: string, i: number) => i < hops)(config.trustProxy) : config.trustProxy,
    requestIdHeader: false,
    // Keine automatischen HEAD-Routen (u. a. würde HEAD /events einen Stream öffnen).
    exposeHeadRoutes: false,
    return503OnClosing: true,
  });
  app.decorate('visu', ctx);
  app.decorateRequest('viewer', null);
  // Nur JSON-Bodies: keine „einfachen“ websiteübergreifenden Formular-/Text-Anfragen ohne Preflight.
  app.removeContentTypeParser(['text/plain']);

  app.setErrorHandler((err: FastifyError | ApiError, req, reply) => {
    if (err instanceof ApiError) {
      reply.headers(err.headers);
      return reply.code(err.statusCode).send(err.body());
    }
    if (err.code === 'FST_ERR_CTP_BODY_TOO_LARGE') return reply.code(413).send({ error: 'payload_too_large', message: 'Anfrage zu groß' });
    if (err.code === 'FST_ERR_CTP_INVALID_MEDIA_TYPE') return reply.code(415).send({ error: 'bad_request', message: 'Nur application/json' });
    const status = err.statusCode ?? 500;
    if (status < 500) {
      const code = STATUS_CODES[status] ?? 'bad_request';
      return reply.code(status).send({ error: ErrorCodeSchema.parse(code), message: status === 400 ? 'Ungültige Anfrage' : undefined });
    }
    // Nur Meldung und Stack – keine Bodies, keine Query-Strings.
    req.log.error({ err: { message: err.message, code: err.code, stack: err.stack } }, 'Interner Fehler');
    return reply.code(500).send({ error: 'internal' });
  });
  app.setNotFoundHandler((_req, reply) => reply.code(404).send({ error: 'not_found', message: 'Unbekannter Endpunkt' }));

  await app.register(cookie);
  app.addHook('onRequest', httpGuard(config));
  app.addHook('onRequest', sessionResolver(ctx));
  await app.register(rateLimit, {
    global: true,
    max: config.rateLimits.global,
    timeWindow: 60_000,
    hook: 'preHandler',
    keyGenerator: (req) => (req.viewer ? `u:${req.viewer.id}` : `ip:${req.ip}`),
    errorResponseBuilder: (_req, c) => new ApiError('rate_limited', `Zu viele Anfragen – bitte in ${c.after} erneut versuchen`, { status: c.statusCode }),
  });

  const route = createRouter(app, ctx);
  route({
    method: 'GET',
    path: '/health',
    auth: 'public',
    alwaysPublic: true,
    handler: () => ({
      ok: true,
      ageVerification: config.ageVerification,
      version: config.version,
      registration: config.registrationCodes.length ? 'code' : 'open',
      ...(isFlowMode(config.ageVerification) ? { ageGate: config.ageGate } : {}),
      ...(config.verificationEnabled ? { verification: true } : {}),
      accountRequired: config.accountRequired,
    }),
  });
  accountRoutes(route, ctx);
  ageRoutes(route, ctx);
  verificationRoutes(route, ctx);
  userRoutes(route, ctx);
  cardRoutes(route, ctx);
  forumRoutes(route, ctx);
  groupRoutes(route, ctx);
  messageRoutes(route, ctx);
  moderationRoutes(route, ctx);
  competitionRoutes(route, ctx);
  vaultRoutes(route, ctx);

  // Aufbewahrung: abgelaufene Sitzungen und Einladungen sowie gelesene Benachrichtigungen (> 90 Tage) entfernen.
  sweep(ctx);
  const sweeper = setInterval(() => sweep(ctx), 60 * 60 * 1000);
  sweeper.unref();

  // Offene Ereignis-Streams vor dem Schließen des Servers beenden, sonst wartet `close()` auf sie.
  app.addHook('preClose', async () => {
    clearInterval(sweeper);
    for (const close of [...ctx.streams]) close();
  });
  app.addHook('onClose', async () => {
    if (!deps.db) db.close();
  });

  return app;
}

/** Datensparsamkeit: entfernt, was nicht mehr gebraucht wird. Läuft beim Start und stündlich. */
export function sweep(ctx: AppContext): void {
  const now = ctx.now();
  const iso = now.toISOString();
  ctx.db.run('DELETE FROM sessions WHERE expires_at <= ?', iso);
  ctx.db.run('DELETE FROM group_invites WHERE expires_at <= ? OR uses >= max_uses', iso);
  ctx.db.run('DELETE FROM notifications WHERE read_at IS NOT NULL AND read_at <= ?', new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString());
  // ADR-0019: abgelaufene Anbieter-Abläufe; Fotos offener Einreichungen nach 14 Tagen, Metadaten nach 90 Tagen
  ctx.db.run('DELETE FROM age_flows WHERE expires_at <= ?', iso);
  expireSubmissions(ctx);
}
