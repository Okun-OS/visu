/**
 * Server-Konfiguration aus Umgebungsvariablen (siehe server/README.md). Reine Funktionen, damit Tests eigene
 * Konfigurationen bauen können (`testConfig` in den Tests, `defaultConfig` hier).
 */
import { readFileSync } from 'node:fs';

export type AgeMode = 'self' | 'external';

export interface RateLimits {
  /** Anfragen je Minute und Konto bzw. IP über alle Routen. */
  global: number;
  prelogin: number;
  login: number;
  /** Registrierungen je Stunde und IP. */
  register: number;
  /** Meldungen je 10 Minuten. */
  reports: number;
  /** Direktnachrichten je Minute. */
  messages: number;
  /** Forenbeiträge/Themen je Minute. */
  posts: number;
  /** Chatnachrichten je Minute. */
  chat: number;
}

export interface LoginThrottleConfig {
  /** Fehlversuche je Pseudonym im Fenster, ab denen eine wachsende Wartezeit gilt. */
  maxFailuresPerName: number;
  /** Fehlversuche je IP im Fenster, ab denen die IP bis zum Fensterende gesperrt ist. */
  maxFailuresPerIp: number;
  windowMs: number;
  baseDelayMs: number;
  maxDelayMs: number;
}

export interface ServerConfig {
  port: number;
  host: string;
  /** SQLite-Datei oder `:memory:`. */
  dbPath: string;
  /** Erlaubte App-Origins (CORS mit Anmeldedaten, Origin-Prüfung bei verändernden Anfragen). */
  appOrigins: string[];
  production: boolean;
  ageVerification: AgeMode;
  /** Nur mit ausdrücklicher Freigabe: Selbstauskunft im Produktionsbetrieb. */
  allowSelfAgeInProduction: boolean;
  cookieSecure: boolean;
  /** Geheimnis für Schein-Salze; ohne Angabe wird eines erzeugt und in der Datenbank abgelegt. */
  serverSecret: string | null;
  /** Hinter einem Reverse-Proxy: `true`, Anzahl Hops oder Adressliste (Fastify `trustProxy`). */
  trustProxy: boolean | number | string;
  logger: boolean;
  /** Kosten der scrypt-Ableitung beim Speichern neuer Hashes (Tests verwenden kleinere Werte). */
  scrypt: { N: number; r: number; p: number };
  sessionTtlMs: number;
  /** Mindestabstand zwischen zwei Verlängerungen einer Sitzung (gleitender Ablauf). */
  sessionRefreshMs: number;
  pingIntervalMs: number;
  maxStreamsPerUser: number;
  bodyLimit: number;
  rateLimits: RateLimits;
  loginThrottle: LoginThrottleConfig;
  /** Alle Lesezugriffe nur angemeldet (z. B. falls die rechtliche Prüfung das verlangt). */
  requireLoginForReads: boolean;
  /** Geschlossene Beta: Registrierung nur mit einem dieser Codes (leer = offen). */
  registrationCodes: string[];
  /** Pseudonyme, die bei der Registrierung Admin werden – nur solange es noch keinen Admin gibt (Ersteinrichtung). */
  bootstrapAdmins: string[];
  version: string;
  now: () => Date;
}

const DAY = 24 * 60 * 60 * 1000;

export function defaultConfig(overrides: Partial<ServerConfig> = {}): ServerConfig {
  const production = overrides.production ?? false;
  return {
    port: 8787,
    host: '127.0.0.1',
    dbPath: ':memory:',
    appOrigins: [],
    production,
    ageVerification: 'self',
    allowSelfAgeInProduction: false,
    cookieSecure: production,
    serverSecret: null,
    trustProxy: false,
    logger: false,
    scrypt: { N: 32768, r: 8, p: 1 },
    sessionTtlMs: 30 * DAY,
    sessionRefreshMs: 60 * 60 * 1000,
    pingIntervalMs: 25_000,
    maxStreamsPerUser: 5,
    bodyLimit: 64 * 1024,
    rateLimits: { global: 300, prelogin: 30, login: 10, register: 5, reports: 10, messages: 60, posts: 20, chat: 60 },
    loginThrottle: { maxFailuresPerName: 5, maxFailuresPerIp: 30, windowMs: 15 * 60 * 1000, baseDelayMs: 30_000, maxDelayMs: 15 * 60 * 1000 },
    requireLoginForReads: false,
    registrationCodes: [],
    bootstrapAdmins: [],
    version: '0.0.0',
    now: () => new Date(),
    ...overrides,
  };
}

