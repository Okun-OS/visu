/**
 * Server-Konfiguration aus Umgebungsvariablen (siehe server/README.md). Reine Funktionen, damit Tests eigene
 * Konfigurationen bauen können (`testConfig` in den Tests, `defaultConfig` hier).
 */
import { readFileSync } from 'node:fs';
import { API_PREFIX, AgeModeSchema, type AgeMode } from '@/domain/online/contract';

export type { AgeMode };

/** Verfahren mit Anbieter-Ablauf nach der Registrierung (ADR-0019). */
export function isFlowMode(mode: AgeMode): mode is 'oidc' | 'provider' | 'mock' {
  return mode === 'oidc' || mode === 'provider' || mode === 'mock';
}

/** Generische OpenID-Connect-Anbindung eines Altersprüfdienstes (Autorisierungscode + PKCE). */
export interface OidcSettings {
  /** Aussteller (`iss`); Discovery über `<issuer>/.well-known/openid-configuration`. */
  issuer: string;
  clientId: string;
  /** Leer = öffentlicher Client (nur PKCE). */
  clientSecret: string | null;
  tokenAuth: 'client_secret_basic' | 'client_secret_post' | 'none';
  /** Claim mit dem Ergebnis, z. B. `age_over_18` (Wahrheitswert) oder `birthdate`; Punkte für verschachtelte Claims. */
  claim: string;
  scopes: string[];
  /** Mindestalter bei Geburtsdatum/Alter als Claim. */
  minAge: number;
}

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
  /** Einreichungen zur Verifizierung je Stunde (ADR-0019). */
  verifications: number;
  /** Schreibvorgänge in den verschlüsselten Datentresor je Minute (ADR-0020); Abrufe: doppelt so viele. */
  vault: number;
  /** Versuche mit dem Wiederherstellungsschlüssel je 15 Minuten und IP (Passwort vergessen). */
  recover: number;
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
  /**
   * Nur bei Anbieter-Ablauf (`oidc`/`provider`/`mock`): `all` = Community erst nach Altersbestätigung (Standard),
   * `verification` = Bestätigung nur für die Foto-Verifizierung nötig, sonst Selbstauskunft.
   */
  ageGate: 'all' | 'verification';
  /** OIDC-Anbindung (nur `AGE_VERIFICATION=oidc`). */
  ageOidc: OidcSettings | null;
  /** Rücksprung-Adresse beim Anbieter (`…/api/v1/age/callback`); `null` = aus der ersten App-Origin bzw. (nur `mock`) der Anfrage. */
  ageRedirectUri: string | null;
  /** Gültigkeit eines gestarteten Ablaufs. */
  ageFlowTtlMs: number;
  /** Foto-Verifizierung durch die Moderation (`VISU_VERIFICATION=1`). */
  verificationEnabled: boolean;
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
  /**
   * Kontomodus (`VISU_ACCOUNT_REQUIRED`): Die App zeigt ohne Anmeldung nur „Modell bauen“; alles andere nach Anmeldung.
   * Standard: an, wenn der Server die App mit ausliefert (`VISU_STATIC_DIR`), sonst aus. Wird über `GET /health` gemeldet –
   * eine Anzeige-Entscheidung der App, kein Zugriffsschutz (die lokalen Daten liegen ohnehin nur auf dem Gerät).
   */
  accountRequired: boolean;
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
    ageGate: 'all',
    ageOidc: null,
    ageRedirectUri: null,
    ageFlowTtlMs: 10 * 60 * 1000,
    verificationEnabled: false,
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
    rateLimits: { global: 300, prelogin: 30, login: 10, register: 5, reports: 10, messages: 60, posts: 20, chat: 60, verifications: 10, vault: 30, recover: 10 },
    loginThrottle: { maxFailuresPerName: 5, maxFailuresPerIp: 30, windowMs: 15 * 60 * 1000, baseDelayMs: 30_000, maxDelayMs: 15 * 60 * 1000 },
    requireLoginForReads: false,
    accountRequired: false,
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

