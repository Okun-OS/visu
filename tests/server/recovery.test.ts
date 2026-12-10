/**
 * Kontomodus: Health-Kennzeichen `accountRequired` und „Passwort vergessen?“ mit Wiederherstellungsschlüssel
 * (ohne E-Mail). Geprüft werden Verifizierer, Neu-Setzen des Passworts, Ungültigwerden des alten Schlüssels,
 * Drosselung, Ratenbegrenzung und „keine Kontoaufzählung“ (gleiche Antwort für unbekannte Pseudonyme).
 * Zusätzlich ein Durchlauf mit der echten Client-Kryptografie (`online/account`) gegen den Server.
 */
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { AccountExportSchema, HealthSchema, MeSchema, SESSION_COOKIE } from '@/domain/online/contract';
import { loadConfig } from '@/server/src/config';
import * as account from '@/online/account';
import { createApi } from '@/online/api';
import { decryptMessage, deriveConversationKey, encryptMessage, generateKeyPair, importPrivateKey } from '@/online/crypto';
import { b64, Client, makeApp, registerBody, type TestEnv } from './helpers';

let env: TestEnv | null = null;
afterEach(async () => {
  await env?.app.close();
  env = null;
});

const sealed = () => ({ iv: b64(12), ct: b64(180) });
const recoveryData = (authSecret = b64(32)) => ({ authSecret, encryptedPrivateKey: sealed() });

async function registerWithRecovery(app: FastifyInstance, pseudonym: string) {
  const c = new Client(app);
  const recovery = recoveryData();
  await c.register(pseudonym, { recovery } as never);
  return { c, recovery };
}

describe('Health: Kontomodus', () => {
  it('meldet accountRequired (Standard aus, per Konfiguration an)', async () => {
    env = await makeApp();
    expect(HealthSchema.parse((await new Client(env.app).get('/health')).body).accountRequired).toBe(false);
    await env.app.close();
    env = await makeApp({ accountRequired: true });
    expect(HealthSchema.parse((await new Client(env.app).get('/health')).body).accountRequired).toBe(true);
  });

  it('Standard aus der Umgebung: an, wenn der Server die App ausliefert; ausdrückliche Angabe hat Vorrang', () => {
    expect(loadConfig({}).accountRequired).toBe(false);
    expect(loadConfig({ VISU_STATIC_DIR: '/app/out' }).accountRequired).toBe(true);
    expect(loadConfig({ VISU_STATIC_DIR: '  ' }).accountRequired).toBe(false);
    expect(loadConfig({ VISU_STATIC_DIR: '/app/out', VISU_ACCOUNT_REQUIRED: '0' }).accountRequired).toBe(false);
    expect(loadConfig({ VISU_ACCOUNT_REQUIRED: '1' }).accountRequired).toBe(true);
    expect(loadConfig({ VISU_ACCOUNT_REQUIRED: 'false' }).accountRequired).toBe(false);
  });
});

