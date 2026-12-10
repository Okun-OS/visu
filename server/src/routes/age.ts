/**
 * Altersbestätigung über einen Anbieter-Ablauf (ADR-0019): Start, Rücksprung, Testanbieter.
 *
 * Sicherheit:
 * - `state` (32 Zufallsbytes) ist einmalig und 10 Minuten gültig; gespeichert nur als SHA-256.
 * - Bindung an den Browser, der den Ablauf gestartet hat: Cookie `visu_age_flow` (HttpOnly, SameSite=Lax, nur
 *   `/api/v1/age`, Vergleich in konstanter Zeit). Das Sitzungs-Cookie ist SameSite=Strict und kommt beim Rücksprung
 *   vom Anbieter (websiteübergreifend) nicht mit – deshalb diese eigene Bindung. Ohne sie könnte jemand einen fremden
 *   Browser die Prüfung für das eigene Konto durchlaufen lassen.
 * - Rücksprung in die App nur auf eine konfigurierte App-Origin (keine offene Weiterleitung), Ergebnis ohne Details.
 * - Gespeichert wird nur `age_verified_at` und `age_method` (Anbieter-Host).
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { AGE_RESULT_PARAM, API_PREFIX, type AgeResult } from '@/domain/online/contract';
import { MockAgeFlow } from '../age/flow';
import type { AppContext } from '../context';
import { ApiError, badRequest, conflict, notFound } from '../http/errors';
import type { Router } from '../http/route';
import { sha256Hex } from '../security/crypto';

export const AGE_FLOW_COOKIE = 'visu_age_flow';

interface FlowRow {
  state_hash: string;
  user_id: string;
  binding_hash: string;
  data: string;
  redirect_uri: string;
  return_to: string;
  expires_at: string;
}

function sameHash(value: string, expectedHex: string): boolean {
  const a = createHash('sha256').update(value, 'utf8').digest();
  const b = Buffer.from(expectedHex, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** Zieladresse in der App (Konto-Ansicht der Community-Seite) mit dem Ergebnis. */
export function appReturnUrl(base: string, result: AgeResult): string {
  return `${base}/community/?view=account&${AGE_RESULT_PARAM}=${result}`;
}

