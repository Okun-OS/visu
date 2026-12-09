/** Vertragstreue (alle Endpunkte vorhanden), Architekturregeln und Protokoll-Datenschutz des Servers. */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import { API_PREFIX, ENDPOINTS } from '@/domain/online/contract';
import { buildApp } from '@/server/src/app';
import { EventBus } from '@/server/src/events/bus';
import { Clock, cardInput, makeApp, testConfig, user, type TestEnv } from './helpers';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
  });
}

let env: TestEnv | undefined;
afterEach(async () => {
  await env?.app.close();
  env = undefined;
});

describe('API-Vertrag', () => {
  it('implementiert jeden Endpunkt aus ENDPOINTS', async () => {
    env = await makeApp();
    const missing: string[] = [];
    for (const [name, spec] of Object.entries(ENDPOINTS)) {
      const [method, path] = spec.split(' ') as [string, string];
      if (!env.app.hasRoute({ method: method as 'GET', url: `${API_PREFIX}${path}` })) missing.push(`${name}: ${spec}`);
    }
    expect(missing).toEqual([]);
  });

  it('Ereignisbus: Zustellung nur an Abonnenten der Person, Abmelden beendet die Zustellung', () => {
    const bus = new EventBus();
    const got: string[] = [];
    const off = bus.subscribe('a', (e) => got.push(e.type));
    bus.subscribe('b', () => got.push('falsch'));
    expect(bus.publish('a', { type: 'ping' })).toBe(1);
    off();
    expect(bus.publish('a', { type: 'ping' })).toBe(0);
    expect(got).toEqual(['ping']);
  });
});

describe('Architektur', () => {
  it('domain/ importiert keinen Server-Code; server/ verwendet die Domäne', () => {
    for (const f of files('domain')) {
      expect(/from ['"](@\/server|\.\.\/\.\.\/server|fastify|node:sqlite)/.test(readFileSync(f, 'utf8')), f).toBe(false);
    }
    const serverSrc = files('server/src').map((f) => readFileSync(f, 'utf8')).join('\n');
    expect(serverSrc).toContain("from '@/domain/measurement/validation'");
    expect(serverSrc).toContain("from '@/domain/competition/formats'");
  });

  it('kein console.log im Server (keine Messwerte in Protokollen)', () => {
    for (const f of files('server/src')) expect(/console\.log\(/.test(readFileSync(f, 'utf8')), f).toBe(false);
  });
});

describe('Protokolle', () => {
  it('enthalten weder Query-Strings noch Bodies, Cookies oder Messwerte', async () => {
    const lines: string[] = [];
    const sink = new Writable({
      write(chunk, _enc, cb) {
        lines.push(String(chunk));
        cb();
      },
    });
    const app = await buildApp({ ...testConfig(new Clock()), logger: true }, { logStream: sink });
    const u = await user(app, 'Anna');
    await u.post('/cards', cardInput({ title: 'Geheimtitel' }));
    await u.get('/rankings?metric=length&state=erect&lengthReference=bonePressed');
    await u.post('/auth/login', { pseudonym: 'Anna', authSecret: 'ZmFsc2No' });
    await u.get('/users/Anna');
    const pre = await app.inject({ method: 'OPTIONS', url: `${API_PREFIX}/cards`, headers: { origin: 'https://app.visu.test' } });
    expect(pre.statusCode).toBe(204);
    await app.close();
    const text = lines.join('');
    expect(text).toContain('/api/v1/rankings');
    expect(text).not.toContain('metric=length');
    expect(text).not.toContain('Geheimtitel');
    expect(text).not.toContain('131.2');
    expect(text).not.toContain('visu_session');
    expect(text).not.toContain('authSecret');
    expect(text).not.toContain('ZmFsc2No');
    expect(text).toContain('/api/v1/users/:pseudonym');
    expect(text).not.toContain('/users/Anna');
    expect(text).not.toMatch(/already sent|"level":[56]0/);
  });
});
