import { afterEach, describe, expect, it } from 'vitest';
import { API_PREFIX, HealthSchema, MeSchema, PreloginResponseSchema, SESSION_COOKIE } from '@/domain/online/contract';
import type { AgeVerifier } from '@/server/src/age/verifier';
import { buildApp, sweep } from '@/server/src/app';
import { defaultConfig, loadConfig, startupPolicy } from '@/server/src/config';
import { Client, Clock, DAY, makeApp, registerBody, testConfig, user, type TestEnv } from './helpers';

let env: TestEnv;
afterEach(async () => {
  await env?.app.close();
});

describe('Status und Grundschutz', () => {
  it('GET /health meldet Modus der Altersprüfung und Version', async () => {
    env = await makeApp({ version: '9.9.9' });
    const r = await new Client(env.app).get('/health');
    expect(r.status).toBe(200);
    expect(HealthSchema.parse(r.body)).toEqual({ ok: true, ageVerification: 'self', version: '9.9.9', registration: 'open', accountRequired: false });
  });

  it('setzt Sicherheits-Header und no-store auf jede Antwort', async () => {
    env = await makeApp();
    const r = await new Client(env.app).get('/health');
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['x-frame-options']).toBe('DENY');
    expect(r.headers['referrer-policy']).toBe('no-referrer');
    expect(String(r.headers['content-security-policy'])).toContain("default-src 'none'");
    expect(r.headers['cache-control']).toBe('no-store');
    const nf = await new Client(env.app).get('/gibt-es-nicht');
    expect(nf.status).toBe(404);
    expect(nf.body).toEqual({ error: 'not_found', message: 'Unbekannter Endpunkt' });
    expect(nf.headers['x-frame-options']).toBe('DENY');
  });

  it('verlangt X-Visu-Client bei verändernden Anfragen (CSRF)', async () => {
    env = await makeApp();
    const r = await env.app.inject({ method: 'POST', url: `${API_PREFIX}/auth/prelogin`, payload: { pseudonym: 'Anna' } });
    expect(r.statusCode).toBe(403);
    expect(r.json()).toMatchObject({ error: 'forbidden' });
  });

  it('weist fremde Origins ab und erlaubt konfigurierte (CORS mit Anmeldedaten)', async () => {
    env = await makeApp();
    const c = new Client(env.app);
    const evil = await c.req('POST', '/auth/prelogin', { pseudonym: 'Anna' }, { origin: 'https://evil.example' });
    expect(evil.status).toBe(403);
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
    const ok = await c.req('POST', '/auth/prelogin', { pseudonym: 'Anna' }, { origin: 'https://app.visu.test' });
    expect(ok.status).toBe(200);
    expect(ok.headers['access-control-allow-origin']).toBe('https://app.visu.test');
    expect(ok.headers['access-control-allow-credentials']).toBe('true');
    const cross = await c.req('POST', '/auth/prelogin', { pseudonym: 'Anna' }, { 'sec-fetch-site': 'cross-site' });
    expect(cross.status).toBe(403);

    const pre = await env.app.inject({ method: 'OPTIONS', url: `${API_PREFIX}/cards`, headers: { origin: 'https://app.visu.test', 'access-control-request-method': 'POST' } });
    expect(pre.statusCode).toBe(204);
    expect(pre.headers['access-control-allow-headers']).toContain('x-visu-client');
    const badPre = await env.app.inject({ method: 'OPTIONS', url: `${API_PREFIX}/cards`, headers: { origin: 'https://evil.example' } });
    expect(badPre.statusCode).toBe(403);
  });

  it('akzeptiert nur JSON und begrenzt die Größe des Bodys', async () => {
    env = await makeApp();
    const c = new Client(env.app);
    const text = await c.req('POST', '/auth/prelogin', 'pseudonym=Anna', { 'content-type': 'text/plain' });
    expect(text.status).toBe(415);
    const big = await c.post('/auth/prelogin', { pseudonym: 'Anna', pad: 'x'.repeat(70_000) });
    expect(big.status).toBe(413);
    expect(big.body).toEqual({ error: 'payload_too_large', message: 'Anfrage zu groß' });
    const broken = await c.req('POST', '/auth/prelogin', '{"pseudonym":', { 'content-type': 'application/json' });
    expect(broken.status).toBe(400);
    expect(broken.body.error).toBe('bad_request');
  });

  it('Validierungsfehler nennen Pfad, aber keine Werte', async () => {
    env = await makeApp();
    const r = await new Client(env.app).post('/auth/prelogin', { pseudonym: '1-geheim-123' });
    expect(r.status).toBe(400);
    expect(r.body.error).toBe('bad_request');
    expect(r.body.message).toContain('body.pseudonym');
    expect(r.body.message).not.toContain('geheim');
  });
});