export function ageRoutes(route: Router, app: AppContext): void {
  const cookieOpts = { path: `${API_PREFIX}/age`, httpOnly: true, sameSite: 'lax' as const, secure: app.config.cookieSecure };
  /** Rücksprung-Adresse: konfiguriert; nur beim Testanbieter aus der Anfrage abgeleitet. */
  const redirectUriFor = (req: { protocol: string; host: string }): string | null =>
    app.config.ageRedirectUri ?? (app.ageFlow?.kind === 'mock' ? `${req.protocol}://${req.host}${API_PREFIX}/age/callback` : null);

  route({
    method: 'POST',
    path: '/age/start',
    auth: 'user',
    ageExempt: true,
    rateLimit: { max: 10, timeWindow: 10 * 60_000 },
    handler: async ({ me, req, reply, now }) => {
      const flow = app.ageFlow;
      if (!flow) throw notFound('Altersbestätigung über einen Anbieter ist auf diesem Server nicht eingerichtet');
      if (me.ageVerified) throw conflict('Das Alter ist bereits bestätigt');
      const redirectUri = redirectUriFor(req);
      if (!redirectUri) throw new ApiError('internal', 'Rücksprung-Adresse ist nicht konfiguriert');
      // Rücksprung in die App, aus der gestartet wurde (nur erlaubte Origins), sonst erste App-Origin bzw. dieselbe Adresse
      const origin = req.headers.origin;
      const returnTo = typeof origin === 'string' && app.config.appOrigins.includes(origin) ? origin : (app.config.appOrigins[0] ?? '');
      const state = randomBytes(32).toString('base64url');
      const binding = randomBytes(32).toString('base64url');
      let started: Awaited<ReturnType<typeof flow.start>>;
      try {
        started = await flow.start({ state, redirectUri, now });
      } catch {
        req.log.warn('Altersprüfdienst: Start fehlgeschlagen');
        throw new ApiError('internal', 'Der Altersprüfdienst ist derzeit nicht erreichbar', { status: 502 });
      }
      app.db.tx(() => {
        app.db.run('DELETE FROM age_flows WHERE user_id = ? OR expires_at <= ?', me.id, now.toISOString());
        app.db.run(
          `INSERT INTO age_flows (state_hash, user_id, binding_hash, data, redirect_uri, return_to, created_at, expires_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          sha256Hex(state),
          me.id,
          sha256Hex(binding),
          JSON.stringify(started.data),
          redirectUri,
          returnTo,
          now.toISOString(),
          new Date(now.getTime() + app.config.ageFlowTtlMs).toISOString(),
        );
      });
      reply.setCookie(AGE_FLOW_COOKIE, binding, { ...cookieOpts, maxAge: Math.floor(app.config.ageFlowTtlMs / 1000) });
      return { url: started.url };
    },
  });

  route({
    method: 'GET',
    path: '/age/callback',
    auth: 'public',
    alwaysPublic: true,
    ageExempt: true,
    query: z.record(z.string().max(64), z.union([z.string().max(4096), z.array(z.string().max(4096)).max(4)])),
    handler: async ({ query, req, reply, now }) => {
      const q: Record<string, string> = {};
      for (const [k, v] of Object.entries(query).slice(0, 30)) q[k] = Array.isArray(v) ? (v[0] ?? '') : v;
      const finish = (base: string, result: AgeResult) => {
        reply.clearCookie(AGE_FLOW_COOKIE, cookieOpts);
        return reply.code(303).header('location', appReturnUrl(base, result)).send();
      };
      const fallback = app.config.appOrigins[0] ?? '';
      const state = q.state;
      delete q.state;
      if (!app.ageFlow || !state) return finish(fallback, 'error');
      const row = app.db.get<FlowRow>('SELECT * FROM age_flows WHERE state_hash = ?', sha256Hex(state));
      if (!row) return finish(fallback, 'error');
      // Einmalig: sofort verbrauchen, auch wenn die Prüfung danach scheitert
      app.db.run('DELETE FROM age_flows WHERE state_hash = ?', row.state_hash);
      if (row.expires_at <= now.toISOString()) return finish(row.return_to, 'error');
      const binding = req.cookies[AGE_FLOW_COOKIE];
      if (!binding || binding.length > 128 || !sameHash(binding, row.binding_hash)) return finish(row.return_to, 'error');
      const outcome = await app.ageFlow.complete({ query: q, data: JSON.parse(row.data) as Record<string, string>, redirectUri: row.redirect_uri, now });
      if (outcome.over18) {
        app.db.run('UPDATE users SET age_verified_at = ?, age_method = ? WHERE id = ?', now.toISOString(), outcome.method.slice(0, 200), row.user_id);
        return finish(row.return_to, 'ok');
      }
      // Kein Ergebnis und keine Konto-ID im Protokoll – nur dass der Dienst technisch scheiterte
      if (outcome.reason === 'error') req.log.warn('Altersprüfdienst: Rücksprung konnte nicht ausgewertet werden');
      return finish(row.return_to, outcome.reason === 'cancelled' ? 'cancelled' : outcome.reason === 'error' ? 'error' : 'denied');
    },
  });

  route({
    method: 'GET',
    path: '/age/mock/authorize',
    auth: 'public',
    alwaysPublic: true,
    ageExempt: true,
    query: z.object({
      state: z.string().min(1).max(512),
      code_challenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
      redirect_uri: z.string().max(2048),
    }),
    handler: ({ query, req, reply, now }) => {
      const flow = app.ageFlow;
      if (!(flow instanceof MockAgeFlow)) throw notFound('Unbekannter Endpunkt');
      const expected = redirectUriFor(req)!;
      if (query.redirect_uri !== expected) throw badRequest('redirect_uri unbekannt');
      const link = (params: Record<string, string>) => {
        const u = new URL(expected);
        for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
        return escapeHtml(u.toString());
      };
      const adult = link({ code: flow.issue(query.code_challenge, true, now), state: query.state });
      const minor = link({ code: flow.issue(query.code_challenge, false, now), state: query.state });
      const cancel = link({ error: 'access_denied', state: query.state });
      const html = `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Test-Altersprüfung</title></head>
<body>
<h1>Test-Altersprüfung (nur Entwicklung)</h1>
<p>Dieser Testanbieter simuliert eine Altersprüfung, etwa eine Selfie-Altersschätzung. Es werden keine Daten erhoben.</p>
<ul>
<li><a href="${adult}" data-testid="mock-age-adult">Volljährig – bestätigen (Test)</a></li>
<li><a href="${minor}" data-testid="mock-age-minor">Nicht volljährig (Test)</a></li>
<li><a href="${cancel}" data-testid="mock-age-cancel">Abbrechen</a></li>
</ul>
</body></html>`;
      return reply.code(200).type('text/html; charset=utf-8').send(html);
    },
  });
}
