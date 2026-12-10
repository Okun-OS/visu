/**
 * Altersbestätigung über einen Anbieter-Ablauf (ADR-0019): Konfiguration, Testanbieter (mock), generisches OIDC
 * (Discovery, PKCE, ID-Token-Prüfung, Claims), Bindung an den Browser, Einmalverwendung, Sperre der Community.
 */
import { createHash, generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { API_PREFIX, HealthSchema, MeSchema, SESSION_COOKIE } from '@/domain/online/contract';
import { buildApp } from '@/server/src/app';
import { evaluateAgeClaim, readClaim } from '@/server/src/age/oidc';
import { loadConfig, startupPolicy, type OidcSettings } from '@/server/src/config';
import { AGE_FLOW_COOKIE } from '@/server/src/routes/age';
import { Client, Clock, cardInput, makeApp, responseCookie, testConfig, user, type TestEnv } from './helpers';

let env: TestEnv | undefined;
afterEach(async () => {
  await env?.app.close();
  env = undefined;
});

/** Startet den Ablauf und liefert Anbieter-Adresse und Bindungs-Cookie. */
async function start(c: Client): Promise<{ url: URL; binding: string }> {
  const res = await c.raw('POST', '/age/start', {}, { origin: 'https://app.visu.test' });
  expect(res.statusCode).toBe(200);
  const binding = responseCookie(res, AGE_FLOW_COOKIE);
  expect(binding).toBeTruthy();
  const set = String(res.headers['set-cookie']);
  expect(set).toMatch(/visu_age_flow=[^;]+;.*HttpOnly/i);
  expect(set).toMatch(/SameSite=Lax/i);
  expect(set).toContain(`Path=${API_PREFIX}/age`);
  return { url: new URL(res.json().url), binding: binding! };
}

/** Rücksprung wie der Browser: ohne Sitzungs-Cookie (SameSite=Strict), mit Bindungs-Cookie (SameSite=Lax). */
async function callback(app: TestEnv['app'], query: string, binding: string | null) {
  const res = await app.inject({ method: 'GET', url: `${API_PREFIX}/age/callback?${query}`, headers: binding ? { cookie: `${AGE_FLOW_COOKIE}=${binding}` } : {} });
  return { status: res.statusCode, location: String(res.headers.location ?? '') };
}

/** Testanbieter-Seite öffnen und den gewünschten Link (Rücksprung-Adresse) herauslesen. */
async function mockChoice(app: TestEnv['app'], url: URL, choice: 'adult' | 'minor' | 'cancel'): Promise<string> {
  const page = await app.inject({ method: 'GET', url: url.pathname + url.search });
  expect(page.statusCode).toBe(200);
  expect(String(page.headers['content-type'])).toContain('text/html');
  const m = new RegExp(`href="([^"]+)" data-testid="mock-age-${choice}"`).exec(page.body);
  expect(m).not.toBeNull();
  return new URL(m![1]!.replace(/&amp;/g, '&')).search.slice(1);
}

describe('Konfiguration', () => {
  it('liest OIDC-Einstellungen, verlangt Aussteller/Client und verweigert den Testanbieter im Produktionsbetrieb', () => {
    const c = loadConfig({
      AGE_VERIFICATION: 'oidc',
      VISU_APP_ORIGIN: 'https://app.example',
      VISU_AGE_OIDC_ISSUER: 'https://idp.example',
      VISU_AGE_OIDC_CLIENT_ID: 'visu',
      VISU_AGE_OIDC_CLIENT_SECRET: 'geheim',
      VISU_AGE_OIDC_SCOPES: 'age_over_18',
      VISU_VERIFICATION: '1',
    });
    expect(c.ageOidc).toMatchObject({ issuer: 'https://idp.example', clientId: 'visu', tokenAuth: 'client_secret_basic', claim: 'age_over_18', scopes: ['openid', 'age_over_18'], minAge: 18 });
    expect(c.ageRedirectUri).toBe('https://app.example/api/v1/age/callback');
    expect(c.ageGate).toBe('all');
    expect(c.verificationEnabled).toBe(true);
    expect(() => loadConfig({ AGE_VERIFICATION: 'oidc', VISU_APP_ORIGIN: 'https://app.example' })).toThrow(/ISSUER/);
    expect(() => loadConfig({ AGE_VERIFICATION: 'oidc', VISU_AGE_OIDC_ISSUER: 'https://idp.example', VISU_AGE_OIDC_CLIENT_ID: 'x' })).toThrow(/REDIRECT_URI/);
    expect(() => loadConfig({ AGE_VERIFICATION: 'oidc', VISU_APP_ORIGIN: 'https://a.example', VISU_AGE_OIDC_ISSUER: 'http://idp.example', VISU_AGE_OIDC_CLIENT_ID: 'x' })).toThrow(/https/);
    expect(() => loadConfig({ AGE_VERIFICATION: 'mock', NODE_ENV: 'production' })).toThrow(/Produktionsbetrieb/);
    expect(() => loadConfig({ VISU_AGE_GATE: 'halb' })).toThrow(/VISU_AGE_GATE/);
    expect(loadConfig({}).verificationEnabled).toBe(false);
  });

  it('Startrichtlinie: OIDC im Produktionsbetrieb zulässig; Community per Selbstauskunft (VISU_AGE_GATE=verification) nur mit Freigabe', () => {
    const base = { VISU_APP_ORIGIN: 'https://app.example', AGE_VERIFICATION: 'oidc', VISU_AGE_OIDC_ISSUER: 'https://idp.example', VISU_AGE_OIDC_CLIENT_ID: 'visu', NODE_ENV: 'production' };
    expect(startupPolicy(loadConfig(base)).error).toBeNull();
    expect(startupPolicy(loadConfig({ ...base, VISU_AGE_GATE: 'verification' })).error).toMatch(/VISU_AGE_GATE/);
    expect(startupPolicy(loadConfig({ ...base, VISU_AGE_GATE: 'verification', VISU_ALLOW_SELF_AGE: '1' })).error).toBeNull();
    expect(startupPolicy(loadConfig({ VISU_VERIFICATION: '1' })).warnings.join(' ')).toMatch(/VISU_VERIFICATION/);
  });
});

describe('Testanbieter (mock)', () => {
  it('bestätigt das Alter nach PKCE und Bindung; speichert nur Zeitpunkt und Verfahren', async () => {
    env = await makeApp({ ageVerification: 'mock' });
    const anna = await user(env.app, 'Anna');
    const health = HealthSchema.parse((await anna.get('/health')).body);
    expect(health).toMatchObject({ ageVerification: 'mock', ageGate: 'all' });
    expect(MeSchema.parse(anna.me).age).toEqual({ verified: false, method: null, verifiedAt: null });

    const { url, binding } = await start(anna);
    expect(url.pathname).toBe(`${API_PREFIX}/age/mock/authorize`);
    expect(url.searchParams.get('code_challenge')).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const back = await callback(env.app, await mockChoice(env.app, url, 'adult'), binding);
    expect(back.status).toBe(303);
    expect(back.location).toBe('https://app.visu.test/community/?view=account&age=ok');
    const me = (await anna.get('/me')).body;
    expect(me.age).toMatchObject({ verified: true, method: 'mock' });
    const row = env.app.visu.db.get<Record<string, unknown>>('SELECT * FROM users WHERE id = ?', anna.id)!;
    expect(row.age_method).toBe('mock');
    expect(env.app.visu.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM age_flows')!.n).toBe(0);
    // Erneuter Start nicht nötig
    expect((await anna.post('/age/start', {})).status).toBe(409);
  });

  it('ohne Bindungs-Cookie, mit fremdem Cookie, erneut verwendet oder abgelaufen → kein Erfolg', async () => {
    env = await makeApp({ ageVerification: 'mock' });
    const anna = await user(env.app, 'Anna');
    const ben = await user(env.app, 'Ben');
    // Ohne Cookie: z. B. ein fremder Browser, dem der Link untergeschoben wurde
    let s = await start(anna);
    let q = await mockChoice(env.app, s.url, 'adult');
    expect((await callback(env.app, q, null)).location).toContain('age=error');
    expect((await anna.get('/me')).body.age.verified).toBe(false);
    // Fremdes Bindungs-Cookie (Ben hat selbst gestartet)
    s = await start(anna);
    const other = await start(ben);
    q = await mockChoice(env.app, s.url, 'adult');
    expect((await callback(env.app, q, other.binding)).location).toContain('age=error');
    // state ist verbraucht: auch mit richtigem Cookie kein zweiter Versuch
    expect((await callback(env.app, q, s.binding)).location).toContain('age=error');
    expect((await anna.get('/me')).body.age.verified).toBe(false);
    // Abgelaufen (10 Minuten)
    s = await start(anna);
    q = await mockChoice(env.app, s.url, 'adult');
    env.clock.advance(11 * 60_000);
    expect((await callback(env.app, q, s.binding)).location).toContain('age=error');
    // Unbekannter state
    expect((await callback(env.app, 'state=gibtsnicht&code=x', s.binding)).location).toBe('https://app.visu.test/community/?view=account&age=error');
  });

  it('nicht volljährig → denied, Abbruch → cancelled; Rücksprung nur auf erlaubte App-Origin', async () => {
    env = await makeApp({ ageVerification: 'mock' });
    const anna = await user(env.app, 'Anna');
    let s = await start(anna);
    expect((await callback(env.app, await mockChoice(env.app, s.url, 'minor'), s.binding)).location).toContain('age=denied');
    s = await start(anna);
    expect((await callback(env.app, await mockChoice(env.app, s.url, 'cancel'), s.binding)).location).toContain('age=cancelled');
    expect((await anna.get('/me')).body.age.verified).toBe(false);
    // Fremde Origin beim Start: wird abgewiesen (CSRF-Schutz), Rücksprung nie dorthin
    const evil = await anna.raw('POST', '/age/start', {}, { origin: 'https://evil.example' });
    expect(evil.statusCode).toBe(403);
    // Manipulierte redirect_uri auf der Testseite
    s = await start(anna);
    const bad = new URL(s.url);
    bad.searchParams.set('redirect_uri', 'https://evil.example/cb');
    expect((await env.app.inject({ method: 'GET', url: bad.pathname + bad.search })).statusCode).toBe(400);
  });

  it('ohne Anbieter-Ablauf (self) gibt es keinen Start und keine Testseite', async () => {
    env = await makeApp();
    const anna = await user(env.app, 'Anna');
    expect((await anna.post('/age/start', {})).status).toBe(404);
    expect((await env.app.inject({ method: 'GET', url: `${API_PREFIX}/age/mock/authorize?state=a&code_challenge=${'a'.repeat(43)}&redirect_uri=x` })).statusCode).toBe(404);
    expect((await new Client(env.app).get('/health')).body.ageGate).toBeUndefined();
  });
});

describe('Community nur nach Altersbestätigung (VISU_AGE_GATE=all)', () => {
  it('ohne Bestätigung: Konto verwalten ja, schreiben nein, lesen wie abgemeldet', async () => {
    env = await makeApp({ ageVerification: 'mock' });
    const verified = await user(env.app, 'Vera');
    env.app.visu.db.run("UPDATE users SET age_verified_at = ?, age_method = 'mock' WHERE id = ?", env.clock.now().toISOString(), verified.id);
    await verified.post('/cards', cardInput({ visibility: 'members' }));
    await verified.post('/cards', cardInput({ visibility: 'public' }));
    const anna = await user(env.app, 'Anna');
    expect((await anna.get('/me')).status).toBe(200);
    expect((await anna.get('/me/export')).status).toBe(200);
    expect((await anna.get('/notifications')).status).toBe(200);
    expect((await anna.get('/verification/mine')).status).toBe(200);
    const write = await anna.post('/cards', cardInput());
    expect(write.status).toBe(403);
    expect(write.body.error).toBe('age_verification_required');
    expect((await anna.get('/conversations')).body.error).toBe('age_verification_required');
    // Öffentliche Inhalte wie abgemeldet: Mitglieder-Karte unsichtbar
    expect((await anna.get('/cards')).body.total).toBe(1);
    expect((await verified.get('/cards')).body.total).toBe(2);
    // Nach der Bestätigung: alles nutzbar
    const s = await start(anna);
    await callback(env.app, await mockChoice(env.app, s.url, 'adult'), s.binding);
    expect((await anna.post('/cards', cardInput())).status).toBe(201);
    expect((await anna.get('/cards')).body.total).toBe(3);
  });

  it('VISU_AGE_GATE=verification: Community per Selbstauskunft, Bestätigung nur für die Verifizierung', async () => {
    env = await makeApp({ ageVerification: 'mock', ageGate: 'verification', verificationEnabled: true });
    const anna = await user(env.app, 'Anna');
    expect((await anna.post('/cards', cardInput())).status).toBe(201);
    expect((await anna.get('/verification/moderator-keys')).body.error).toBe('age_verification_required');
  });
});

// ------------------------------------------------------------------------------------------------------ OIDC --

const ISSUER = 'https://idp.visu.test';
const REDIRECT = 'https://app.visu.test/api/v1/age/callback';

interface Provider {
  fetch: typeof fetch;
  /** Nächste Antwort des Token-Endpunkts: Claims des ID-Tokens (nonce wird aus der Autorisierung übernommen). */
  claims: Record<string, unknown>;
  userinfo: Record<string, unknown> | null;
  /** Manipulationen für Negativtests. */
  tamper: { nonce?: string; aud?: string; badSignature?: boolean; alg?: string };
  tokenRequests: URLSearchParams[];
  tokenHeaders: Record<string, string>[];
  nonce: string;
  challenge: string;
}

function makeProvider(): Provider {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', use: 'sig', alg: 'RS256' };
  const p: Provider = {
    claims: {},
    userinfo: null,
    tamper: {},
    tokenRequests: [],
    tokenHeaders: [],
    nonce: '',
    challenge: '',
    fetch: async (input, init) => {
      const url = String(input);
      const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
      if (url === `${ISSUER}/.well-known/openid-configuration`) {
        return json({
          issuer: ISSUER,
          authorization_endpoint: `${ISSUER}/authorize`,
          token_endpoint: `${ISSUER}/token`,
          jwks_uri: `${ISSUER}/jwks`,
          userinfo_endpoint: `${ISSUER}/userinfo`,
          code_challenge_methods_supported: ['S256'],
        });
      }
      if (url === `${ISSUER}/jwks`) return json({ keys: [jwk] });
      if (url === `${ISSUER}/token`) {
        const body = new URLSearchParams(String(init?.body));
        p.tokenRequests.push(body);
        p.tokenHeaders.push({ ...(init?.headers as Record<string, string>) });
        if (body.get('code') !== 'good-code') return json({ error: 'invalid_grant' }, 400);
        const now = Math.floor(Date.parse('2027-01-15T10:00:00.000Z') / 1000);
        const payload = { iss: ISSUER, aud: p.tamper.aud ?? 'visu', sub: 'person-1', iat: now, exp: now + 300, nonce: p.tamper.nonce ?? p.nonce, ...p.claims };
        return json({ id_token: jwt(payload, p.tamper.badSignature ? other : privateKey, p.tamper.alg), access_token: 'at-1', token_type: 'Bearer' });
      }
      if (url === `${ISSUER}/userinfo`) return p.userinfo ? json(p.userinfo) : json({ sub: 'person-1' });
      return json({ error: 'unbekannt' }, 404);
    },
  };
  return p;
}

function jwt(payload: Record<string, unknown>, key: KeyObject, alg = 'RS256'): string {
  const h = Buffer.from(JSON.stringify({ alg, kid: 'k1', typ: 'JWT' })).toString('base64url');
  const b = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${h}.${b}.${sign('sha256', Buffer.from(`${h}.${b}`), key).toString('base64url')}`;
}

const OIDC: OidcSettings = { issuer: ISSUER, clientId: 'visu', clientSecret: 'client-geheim', tokenAuth: 'client_secret_basic', claim: 'age_over_18', scopes: ['openid', 'age'], minAge: 18 };

async function oidcEnv(provider: Provider, settings: Partial<OidcSettings> = {}) {
  const clock = new Clock();
  const app = await buildApp(testConfig(clock, { ageVerification: 'oidc', ageOidc: { ...OIDC, ...settings }, ageRedirectUri: REDIRECT }), { fetch: provider.fetch });
  return { app, clock };
}

/** Ablauf bis zum Rücksprung: Autorisierungs-URL wie ein Anbieter auswerten, dann mit Code zurück. */
async function oidcRun(e: TestEnv, provider: Provider, c: Client, code = 'good-code'): Promise<string> {
  const { url, binding } = await start(c);
  expect(url.origin + url.pathname).toBe(`${ISSUER}/authorize`);
  expect(url.searchParams.get('client_id')).toBe('visu');
  expect(url.searchParams.get('redirect_uri')).toBe(REDIRECT);
  expect(url.searchParams.get('response_type')).toBe('code');
  expect(url.searchParams.get('code_challenge_method')).toBe('S256');
  expect(url.searchParams.get('scope')).toBe('openid age');
  provider.nonce = url.searchParams.get('nonce')!;
  provider.challenge = url.searchParams.get('code_challenge')!;
  const back = await callback(e.app, `code=${code}&state=${encodeURIComponent(url.searchParams.get('state')!)}&iss=${encodeURIComponent(ISSUER)}`, binding);
  expect(back.status).toBe(303);
  return new URL(back.location).searchParams.get('age')!;
}

describe('OpenID Connect', () => {
  it('Discovery, PKCE, Client-Authentifizierung, signiertes ID-Token mit age_over_18 → bestätigt (nur Host gespeichert)', async () => {
    const provider = makeProvider();
    env = await oidcEnv(provider);
    const anna = await user(env.app, 'Anna');
    provider.claims = { age_over_18: true, birthdate: '1990-01-01', name: 'Klarname' };
    expect(await oidcRun(env, provider, anna)).toBe('ok');
    const req = provider.tokenRequests[0]!;
    expect(req.get('grant_type')).toBe('authorization_code');
    expect(req.get('redirect_uri')).toBe(REDIRECT);
    expect(createHash('sha256').update(req.get('code_verifier')!).digest('base64url')).toBe(provider.challenge);
    expect(provider.tokenHeaders[0]!.authorization).toBe(`Basic ${Buffer.from('visu:client-geheim').toString('base64')}`);
    const me = (await anna.get('/me')).body;
    expect(me.age).toMatchObject({ verified: true, method: 'idp.visu.test' });
    // Datensparsamkeit: weder Geburtsdatum noch Name noch sub irgendwo gespeichert
    const dump = JSON.stringify(env.app.visu.db.all('SELECT * FROM users')) + JSON.stringify(env.app.visu.db.all('SELECT * FROM age_flows'));
    expect(dump).not.toContain('1990-01-01');
    expect(dump).not.toContain('Klarname');
    expect(dump).not.toContain('person-1');
  });

  it('age_over_18 = false → denied; fehlender Claim → denied (nicht eindeutig); Claim über UserInfo', async () => {
    const provider = makeProvider();
    env = await oidcEnv(provider);
    const anna = await user(env.app, 'Anna');
    provider.claims = { age_over_18: false };
    expect(await oidcRun(env, provider, anna)).toBe('denied');
    provider.claims = {};
    expect(await oidcRun(env, provider, anna)).toBe('denied');
    provider.userinfo = { sub: 'jemand-anders', age_over_18: true };
    expect(await oidcRun(env, provider, anna)).toBe('denied');
    provider.userinfo = { sub: 'person-1', age_over_18: true };
    expect(await oidcRun(env, provider, anna)).toBe('ok');
  });

  it('Geburtsdatum als Claim (birthdate): Grenze 18 Jahre am Stichtag', async () => {
    const provider = makeProvider();
    env = await oidcEnv(provider, { claim: 'birthdate', tokenAuth: 'client_secret_post' });
    const anna = await user(env.app, 'Anna');
    provider.claims = { birthdate: '2009-01-16' }; // wird erst morgen 18
    expect(await oidcRun(env, provider, anna)).toBe('denied');
    expect(provider.tokenRequests[0]!.get('client_secret')).toBe('client-geheim');
    provider.claims = { birthdate: '2009-01-15' };
    expect(await oidcRun(env, provider, anna)).toBe('ok');
  });

  it('weist manipulierte Antworten ab: falsche Signatur, nonce, aud, alg, Code, Aussteller', async () => {
    const provider = makeProvider();
    env = await oidcEnv(provider);
    const anna = await user(env.app, 'Anna');
    provider.claims = { age_over_18: true };
    for (const tamper of [{ badSignature: true }, { nonce: 'fremd' }, { aud: 'andere-app' }, { alg: 'HS256' }]) {
      provider.tamper = tamper;
      expect(await oidcRun(env, provider, anna), JSON.stringify(tamper)).toBe('error');
    }
    provider.tamper = {};
    expect(await oidcRun(env, provider, anna, 'falscher-code')).toBe('error');
    // Mix-up: Rücksprung mit fremdem Aussteller
    const { url, binding } = await start(anna);
    provider.nonce = url.searchParams.get('nonce')!;
    const back = await callback(env.app, `code=good-code&state=${encodeURIComponent(url.searchParams.get('state')!)}&iss=${encodeURIComponent('https://evil.example')}`, binding);
    expect(back.location).toContain('age=error');
    // Abbruch beim Anbieter
    const s2 = await start(anna);
    expect((await callback(env.app, `error=access_denied&state=${encodeURIComponent(s2.url.searchParams.get('state')!)}`, s2.binding)).location).toContain('age=cancelled');
    expect((await anna.get('/me')).body.age.verified).toBe(false);
  });

  it('Anbieter nicht erreichbar → 502 ohne Details', async () => {
    const provider = makeProvider();
    const broken = { ...provider, fetch: (async () => new Response('kaputt', { status: 500 })) as typeof fetch };
    env = await oidcEnv(broken);
    const anna = await user(env.app, 'Anna');
    const r = await anna.post('/age/start', {});
    expect(r.status).toBe(502);
    expect(r.body).toEqual({ error: 'internal', message: 'Der Altersprüfdienst ist derzeit nicht erreichbar' });
  });
});

describe('Auswertung des Alters-Claims', () => {
  const now = new Date('2027-01-15T10:00:00.000Z');
  it('Wahrheitswert, Zahl, Geburtsdatum, nur Jahr; sonst nicht auswertbar', () => {
    expect(evaluateAgeClaim(true, 18, now)).toBe(true);
    expect(evaluateAgeClaim('false', 18, now)).toBe(false);
    expect(evaluateAgeClaim(17, 18, now)).toBe(false);
    expect(evaluateAgeClaim(18, 18, now)).toBe(true);
    expect(evaluateAgeClaim('2009-01-15', 18, now)).toBe(true);
    expect(evaluateAgeClaim('2009-01-16', 18, now)).toBe(false);
    expect(evaluateAgeClaim('2008', 18, now)).toBe(true);
    expect(evaluateAgeClaim('2009', 18, now)).toBe(false);
    expect(evaluateAgeClaim('0000-05-01', 18, now)).toBeNull();
    expect(evaluateAgeClaim('morgen', 18, now)).toBeNull();
    expect(evaluateAgeClaim(undefined, 18, now)).toBeNull();
    expect(readClaim({ verified_claims: { claims: { age_over_18: true } } }, 'verified_claims.claims.age_over_18')).toBe(true);
    expect(readClaim({ 'https://x.example/age_over_18': true }, 'https://x.example/age_over_18')).toBe(true);
  });
});

describe('Sitzung beim Rücksprung', () => {
  it('der Rücksprung braucht kein Sitzungs-Cookie und setzt keines', async () => {
    env = await makeApp({ ageVerification: 'mock' });
    const anna = await user(env.app, 'Anna');
    const s = await start(anna);
    const q = await mockChoice(env.app, s.url, 'adult');
    const res = await env.app.inject({ method: 'GET', url: `${API_PREFIX}/age/callback?${q}`, headers: { cookie: `${AGE_FLOW_COOKIE}=${s.binding}` } });
    expect(res.cookies.find((c) => c.name === SESSION_COOKIE)).toBeUndefined();
    expect(res.cookies.find((c) => c.name === AGE_FLOW_COOKIE)?.value).toBe('');
  });
});