describe('Registrierung und Anmeldung', () => {
  it('registriert, setzt ein HttpOnly/SameSite=Strict-Cookie und liefert /me', async () => {
    env = await makeApp();
    const c = new Client(env.app);
    const res = await c.raw('POST', '/auth/register', registerBody('Anna'));
    expect(res.statusCode).toBe(201);
    const cookie = res.cookies.find((x) => x.name === SESSION_COOKIE)!;
    expect(cookie.httpOnly).toBe(true);
    expect(cookie.sameSite).toBe('Strict');
    expect(cookie.path).toBe(API_PREFIX);
    expect(cookie.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    // Gespeichert wird nur der Hash des Tokens.
    const stored = env.app.visu.db.all<{ token_hash: string }>('SELECT token_hash FROM sessions');
    expect(stored).toHaveLength(1);
    expect(stored[0]!.token_hash).not.toBe(cookie.value);
    const me = await c.get('/me');
    expect(me.status).toBe(200);
    const parsed = MeSchema.parse(me.body);
    expect(parsed.user.pseudonym).toBe('Anna');
    expect(parsed.entitlements.limits.cards).toBe(3);
    expect(parsed.unread).toEqual({ messages: 0, notifications: 0 });
    // Der Server speichert nur scrypt(authSecret)
    const row = env.app.visu.db.get<{ auth_hash: string }>('SELECT auth_hash FROM users')!;
    expect(row.auth_hash.startsWith('scrypt$')).toBe(true);
  });

  it('Pseudonyme sind ohne Groß-/Kleinschreibung eindeutig; reservierte Namen sind gesperrt', async () => {
    env = await makeApp();
    await user(env.app, 'Anna');
    const dup = await new Client(env.app).post('/auth/register', registerBody('aNNA'));
    expect(dup.status).toBe(409);
    expect(dup.body.error).toBe('conflict');
    const reserved = await new Client(env.app).post('/auth/register', registerBody('Moderator'));
    expect(reserved.status).toBe(409);
  });

  it('verlangt alle Einwilligungen', async () => {
    env = await makeApp();
    const body = registerBody('Anna');
    const r = await new Client(env.app).post('/auth/register', { ...body, consents: { ...body.consents, adult: false } });
    expect(r.status).toBe(400);
  });

  it('Anmeldung, falsches Geheimnis, Abmeldung', async () => {
    env = await makeApp();
    const a = await user(env.app, 'Anna');
    const other = new Client(env.app);
    expect((await other.login('anna', 'AAAA')).status).toBe(401);
    const ok = await other.login('anna', a.authSecret);
    expect(ok.status).toBe(200);
    expect(ok.body.user.id).toBe(a.id);
    expect((await other.get('/me')).status).toBe(200);
    const out = await other.post('/auth/logout');
    expect(out.status).toBe(200);
    expect(other.cookie).toBeNull();
    expect((await other.get('/me')).status).toBe(401);
  });

  it('rotiert die Sitzung bei der Anmeldung (altes Token ungültig)', async () => {
    env = await makeApp();
    const a = await user(env.app, 'Anna');
    const old = a.cookie!;
    await a.login();
    expect(a.cookie).not.toBe(old);
    const stale = new Client(env.app);
    stale.cookie = old;
    expect((await stale.get('/me')).status).toBe(401);
    expect((await a.get('/me')).status).toBe(200);
  });

  it('Sitzungen laufen nach 30 Tagen ohne Nutzung ab und verlängern sich gleitend', async () => {
    env = await makeApp();
    const a = await user(env.app, 'Anna');
    env.clock.advance(20 * DAY);
    expect((await a.get('/me')).status).toBe(200); // verlängert bis Tag 50
    env.clock.advance(25 * DAY);
    expect((await a.get('/me')).status).toBe(200);
    env.clock.advance(31 * DAY);
    const expired = await a.get('/me');
    expect(expired.status).toBe(401);
    expect(env.app.visu.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM sessions')!.n).toBe(0);
  });

  it('räumt abgelaufene Sitzungen auch ohne erneuten Zugriff auf', async () => {
    env = await makeApp();
    await user(env.app, 'Anna');
    await user(env.app, 'Ben');
    env.clock.advance(31 * DAY);
    sweep(env.app.visu);
    expect(env.app.visu.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM sessions')!.n).toBe(0);
  });

  it('Passwortwechsel verlangt das aktuelle Geheimnis, versiegelt neu und beendet andere Sitzungen', async () => {
    env = await makeApp();
    const a = await user(env.app, 'Anna');
    const second = new Client(env.app);
    await second.login('Anna', a.authSecret);
    const body = { authSecret: a.authSecret, newAuthSecret: 'TmV1ZXNHZWhlaW1uaXM=', newAuthSalt: 'c2FsdDE=', newEncSalt: 'c2FsdDI=', encryptedPrivateKey: { iv: 'aXY=', ct: 'Y3Q=' } };
    expect((await a.post('/me/password', { ...body, authSecret: 'ZmFsc2No' })).status).toBe(401);
    const r = await a.post('/me/password', body);
    expect(r.status).toBe(200);
    expect(r.body.keys.encryptedPrivateKey).toEqual({ iv: 'aXY=', ct: 'Y3Q=' });
    expect((await second.get('/me')).status).toBe(401);
    expect((await a.get('/me')).status).toBe(200);
    const pre = await a.post('/auth/prelogin', { pseudonym: 'Anna' });
    expect(pre.body.authSalt).toBe('c2FsdDE=');
    expect((await new Client(env.app).login('Anna', a.authSecret)).status).toBe(401);
    expect((await new Client(env.app).login('Anna', 'TmV1ZXNHZWhlaW1uaXM=')).status).toBe(200);
  });
});

describe('Keine Kontoaufzählung', () => {
  it('prelogin liefert für unbekannte Pseudonyme deterministische Schein-Salze im gleichen Format', async () => {
    env = await makeApp();
    const a = await user(env.app, 'Anna');
    const c = new Client(env.app);
    const real = await c.post('/auth/prelogin', { pseudonym: 'anna' });
    const fake1 = await c.post('/auth/prelogin', { pseudonym: 'Unbekannt' });
    const fake2 = await c.post('/auth/prelogin', { pseudonym: 'unbekannt' });
    expect(real.status).toBe(200);
    expect(fake1.status).toBe(200);
    PreloginResponseSchema.parse(real.body);
    PreloginResponseSchema.parse(fake1.body);
    expect(fake1.body).toEqual(fake2.body);
    expect(fake1.body.authSalt).toHaveLength(real.body.authSalt.length);
    expect(fake1.body.authSalt).not.toBe(fake1.body.encSalt);
    expect(Object.keys(fake1.body).sort()).toEqual(Object.keys(real.body).sort());
    expect(a.me!.keys.encSalt).toBe(real.body.encSalt);
    // gleicher Server-Schlüssel → gleiche Schein-Salze auch nach Neustart
    const again = await makeApp();
    const fake3 = await new Client(again.app).post('/auth/prelogin', { pseudonym: 'Unbekannt' });
    expect(fake3.body).toEqual(fake1.body);
    await again.app.close();
  });

  it('gleiche Antwort für unbekanntes Pseudonym und falsches Geheimnis', async () => {
    env = await makeApp();
    await user(env.app, 'Anna');
    const c = new Client(env.app);
    const unknown = await c.login('Niemand', 'AAAA');
    const wrong = await c.login('Anna', 'AAAA');
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
  });
});

describe('Login-Drosselung und Ratenbegrenzung', () => {
  it('sperrt ein Pseudonym nach wiederholten Fehlversuchen (auch mit richtigem Geheimnis) mit Retry-After', async () => {
    env = await makeApp();
    const a = await user(env.app, 'Anna');
    const c = new Client(env.app);
    for (let i = 0; i < 5; i++) expect((await c.login('Anna', 'ZmFsc2No')).status).toBe(401);
    const locked = await c.login('Anna', a.authSecret);
    expect(locked.status).toBe(429);
    expect(locked.body.error).toBe('rate_limited');
    expect(Number(locked.headers['retry-after'])).toBeGreaterThan(0);
    // unbekannte Pseudonyme werden genauso gedrosselt
    for (let i = 0; i < 5; i++) await c.login('Niemand', 'ZmFsc2No');
    expect((await c.login('Niemand', 'ZmFsc2No')).status).toBe(429);
    env.clock.advance(31_000);
    expect((await c.login('Anna', a.authSecret)).status).toBe(200);
  });

  it('sperrt eine IP nach vielen Fehlversuchen über verschiedene Pseudonyme', async () => {
    env = await makeApp({ loginThrottle: { maxFailuresPerName: 100, maxFailuresPerIp: 3, windowMs: 60_000, baseDelayMs: 1000, maxDelayMs: 60_000 } });
    const c = new Client(env.app);
    for (const n of ['Aa1', 'Bb1', 'Cc1']) await c.login(n, 'ZmFsc2No');
    expect((await c.login('Dd1', 'ZmFsc2No')).status).toBe(429);
    const elsewhere = await env.app.inject({
      method: 'POST',
      url: `${API_PREFIX}/auth/login`,
      remoteAddress: '10.0.0.9',
      headers: { 'x-visu-client': '1' },
      payload: { pseudonym: 'Dd1', authSecret: 'ZmFsc2No' },
    });
    expect(elsewhere.statusCode).toBe(401);
  });

  it('begrenzt die Login-Route je IP (fastify rate-limit) mit einheitlicher Fehlerantwort', async () => {
    const clock = new Clock();
    const cfg = testConfig(clock);
    env = { app: await buildApp({ ...cfg, rateLimits: { ...cfg.rateLimits, login: 3 } }), clock };
    const c = new Client(env.app);
    for (let i = 0; i < 3; i++) expect((await c.login('Anna', 'ZmFsc2No')).status).toBe(401);
    const limited = await c.login('Anna', 'ZmFsc2No');
    expect(limited.status).toBe(429);
    expect(limited.body.error).toBe('rate_limited');
    expect(limited.headers['retry-after']).toBeDefined();
  });
});

describe('Altersverifikation und Startrichtlinie', () => {
  it('verweigert den Produktionsstart mit Selbstauskunft ohne ausdrückliche Freigabe', async () => {
    const prod = defaultConfig({ production: true, ageVerification: 'self' });
    expect(startupPolicy(prod).error).toMatch(/AGE_VERIFICATION=self/);
    await expect(buildApp(prod)).rejects.toThrow(/AGE_VERIFICATION=self/);
    const allowed = startupPolicy({ ...prod, allowSelfAgeInProduction: true });
    expect(allowed.error).toBeNull();
    expect(allowed.warnings.join(' ')).toMatch(/Selbstauskunft/);
    expect(() => loadConfig({ AGE_VERIFICATION: 'irgendwas' })).toThrow();
    const env2 = loadConfig({ NODE_ENV: 'production', VISU_APP_ORIGIN: 'https://a.example, https://b.example', PORT: '9000' });
    expect(env2.appOrigins).toEqual(['https://a.example', 'https://b.example']);
    expect(env2.cookieSecure).toBe(true);
    expect(env2.port).toBe(9000);
    expect(() => loadConfig({ VISU_APP_ORIGIN: 'https://a.example/pfad' })).toThrow();
  });

  it('external: verlangt eine Anbindung und ein gültiges Token', async () => {
    const clock = new Clock();
    await expect(buildApp(testConfig(clock, { ageVerification: 'external' }))).rejects.toThrow(/AgeVerifier/);
    const verifier: AgeVerifier = { mode: 'external', verify: async (t) => (t === 'gueltig' ? { ok: true, reference: 'avs-1' } : { ok: false, reason: 'abgelehnt' }) };
    env = { app: await buildApp(testConfig(clock, { ageVerification: 'external' }), { ageVerifier: verifier }), clock };
    const c = new Client(env.app);
    expect((await c.get('/health')).body.ageVerification).toBe('external');
    const none = await c.post('/auth/register', registerBody('Anna'));
    expect(none.status).toBe(403);
    expect(none.body.error).toBe('age_verification_required');
    const bad = await c.post('/auth/register', { ...registerBody('Anna'), ageVerificationToken: 'falsch' });
    expect(bad.body.error).toBe('age_verification_required');
    const ok = await c.post('/auth/register', { ...registerBody('Anna'), ageVerificationToken: 'gueltig' });
    expect(ok.status).toBe(201);
    const row = env.app.visu.db.get<{ age_verification: string; age_verification_ref: string }>('SELECT age_verification, age_verification_ref FROM users')!;
    expect(row).toEqual({ age_verification: 'external', age_verification_ref: 'avs-1' });
  });
});

describe('Konfiguration: Ratenlimits für Tests', () => {
  it('VISU_RATE_LIMIT_SCALE vervielfacht die Limits, ist im Produktionsbetrieb verboten', async () => {
    const { loadConfig } = await import('../../server/src/config');
    const base = loadConfig({}).rateLimits;
    const scaled = loadConfig({ VISU_RATE_LIMIT_SCALE: '10' }).rateLimits;
    expect(scaled.register).toBe(base.register * 10);
    expect(scaled.login).toBe(base.login * 10);
    expect(() => loadConfig({ NODE_ENV: 'production', VISU_RATE_LIMIT_SCALE: '10', VISU_ALLOW_SELF_AGE: '1' })).toThrow(/Produktionsbetrieb/);
  });
});

describe('Kontoaufzählung über Salze', () => {
  it('Schein-Salze haben exakt das Format echter App-Salze (base64url, 16 Byte, ohne Auffüllung)', async () => {
    const { randomSalt } = await import('@/online/crypto');
    const { fakeSalt } = await import('../../server/src/security/crypto');
    const real = randomSalt();
    const fake = fakeSalt('x'.repeat(32), 'auth', 'niemand');
    expect(fake).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(real).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });
});