/** Prüft eine Adresse: gültig, https (http nur außerhalb des Produktionsbetriebs für localhost/127.0.0.1). */
function checkUrl(name: string, value: string, production: boolean): URL {
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    throw new Error(`${name} ist keine gültige Adresse`);
  }
  const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '[::1]';
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local && !production)) throw new Error(`${name} muss https verwenden`);
  if (u.username || u.password || u.hash) throw new Error(`${name} darf keine Zugangsdaten oder Fragmente enthalten`);
  return u;
}

/** OIDC-Anbindung aus `VISU_AGE_OIDC_*`. */
function oidcFrom(env: Record<string, string | undefined>, production: boolean): OidcSettings {
  const issuer = env.VISU_AGE_OIDC_ISSUER?.trim();
  const clientId = env.VISU_AGE_OIDC_CLIENT_ID?.trim();
  if (!issuer || !clientId) throw new Error('AGE_VERIFICATION=oidc erfordert VISU_AGE_OIDC_ISSUER und VISU_AGE_OIDC_CLIENT_ID');
  checkUrl('VISU_AGE_OIDC_ISSUER', issuer, production);
  const clientSecret = env.VISU_AGE_OIDC_CLIENT_SECRET?.trim() || null;
  const auth = (env.VISU_AGE_OIDC_TOKEN_AUTH?.trim() || (clientSecret ? 'client_secret_basic' : 'none')).toLowerCase();
  if (auth !== 'client_secret_basic' && auth !== 'client_secret_post' && auth !== 'none') {
    throw new Error('VISU_AGE_OIDC_TOKEN_AUTH muss „client_secret_basic“, „client_secret_post“ oder „none“ sein');
  }
  if (auth !== 'none' && !clientSecret) throw new Error(`VISU_AGE_OIDC_TOKEN_AUTH=${auth} erfordert VISU_AGE_OIDC_CLIENT_SECRET`);
  const claim = env.VISU_AGE_OIDC_CLAIM?.trim() || 'age_over_18';
  if (!/^[A-Za-z0-9_:./-]{1,200}$/.test(claim)) throw new Error('VISU_AGE_OIDC_CLAIM: nur Buchstaben, Ziffern, _ : . / -');
  const scopes = (env.VISU_AGE_OIDC_SCOPES?.trim() || 'openid').split(/[\s,]+/).filter(Boolean);
  if (!scopes.includes('openid')) scopes.unshift('openid');
  return {
    // Exakt wie angegeben: muss dem `iss` der Token entsprechen (OIDC Discovery §4.3)
    issuer,
    clientId,
    clientSecret,
    tokenAuth: auth,
    claim,
    scopes,
    minAge: int('VISU_AGE_OIDC_MIN_AGE', env.VISU_AGE_OIDC_MIN_AGE, 18, 18, 99),
  };
}