describe('Wiederherstellungsschlüssel', () => {
  it('Registrierung speichert nur scrypt des Verifizierers und den versiegelten Schlüssel; /me meldet nur „vorhanden“', async () => {
    env = await makeApp();
    const { c, recovery } = await registerWithRecovery(env.app, 'Anna');
    const me = MeSchema.parse((await c.get('/me')).body);
    expect(me.recovery).toEqual({ enabled: true, setAt: env.clock.now().toISOString() });
    const row = env.app.visu.db.get<{ recovery_hash: string; recovery_sealed_key: string }>('SELECT recovery_hash, recovery_sealed_key FROM users')!;
    expect(row.recovery_hash.startsWith('scrypt$')).toBe(true);
    expect(row.recovery_hash).not.toContain(recovery.authSecret);
    expect(JSON.parse(row.recovery_sealed_key)).toEqual(recovery.encryptedPrivateKey);
    // Weder /me noch der Export enthalten Verifizierer oder den damit versiegelten Schlüssel
    const exp = await c.get('/me/export');
    expect(AccountExportSchema.parse(exp.body).account.recoverySetAt).toBe(me.recovery!.setAt);
    for (const body of [JSON.stringify(me), JSON.stringify(exp.body)]) {
      expect(body).not.toContain(row.recovery_hash);
      expect(body).not.toContain(recovery.encryptedPrivateKey.ct);
    }
    // Ohne Wiederherstellungsdaten (ältere Konten): „nicht vorhanden“
    const b = await new Client(env.app).register('Ben');
    expect(b.me!.recovery).toEqual({ enabled: false, setAt: null });
  });

  it('POST /auth/recover: richtiger Schlüssel liefert den versiegelten Schlüssel; falscher, unbekanntes Pseudonym und Konto ohne Schlüssel antworten gleich', async () => {
    env = await makeApp();
    const { recovery } = await registerWithRecovery(env.app, 'Anna');
    await new Client(env.app).register('Ohneschluessel');
    const anon = new Client(env.app);
    const ok = await anon.post('/auth/recover', { pseudonym: 'anna', recoveryAuth: recovery.authSecret });
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ encryptedPrivateKey: recovery.encryptedPrivateKey });
    // Keine Sitzung durch den ersten Schritt
    expect(anon.cookie).toBeNull();

    const wrong = await anon.post('/auth/recover', { pseudonym: 'Anna', recoveryAuth: b64(32) });
    const unknown = await anon.post('/auth/recover', { pseudonym: 'Niemand', recoveryAuth: b64(32) });
    const none = await anon.post('/auth/recover', { pseudonym: 'Ohneschluessel', recoveryAuth: b64(32) });
    for (const r of [wrong, unknown, none]) {
      expect(r.status).toBe(401);
      expect(r.body).toEqual({ error: 'unauthorized', message: 'Pseudonym oder Wiederherstellungsschlüssel falsch' });
    }
  });

  it('POST /auth/recover/reset: neues Passwort, neuer Wiederherstellungsschlüssel, alle Sitzungen enden, neu angemeldet', async () => {
    env = await makeApp();
    const { c: anna, recovery } = await registerWithRecovery(env.app, 'Anna');
    const newSecret = b64(32);
    const fresh = recoveryData();
    const body = { pseudonym: 'Anna', recoveryAuth: recovery.authSecret, newAuthSecret: newSecret, newAuthSalt: b64(16), newEncSalt: b64(16), encryptedPrivateKey: sealed(), recovery: fresh };

    // Falscher Schlüssel → nichts ändert sich
    const bad = await new Client(env.app).post('/auth/recover/reset', { ...body, recoveryAuth: b64(32) });
    expect(bad.status).toBe(401);
    expect((await anna.get('/me')).status).toBe(200);
    // Der alte Wiederherstellungsschlüssel darf nicht weiterverwendet werden
    expect((await new Client(env.app).post('/auth/recover/reset', { ...body, recovery: { ...fresh, authSecret: recovery.authSecret } })).status).toBe(400);

    const device = new Client(env.app);
    const r = await device.post('/auth/recover/reset', body);
    expect(r.status).toBe(200);
    const me = MeSchema.parse(r.body);
    expect(me.keys.encryptedPrivateKey).toEqual(body.encryptedPrivateKey);
    expect(me.keys.encSalt).toBe(body.newEncSalt);
    expect(me.recovery?.enabled).toBe(true);
    expect(device.cookie).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect((await device.get('/me')).status).toBe(200);
    // Alte Sitzung beendet, altes Passwort ungültig, neues gültig, Salz aus prelogin neu
    expect((await anna.get('/me')).status).toBe(401);
    expect((await new Client(env.app).login('Anna', anna.authSecret)).status).toBe(401);
    expect((await new Client(env.app).login('Anna', newSecret)).status).toBe(200);
    expect((await device.post('/auth/prelogin', { pseudonym: 'Anna' })).body.authSalt).toBe(body.newAuthSalt);
    // Alter Wiederherstellungsschlüssel ungültig, neuer gültig
    expect((await device.post('/auth/recover', { pseudonym: 'Anna', recoveryAuth: recovery.authSecret })).status).toBe(401);
    const again = await device.post('/auth/recover', { pseudonym: 'Anna', recoveryAuth: fresh.authSecret });
    expect(again.status).toBe(200);
    expect(again.body.encryptedPrivateKey).toEqual(fresh.encryptedPrivateKey);
  });

  it('Drosselung je Pseudonym: nach 5 Fehlversuchen Wartezeit (auch mit richtigem Schlüssel); die normale Anmeldung bleibt möglich', async () => {
    env = await makeApp();
    const { c: anna, recovery } = await registerWithRecovery(env.app, 'Anna');
    const anon = new Client(env.app);
    for (let i = 0; i < 5; i++) expect((await anon.post('/auth/recover', { pseudonym: 'Anna', recoveryAuth: b64(32) })).status).toBe(401);
    const locked = await anon.post('/auth/recover', { pseudonym: 'Anna', recoveryAuth: recovery.authSecret });
    expect(locked.status).toBe(429);
    expect(Number(locked.headers['retry-after'])).toBeGreaterThan(0);
    // Unbekannte Pseudonyme werden genauso gedrosselt (keine Kontoaufzählung über die Sperre)
    for (let i = 0; i < 5; i++) await anon.post('/auth/recover', { pseudonym: 'Niemand', recoveryAuth: b64(32) });
    expect((await anon.post('/auth/recover', { pseudonym: 'Niemand', recoveryAuth: b64(32) })).status).toBe(429);
    // Eigene Drosselung: die Anmeldung mit Passwort ist nicht gesperrt
    expect((await new Client(env.app).login('Anna', anna.authSecret)).status).toBe(200);
    // Nach Ablauf der Wartezeit wieder möglich
    env.clock.advance(60_000);
    expect((await anon.post('/auth/recover', { pseudonym: 'Anna', recoveryAuth: recovery.authSecret })).status).toBe(200);
  });

  it('Ratenbegrenzung der Route je IP', async () => {
    env = await makeApp({
      rateLimits: { global: 1000, prelogin: 1000, login: 1000, register: 1000, reports: 1000, messages: 1000, posts: 1000, chat: 1000, verifications: 1000, recover: 3, vault: 100_000 },
    });
    const anon = new Client(env.app);
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) statuses.push((await anon.post('/auth/recover', { pseudonym: `Name${i}x`, recoveryAuth: b64(32) })).status);
    expect(statuses).toEqual([401, 401, 401, 429]);
  });

  it('POST /me/recovery: nur angemeldet und mit aktuellem Passwort; ersetzt den alten Schlüssel', async () => {
    env = await makeApp();
    const { c: anna, recovery } = await registerWithRecovery(env.app, 'Anna');
    const next = recoveryData();
    expect((await new Client(env.app).post('/me/recovery', { authSecret: anna.authSecret, recovery: next })).status).toBe(401);
    expect((await anna.post('/me/recovery', { authSecret: b64(32), recovery: next })).status).toBe(401);
    env.clock.advance(1000);
    const r = await anna.post('/me/recovery', { authSecret: anna.authSecret, recovery: next });
    expect(r.status).toBe(200);
    expect(r.body.recovery).toEqual({ enabled: true, setAt: env.clock.now().toISOString() });
    expect((await anna.post('/auth/recover', { pseudonym: 'Anna', recoveryAuth: recovery.authSecret })).status).toBe(401);
    expect((await anna.post('/auth/recover', { pseudonym: 'Anna', recoveryAuth: next.authSecret })).status).toBe(200);
  });

  it('Eingaben strikt geprüft (Pseudonym, Format), ohne Werte in der Fehlermeldung', async () => {
    env = await makeApp();
    const r = await new Client(env.app).post('/auth/recover', { pseudonym: 'Anna', recoveryAuth: 'kein base64!' });
    expect(r.status).toBe(400);
    expect(r.body.message).toContain('body.recoveryAuth');
    expect(r.body.message).not.toContain('kein base64');
    const reg = await new Client(env.app).post('/auth/register', { ...registerBody('Carla'), recovery: { authSecret: b64(32) } });
    expect(reg.status).toBe(400);
  });
});