function list(v: string | undefined): string[] {
  return (v ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
}

function flag(v: string | undefined): boolean | undefined {
  if (v === undefined || v === '') return undefined;
  return ['1', 'true', 'yes', 'on'].includes(v.toLowerCase());
}

function int(name: string, v: string | undefined, fallback: number, min: number, max: number): number {
  if (v === undefined || v === '') return fallback;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${name} muss eine ganze Zahl zwischen ${min} und ${max} sein`);
  return n;
}

function trustProxyFrom(v: string | undefined): boolean | number | string {
  if (v === undefined || v === '' || v === '0' || v.toLowerCase() === 'false') return false;
  if (v === '1' || v.toLowerCase() === 'true') return true;
  if (/^\d+$/.test(v)) return Number(v);
  return v;
}

/** Konfiguration aus Umgebungsvariablen. Wirft bei ungültigen Angaben (Start wird verweigert). */
export function loadConfig(env: Record<string, string | undefined>, version = '0.0.0'): ServerConfig {
  const production = env.NODE_ENV === 'production';
  const age = (env.AGE_VERIFICATION ?? 'self').toLowerCase();
  if (age !== 'self' && age !== 'external') throw new Error('AGE_VERIFICATION muss „self“ oder „external“ sein');
  const origins = (env.VISU_APP_ORIGIN ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  // Railway: öffentliche Adresse des Dienstes als App-Origin, wenn keine angegeben ist (App und API auf derselben Adresse)
  const railwayDomain = env.RAILWAY_PUBLIC_DOMAIN?.trim();
  if (origins.length === 0 && railwayDomain) origins.push(`https://${railwayDomain}`);
  for (const o of origins) {
    let u: URL;
    try {
      u = new URL(o);
    } catch {
      throw new Error(`VISU_APP_ORIGIN enthält keine gültige Origin: ${o}`);
    }
    if (u.origin !== o) throw new Error(`VISU_APP_ORIGIN muss Origins ohne Pfad angeben (z. B. https://app.example.org): ${o}`);
  }
  for (const c of list(env.VISU_REGISTRATION_CODES)) {
    if (c.length < 12) throw new Error('VISU_REGISTRATION_CODES: jeder Code braucht mindestens 12 Zeichen');
  }
  const secret = env.VISU_SERVER_SECRET?.trim() || null;
  if (secret !== null && secret.length < 32) throw new Error('VISU_SERVER_SECRET muss mindestens 32 Zeichen lang sein');
  // Nur für automatisierte Tests (viele Konten von einer Adresse): Ratenlimits vervielfachen; im Produktionsbetrieb verboten
  const scale = int('VISU_RATE_LIMIT_SCALE', env.VISU_RATE_LIMIT_SCALE, 1, 1, 1000);
  if (production && scale !== 1) throw new Error('VISU_RATE_LIMIT_SCALE ist im Produktionsbetrieb nicht zulässig');
  const base = defaultConfig().rateLimits;
  const rateLimits: RateLimits = { ...base };
  for (const k of Object.keys(base) as (keyof RateLimits)[]) rateLimits[k] = base[k] * scale;
  return defaultConfig({
    rateLimits,
    port: int('PORT', env.PORT, 8787, 1, 65535),
    host: env.HOST?.trim() || '127.0.0.1',
    dbPath: env.VISU_DB?.trim() || (production ? './visu.sqlite' : ':memory:'),
    appOrigins: origins,
    production,
    ageVerification: age,
    allowSelfAgeInProduction: flag(env.VISU_ALLOW_SELF_AGE) ?? false,
    cookieSecure: flag(env.COOKIE_SECURE) ?? production,
    serverSecret: secret,
    trustProxy: trustProxyFrom(env.TRUST_PROXY),
    logger: flag(env.VISU_LOG) ?? true,
    requireLoginForReads: flag(env.VISU_REQUIRE_LOGIN) ?? false,
    registrationCodes: list(env.VISU_REGISTRATION_CODES),
    bootstrapAdmins: list(env.VISU_BOOTSTRAP_ADMINS),
    version,
  });
}

/**
 * Startrichtlinie: Im Produktionsbetrieb ist Selbstauskunft zum Alter nur mit `VISU_ALLOW_SELF_AGE=1` zulässig.
 * Liefert Warnungen (immer protokollieren) oder einen Fehler (Start verweigern).
 */
export function startupPolicy(config: ServerConfig): { error: string | null; warnings: string[] } {
  const warnings: string[] = [];
  if (config.ageVerification === 'self') {
    if (config.production && !config.allowSelfAgeInProduction) {
      return {
        error:
          'AGE_VERIFICATION=self ist im Produktionsbetrieb nicht zulässig. Altersverifikationsdienst anbinden (AGE_VERIFICATION=external) ' +
          'oder – nur für geschlossene Tests – VISU_ALLOW_SELF_AGE=1 setzen.',
        warnings,
      };
    }
    warnings.push(
      'Altersprüfung nur per Selbstauskunft (AGE_VERIFICATION=self). Nicht für einen öffentlichen Betrieb geeignet (JMStV) – ' +
        'vor Veröffentlichung einen Altersverifikationsdienst anbinden.',
    );
  }
  if (config.production && !config.cookieSecure) warnings.push('COOKIE_SECURE ist im Produktionsbetrieb ausgeschaltet – Sitzungs-Cookies ohne Secure-Attribut.');
  if (config.production && config.appOrigins.length === 0) warnings.push('VISU_APP_ORIGIN ist leer – Browser-Anfragen mit Origin-Header werden abgewiesen.');
  if (config.production && config.dbPath === ':memory:') warnings.push('VISU_DB=:memory: im Produktionsbetrieb – alle Daten gehen beim Neustart verloren.');
  return { error: null, warnings };
}

/** Version aus der package.json des Repositorys (für `GET /health`). */
export function packageVersion(): string {
  // Im Bundle (scripts/bundle-server.mjs) beim Bauen eingesetzt
  const bundled = process.env.VISU_BUNDLED_VERSION;
  if (bundled) return bundled;
  try {
    return String((JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version?: string }).version ?? '0.0.0');
  } catch {
    return '0.0.0';
  }
}
