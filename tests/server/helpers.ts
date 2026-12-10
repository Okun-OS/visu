/** Testhilfen für den Server: Anwendung mit `:memory:`-Datenbank, steuerbare Uhr, HTTP-Client über `inject()`. */
import { randomBytes } from 'node:crypto';
import type { FastifyInstance, InjectOptions } from 'fastify';
import { defaultContent } from '@/domain/measurement/defaults';
import { API_PREFIX, SESSION_COOKIE, type Me } from '@/domain/online/contract';
import { buildApp, type AppDeps } from '@/server/src/app';
import { defaultConfig, type ServerConfig } from '@/server/src/config';
import type { CardContent } from '@/server/src/services/cards';

export class Clock {
  t: number;
  constructor(start = Date.parse('2027-01-15T10:00:00.000Z')) {
    this.t = start;
  }
  now = (): Date => new Date(this.t);
  advance(ms: number): void {
    this.t += ms;
  }
}

export const DAY = 24 * 60 * 60 * 1000;

export function testConfig(clock: Clock, overrides: Partial<ServerConfig> = {}): ServerConfig {
  return defaultConfig({
    scrypt: { N: 1024, r: 8, p: 1 },
    rateLimits: { global: 100_000, prelogin: 100_000, login: 100_000, register: 100_000, reports: 100_000, messages: 100_000, posts: 100_000, chat: 100_000, verifications: 100_000, vault: 100_000, recover: 100_000 },
    appOrigins: ['https://app.visu.test'],
    serverSecret: 'test-secret-test-secret-test-secret-0123',
    now: clock.now,
    ...overrides,
  });
}

export interface TestEnv {
  app: FastifyInstance;
  clock: Clock;
}

export async function makeApp(overrides: Partial<ServerConfig> = {}, deps: AppDeps = {}, clock = new Clock()): Promise<TestEnv> {
  const app = await buildApp(testConfig(clock, overrides), deps);
  return { app, clock };
}

export function b64(bytes: number): string {
  return randomBytes(bytes).toString('base64url');
}

export function registerBody(pseudonym: string, authSecret = b64(32)) {
  return {
    pseudonym,
    authSecret,
    authSalt: b64(16),
    encSalt: b64(16),
    publicKey: { kty: 'EC', crv: 'P-256', x: randomBytes(32).toString('base64url'), y: randomBytes(32).toString('base64url') },
    encryptedPrivateKey: { iv: b64(12), ct: b64(180) },
    consents: { terms: true, sensitiveData: true, adult: true },
  };
}

/** Antwort-JSON in Tests bewusst untypisiert; die Form prüfen die Vertrags-Schemas. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = any;

export interface Res<T = Json> {
  status: number;
  body: T;
  headers: Record<string, unknown>;
}

/** Client mit eigenem Sitzungs-Cookie; verändernde Anfragen tragen automatisch `X-Visu-Client: 1`. */
export class Client {
  cookie: string | null = null;
  me: Me | null = null;
  authSecret = '';
  constructor(readonly app: FastifyInstance) {}

  get id(): string {
    return this.me!.user.id;
  }

  async raw(method: InjectOptions['method'], path: string, body?: unknown, headers: Record<string, string> = {}) {
    const res = await this.app.inject({
      method,
      url: `${API_PREFIX}${path}`,
      headers: {
        ...(method !== 'GET' ? { 'x-visu-client': '1' } : {}),
        ...(this.cookie ? { cookie: `${SESSION_COOKIE}=${this.cookie}` } : {}),
        ...headers,
      },
      ...(body !== undefined ? { payload: body as InjectOptions['payload'] } : {}),
    });
    const set = res.cookies.find((c) => c.name === SESSION_COOKIE);
    if (set) this.cookie = set.value && !(set.expires && set.expires.getTime() < Date.now() - 1000 * DAY) ? set.value : null;
    return res;
  }

  async req<T = Json>(method: InjectOptions['method'], path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Res<T>> {
    const res = await this.raw(method, path, body, headers);
    const text = res.body;
    return { status: res.statusCode, body: (text ? JSON.parse(text) : undefined) as T, headers: res.headers as Record<string, unknown> };
  }

  get<T = Json>(path: string) {
    return this.req<T>('GET', path);
  }
  post<T = Json>(path: string, body: unknown = {}) {
    return this.req<T>('POST', path, body);
  }
  patch<T = Json>(path: string, body: unknown = {}) {
    return this.req<T>('PATCH', path, body);
  }
  del<T = Json>(path: string, body?: unknown) {
    return this.req<T>('DELETE', path, body);
  }

  async register(pseudonym: string, extra: Partial<ReturnType<typeof registerBody>> = {}): Promise<this> {
    const body = { ...registerBody(pseudonym), ...extra };
    const r = await this.post<Me>('/auth/register', body);
    if (r.status !== 201) throw new Error(`Registrierung fehlgeschlagen: ${r.status} ${JSON.stringify(r.body)}`);
    this.me = r.body;
    this.authSecret = body.authSecret;
    return this;
  }

  async login(pseudonym = this.me!.user.pseudonym, authSecret = this.authSecret) {
    return this.post('/auth/login', { pseudonym, authSecret });
  }
}

export async function user(app: FastifyInstance, pseudonym: string): Promise<Client> {
  return new Client(app).register(pseudonym);
}

/** Rolle direkt setzen (Testaufbau: Admin/Moderation). */
export function setRole(app: FastifyInstance, c: Client, role: 'user' | 'moderator' | 'admin'): void {
  app.visu.db.run('UPDATE users SET role = ? WHERE id = ?', role, c.id);
  c.me!.user.role = role;
}

/** Echte Altersbestätigung direkt setzen (Testaufbau; der Anbieter-Ablauf hat eigene Tests). */
export function verifyAge(app: FastifyInstance, c: Client, method = 'test.example'): void {
  app.visu.db.run('UPDATE users SET age_verified_at = ?, age_method = ? WHERE id = ?', app.visu.now().toISOString(), method, c.id);
}

/** Cookie aus einer inject-Antwort (Name → Wert). */
export function responseCookie(res: { cookies: { name: string; value: string }[] }, name: string): string | undefined {
  return res.cookies.find((c) => c.name === name)?.value;
}

export function content(patch: (c: CardContent) => void = () => {}): CardContent {
  const c = defaultContent() as CardContent;
  c.provenance = 'selfReported';
  patch(c);
  return c;
}

export function cardInput(over: Partial<{ title: string; content: CardContent; visibility: 'public' | 'members' | 'private'; ranked: boolean }> = {}) {
  return { title: 'Karte', content: content(), visibility: 'public' as const, ranked: true, publishConsent: true as const, ...over };
}