/** `fetch` für den API-Client über `app.inject` (mit Sitzungs-Cookie wie im Browser). */
function injectFetch(app: FastifyInstance): typeof fetch {
  let cookie: string | null = null;
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const res = await app.inject({
      method: (init?.method ?? 'GET') as 'GET',
      url: url.pathname + url.search,
      headers: { ...((init?.headers as Record<string, string>) ?? {}), ...(cookie ? { cookie: `${SESSION_COOKIE}=${cookie}` } : {}) },
      ...(typeof init?.body === 'string' ? { payload: init.body } : {}),
    });
    const set = res.cookies.find((c) => c.name === SESSION_COOKIE);
    if (set) cookie = set.value || null;
    return new Response(res.statusCode === 204 ? null : res.body, { status: res.statusCode, headers: { 'content-type': String(res.headers['content-type'] ?? 'application/json') } });
  }) as typeof fetch;
}

describe('Durchlauf mit der Client-Kryptografie', () => {
  it('Registrieren → Passwort vergessen → mit neuem Passwort anmelden; Schlüsselpaar und Nachrichten bleiben', { timeout: 60_000 }, async () => {
    env = await makeApp();
    const api = createApi({ serverUrl: 'https://app.visu.test', fetch: injectFetch(env.app) });
    const consents = { terms: true, sensitiveData: true, adult: true } as const;
    const reg = await account.register(api, { pseudonym: 'Rita', password: 'altes-passwort-123', consents });
    expect(reg.recoveryKey).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){7}[0-9A-HJKMNP-TV-Z]{4}$/);
    expect(reg.me.recovery?.enabled).toBe(true);

    // Eine Nachricht an Rita, bevor sie ihr Passwort vergisst
    const peer = await generateKeyPair();
    const peerPriv = await importPrivateKey(peer.privateJwk);
    const toRita = await deriveConversationKey(peerPriv, reg.me.keys.publicKey, 'peer', reg.me.user.id);
    const msg = await encryptMessage(toRita, 'Hallo Rita');

    // Falscher Schlüssel (gültiges Format) → unauthorized; Tippfehler im Format → ohne Anfrage abgelehnt
    await expect(account.recoverAccount(api, 'Rita', 'AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA', 'neues-passwort-456')).rejects.toMatchObject({ code: 'unauthorized' });
    await expect(account.recoverAccount(api, 'Rita', 'zu-kurz', 'neues-passwort-456')).rejects.toMatchObject({ code: 'invalid_input' });

    // Kleinschreibung und Leerzeichen sind egal
    const typed = reg.recoveryKey!.toLowerCase().replace(/-/g, ' ');
    const rec = await account.recoverAccount(api, 'Rita', typed, 'neues-passwort-456');
    expect(rec.me.user.pseudonym).toBe('Rita');
    expect(rec.recoveryKey).not.toBe(reg.recoveryKey);
    expect(rec.me.keys.publicKey).toEqual(reg.me.keys.publicKey);
    const fromPeer = await deriveConversationKey(rec.privateKey, peer.publicJwk, reg.me.user.id, 'peer');
    expect(await decryptMessage(fromPeer, msg)).toBe('Hallo Rita');

    // Altes Passwort und alter Wiederherstellungsschlüssel ungültig; neues Passwort entsperrt denselben Schlüssel
    await expect(account.login(api, 'Rita', 'altes-passwort-123')).rejects.toMatchObject({ code: 'unauthorized' });
    await expect(account.recoverAccount(api, 'Rita', reg.recoveryKey!, 'noch-ein-passwort')).rejects.toMatchObject({ code: 'unauthorized' });
    const again = await account.login(api, 'Rita', 'neues-passwort-456');
    expect(await decryptMessage(await deriveConversationKey(again.privateKey, peer.publicJwk, reg.me.user.id, 'peer'), msg)).toBe('Hallo Rita');

    // Neuen Wiederherstellungsschlüssel erstellen: falsches Passwort scheitert lokal, richtiges ersetzt den alten
    await expect(account.setupRecovery(api, again.me, 'falsches-passwort')).rejects.toMatchObject({ code: 'wrong_password' });
    const setup = await account.setupRecovery(api, again.me, 'neues-passwort-456');
    expect(setup.recoveryKey).not.toBe(rec.recoveryKey);
    await expect(account.recoverAccount(api, 'Rita', rec.recoveryKey, 'x-passwort-789')).rejects.toMatchObject({ code: 'unauthorized' });
    const last = await account.recoverAccount(api, 'Rita', setup.recoveryKey, 'x-passwort-789');
    expect(last.me.keys.publicKey).toEqual(reg.me.keys.publicKey);
  });
});
