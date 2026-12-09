/**
 * Betrieb (Railway & Co.): geschlossene Beta mit Einladungscode, Admin-Ersteinrichtung, statische Auslieferung der App.
 */
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { HealthSchema } from '@/domain/online/contract';
import { loadConfig } from '@/server/src/config';
import { APP_CSP, createStaticHandler } from '@/server/src/static';
import { Client, makeApp, registerBody, type TestEnv } from './helpers';

let env: TestEnv | null = null;
afterEach(async () => {
  await env?.app.close();
  env = null;
});

describe('Geschlossene Beta', () => {
  it('Registrierung nur mit gültigem Einladungscode; Health meldet den Modus', async () => {
    env = await makeApp({ registrationCodes: ['beta-code-0123456789'] });
    const c = new Client(env.app);
    expect(HealthSchema.parse((await c.get('/health')).body).registration).toBe('code');
    expect((await c.post('/auth/register', registerBody('Ohnecode'))).status).toBe(403);
    expect((await c.post('/auth/register', { ...registerBody('Falsch'), registrationCode: 'beta-code-xxxxxxxxxx' })).status).toBe(403);
    const ok = await c.post('/auth/register', { ...registerBody('Mitcode'), registrationCode: 'beta-code-0123456789' });
    expect(ok.status).toBe(201);
  });

  it('Offene Registrierung ohne Codes', async () => {
    env = await makeApp();
    const c = new Client(env.app);
    expect(HealthSchema.parse((await c.get('/health')).body).registration).toBe('open');
    expect((await c.post('/auth/register', registerBody('Offen'))).status).toBe(201);
  });

  it('Admin-Ersteinrichtung nur, solange es keinen Admin gibt', async () => {
    env = await makeApp({ bootstrapAdmins: ['Chefin'] });
    const first = await new Client(env.app).post('/auth/register', registerBody('chefin'));
    expect(first.status).toBe(201);
    expect(first.body.user.role).toBe('admin');
    // Andere Pseudonyme werden nicht Admin
    expect((await new Client(env.app).post('/auth/register', registerBody('Andere'))).body.user.role).toBe('user');
    // Wurde das erste Konto gelöscht, wird ein neues Konto mit dem Namen nicht automatisch Admin, solange ein Admin existiert
    env.app.visu.db.run("UPDATE users SET role = 'admin' WHERE pseudonym_key = 'andere'");
    env.app.visu.db.run("DELETE FROM users WHERE pseudonym_key = 'chefin'");
    expect((await new Client(env.app).post('/auth/register', registerBody('Chefin'))).body.user.role).toBe('user');
  });

  it('Konfiguration aus der Umgebung: Codes, Admins, Mindestlänge', () => {
    const c = loadConfig({ VISU_REGISTRATION_CODES: 'aaaaaaaaaaaa1, bbbbbbbbbbbb2', VISU_BOOTSTRAP_ADMINS: 'Chefin' });
    expect(c.registrationCodes).toEqual(['aaaaaaaaaaaa1', 'bbbbbbbbbbbb2']);
    expect(c.bootstrapAdmins).toEqual(['Chefin']);
    expect(() => loadConfig({ VISU_REGISTRATION_CODES: 'kurz' })).toThrow(/12 Zeichen/);
  });
});

describe('Statische Auslieferung der App', () => {
  let server: Server | null = null;
  afterEach(() => server?.close());

  async function serve(): Promise<string> {
    const dir = mkdtempSync(join(tmpdir(), 'visu-static-'));
    mkdirSync(join(dir, 'compare'));
    mkdirSync(join(dir, '_next', 'static'), { recursive: true });
    writeFileSync(join(dir, 'index.html'), '<!doctype html><title>Start</title>' + 'x'.repeat(2000));
    writeFileSync(join(dir, 'compare', 'index.html'), '<!doctype html><title>Vergleich</title>');
    writeFileSync(join(dir, '404.html'), '<!doctype html><title>Nicht gefunden</title>');
    writeFileSync(join(dir, '_next', 'static', 'a.js'), 'console.warn(1)');
    writeFileSync(join(dir, 'sw.js'), '// sw');
    writeFileSync(join(tmpdir(), 'geheim.txt'), 'geheim');
    const handle = createStaticHandler(dir, { production: true });
    server = createServer((req, res) => void handle(req, res));
    await new Promise<void>((ok) => server!.listen(0, '127.0.0.1', ok));
    return `http://127.0.0.1:${(server!.address() as AddressInfo).port}`;
  }

  it('Seiten, Verzeichnis-Index, 404, Pfad-Ausbruch, Cache-Regeln, CSP, Kompression, ETag', async () => {
    const base = await serve();
    const home = await fetch(`${base}/`, { headers: { 'accept-encoding': 'gzip' } });
    expect(home.status).toBe(200);
    expect(home.headers.get('content-security-policy')).toBe(APP_CSP);
    expect(home.headers.get('strict-transport-security')).toContain('max-age');
    expect(home.headers.get('cache-control')).toBe('no-cache');
    expect(await home.text()).toContain('<title>Start</title>');
    expect((await fetch(`${base}/compare/`)).status).toBe(200);
    expect(await (await fetch(`${base}/compare`)).text()).toContain('Vergleich');
    const missing = await fetch(`${base}/gibt-es-nicht`);
    expect(missing.status).toBe(404);
    expect(await missing.text()).toContain('Nicht gefunden');
    expect((await fetch(`${base}/..%2f..%2fgeheim.txt`)).status).toBe(404);
    expect((await fetch(`${base}/%2e%2e/geheim.txt`)).status).toBe(404);
    const js = await fetch(`${base}/_next/static/a.js`);
    expect(js.headers.get('cache-control')).toContain('immutable');
    expect(js.headers.get('content-type')).toContain('javascript');
    expect((await fetch(`${base}/sw.js`)).headers.get('cache-control')).toBe('no-cache');
    const etag = home.headers.get('etag')!;
    expect((await fetch(`${base}/`, { headers: { 'if-none-match': etag } })).status).toBe(304);
    expect((await fetch(`${base}/`, { method: 'POST' })).status).toBe(405);
  });
});

describe('Railway', () => {
  it('Öffentliche Railway-Adresse wird App-Origin, wenn keine angegeben ist; explizite Angabe hat Vorrang', () => {
    expect(loadConfig({ RAILWAY_PUBLIC_DOMAIN: 'visu-production.up.railway.app' }).appOrigins).toEqual(['https://visu-production.up.railway.app']);
    expect(loadConfig({ RAILWAY_PUBLIC_DOMAIN: 'x.up.railway.app', VISU_APP_ORIGIN: 'https://visu.example' }).appOrigins).toEqual(['https://visu.example']);
  });
});