/** Konfiguration aus Umgebungsvariablen. Wirft bei ungültigen Angaben (Start wird verweigert). */
export function loadConfig(env: Record<string, string | undefined>, version = '0.0.0'): ServerConfig {
  const production = env.NODE_ENV === 'production';
  const parsedAge = AgeModeSchema.safeParse((env.AGE_VERIFICATION ?? 'self').toLowerCase());
  if (!parsedAge.success) throw new Error('AGE_VERIFICATION muss „self“, „external“, „oidc“, „provider“ oder „mock“ sein');
  const age = parsedAge.data;
  if (age === 'mock' && production) throw new Error('AGE_VERIFICATION=mock (Testanbieter) ist im Produktionsbetrieb nicht zulässig');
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
  const gate = (env.VISU_AGE_GATE?.trim() || 'all').toLowerCase();
  if (gate !== 'all' && gate !== 'verification') throw new Error('VISU_AGE_GATE muss „all“ oder „verification“ sein');
  // Rücksprung beim Anbieter: ausdrücklich, sonst aus der ersten App-Origin (App und API unter einer Adresse);
  // nur der Testanbieter darf ihn aus der Anfrage ableiten (API unter eigener Adresse, z. B. in E2E-Tests).
  const explicitRedirect = env.VISU_AGE_REDIRECT_URI?.trim() || null;
  const redirect = explicitRedirect ?? (age !== 'mock' && origins[0] ? `${origins[0]}${API_PREFIX}/age/callback` : null);
  if (redirect !== null) checkUrl('VISU_AGE_REDIRECT_URI', redirect, production);
  if ((age === 'oidc' || age === 'provider') && redirect === null) {
    throw new Error(`AGE_VERIFICATION=${age} erfordert VISU_AGE_REDIRECT_URI (oder VISU_APP_ORIGIN, daraus wird …${API_PREFIX}/age/callback)`);
  }
  return defaultConfig({
    rateLimits,
    port: int('PORT', env.PORT, 8787, 1, 65535),
    host: env.HOST?.trim() || '127.0.0.1',
    dbPath: env.VISU_DB?.trim() || (production ? './visu.sqlite' : ':memory:'),
    appOrigins: origins,
    production,
    ageVerification: age,
    allowSelfAgeInProduction: flag(env.VISU_ALLOW_SELF_AGE) ?? false,
    ageGate: gate,
    ageOidc: age === 'oidc' ? oidcFrom(env, production) : null,
    ageRedirectUri: isFlowMode(age) ? redirect : null,
    verificationEnabled: flag(env.VISU_VERIFICATION) ?? false,
    cookieSecure: flag(env.COOKIE_SECURE) ?? production,
    serverSecret: secret,
    trustProxy: trustProxyFrom(env.TRUST_PROXY),
    logger: flag(env.VISU_LOG) ?? true,
    requireLoginForReads: flag(env.VISU_REQUIRE_LOGIN) ?? false,
    // Kontomodus: Standard an, wenn derselbe Prozess die App ausliefert (eine Adresse, z. B. Railway)
    accountRequired: flag(env.VISU_ACCOUNT_REQUIRED) ?? !!env.VISU_STATIC_DIR?.trim(),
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
  const mode = config.ageVerification;
  if (mode === 'mock') {
    if (config.production) return { error: 'AGE_VERIFICATION=mock (Testanbieter) ist im Produktionsbetrieb nicht zulässig.', warnings };
    warnings.push('Altersbestätigung über den Testanbieter (AGE_VERIFICATION=mock) – jede Person kann sich selbst „bestätigen“. Nur für Entwicklung und Tests.');
  }
  if (mode === 'oidc' && !config.ageOidc) return { error: 'AGE_VERIFICATION=oidc ohne OIDC-Einstellungen (VISU_AGE_OIDC_*).', warnings };
  if (isFlowMode(mode) && config.ageGate === 'verification') {
    if (config.production && !config.allowSelfAgeInProduction) {
      return {
        error:
          'VISU_AGE_GATE=verification lässt die Community per Selbstauskunft zu und ist im Produktionsbetrieb nur mit VISU_ALLOW_SELF_AGE=1 ' +
          '(geschlossene Tests) zulässig. Für den öffentlichen Betrieb VISU_AGE_GATE=all verwenden.',
        warnings,
      };
    }
    warnings.push('VISU_AGE_GATE=verification: Die Community ist per Selbstauskunft nutzbar; die Altersbestätigung ist nur für die Foto-Verifizierung Pflicht.');
  }
  if (config.verificationEnabled && mode === 'self') {
    warnings.push(
      'VISU_VERIFICATION=1 mit Selbstauskunft (AGE_VERIFICATION=self): Körpergröße und Penislänge per Umriss (kein Foto) sind prüfbar; Penisfotos brauchen eine echte Altersbestätigung und sind gesperrt.',
    );
  }
  if (mode === 'self') {
    if (config.production && !config.allowSelfAgeInProduction) {
      return {
        error:
          'AGE_VERIFICATION=self (Selbstauskunft mit Geburtsdatum) ist im Produktionsbetrieb nur als bewusste Entscheidung des Betreibers zulässig: ' +
          'VISU_ALLOW_SELF_AGE=1 setzen oder einen Altersverifikationsdienst anbinden (AGE_VERIFICATION=oidc, provider oder external).',
        warnings,
      };
    }
    warnings.push(
      'Altersprüfung per Selbstauskunft (AGE_VERIFICATION=self: Geburtsdatum, Versicherung, Plausibilitätsfrage). Das ist keine ' +
        'Altersverifikation im Sinne des JMStV – rechtliche Einordnung durch den Betreiber (docs/deploy-railway.md). ' +
        'Foto-Verifizierung intimer Maße bleibt ohne echte Altersprüfung gesperrt.',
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
