/**
 * Routen-Helfer: Zugriffsstufe, Sperrprüfung, Zod-Validierung von Pfad, Abfrage und Body, einheitliche Antworten.
 * Jede Route des Vertrags wird hierüber registriert (Prüfliste: `ENDPOINTS`).
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { z } from 'zod';
import { API_PREFIX } from '@/domain/online/contract';
import { isFlowMode } from '../config';
import type { AppContext, Viewer } from '../context';
import { ApiError, badRequest, forbidden, unauthorized } from './errors';

export type AuthLevel = 'public' | 'user' | 'moderator' | 'admin';

export interface Ctx<P, Q, B> {
  req: FastifyRequest;
  reply: FastifyReply;
  app: AppContext;
  viewer: Viewer | null;
  /** Angemeldetes Konto; wirft `unauthorized`, wenn niemand angemeldet ist. */
  readonly me: Viewer;
  params: P;
  query: Q;
  body: B;
  now: Date;
  /** Abweichender Erfolgsstatus für diese Antwort (z. B. 200 statt 201 bei idempotenter Wiederholung). */
  setStatus(code: number): void;
}

export interface RouteDef<P, Q, B> {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Pfad relativ zu `API_PREFIX`. */
  path: string;
  auth: AuthLevel;
  /** Schreibende Aktion: gesperrte Konten erhalten `suspended`. */
  write?: boolean;
  /** Immer ohne Anmeldung erreichbar (auch bei `requireLoginForReads`), z. B. Anmeldung und Status. */
  alwaysPublic?: boolean;
  /**
   * Auch ohne Altersbestätigung nutzbar, wenn der Server sie für die Community verlangt (`VISU_AGE_GATE=all` bei
   * Anbieter-Ablauf): Konto verwalten, exportieren, löschen, Alter bestätigen, Schutzfunktionen.
   */
  ageExempt?: boolean;
  /** Abweichende Höchstgröße des Bodys (Bytes), z. B. für verschlüsselte Fotos. */
  bodyLimit?: number;
  /** HTTP-Status bei Erfolg (Standard 200). */
  status?: number;
  params?: z.ZodType<P>;
  query?: z.ZodType<Q>;
  body?: z.ZodType<B>;
  /** Strengere Ratenbegrenzung dieser Route (Anfragen je Zeitfenster in ms). */
  rateLimit?: { max: number; timeWindow: number };
  handler: (ctx: Ctx<P, Q, B>) => unknown;
}

export function isModerator(v: Viewer | null): boolean {
  return v !== null && (v.role === 'moderator' || v.role === 'admin');
}

export function isSuspended(v: Pick<Viewer, 'suspendedUntil'>, now: Date): boolean {
  return v.suspendedUntil !== null && v.suspendedUntil > now.toISOString();
}

function formatIssues(where: string, issues: readonly z.core.$ZodIssue[]): string {
  // Nur Pfad und Art des Fehlers – nie die übermittelten Werte.
  return issues
    .slice(0, 5)
    .map((i) => `${[where, ...i.path.map(String)].join('.')}: ${i.message}`)
    .join('; ');
}

function parse<T>(schema: z.ZodType<T> | undefined, value: unknown, where: string): T {
  if (!schema) return undefined as T;
  const r = schema.safeParse(value ?? {});
  if (!r.success) throw badRequest(formatIssues(where, r.error.issues));
  return r.data;
}

/** Verlangt der Server die Altersbestätigung für die Community (Anbieter-Ablauf mit `VISU_AGE_GATE=all`)? */
export function communityNeedsAge(ctx: AppContext): boolean {
  return isFlowMode(ctx.config.ageVerification) && ctx.config.ageGate === 'all';
}

export function createRouter(app: FastifyInstance, ctx: AppContext) {
  const ageGate = communityNeedsAge(ctx);
  return function route<P = undefined, Q = undefined, B = undefined>(def: RouteDef<P, Q, B>): void {
    app.route({
      method: def.method,
      url: `${API_PREFIX}${def.path}`,
      ...(def.rateLimit ? { config: { rateLimit: def.rateLimit } } : {}),
      ...(def.bodyLimit ? { bodyLimit: def.bodyLimit } : {}),
      handler: async (req, reply) => {
        const now = ctx.now();
        let viewer = req.viewer;
        const needsLogin = def.auth !== 'public' || def.write || (ctx.config.requireLoginForReads && !def.alwaysPublic);
        if (ageGate && viewer && !viewer.ageVerified && !def.ageExempt) {
          // Ohne Altersbestätigung: nichts, was eine Anmeldung voraussetzt; öffentliche Inhalte wie abgemeldet.
          if (needsLogin) throw new ApiError('age_verification_required', 'Bitte zuerst das Alter bestätigen');
          viewer = null;
        }
        if (needsLogin && !viewer) throw unauthorized();
        if (def.auth === 'moderator' && !isModerator(viewer)) throw forbidden('Nur für Moderation');
        if (def.auth === 'admin' && viewer?.role !== 'admin') throw forbidden('Nur für Administration');
        if (def.write && viewer && isSuspended(viewer, now)) throw new ApiError('suspended', `Konto gesperrt bis ${viewer.suspendedUntil}`);
        let status = def.status ?? 200;
        const c: Ctx<P, Q, B> = {
          req,
          reply,
          app: ctx,
          viewer,
          get me(): Viewer {
            if (!viewer) throw unauthorized();
            return viewer;
          },
          params: parse(def.params, req.params, 'params'),
          query: parse(def.query, req.query, 'query'),
          body: parse(def.body, req.body, 'body'),
          now,
          setStatus: (code) => {
            status = code;
          },
        };
        const result = await def.handler(c);
        if (reply.sent) return reply;
        reply.code(status);
        return result ?? { ok: true };
      },
    });
  };
}

export type Router = ReturnType<typeof createRouter>;

export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}
