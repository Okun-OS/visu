/**
 * Generische OpenID-Connect-Anbindung eines Altersprüfdienstes (ADR-0019): Autorisierungscode-Ablauf mit PKCE (S256),
 * Discovery über `<issuer>/.well-known/openid-configuration`, Prüfung des ID-Tokens (Signatur über JWKS, `iss`, `aud`,
 * `azp`, `exp`, `iat`, `nonce`) und Auswertung genau eines Claims (z. B. `age_over_18` oder `birthdate`), notfalls über den
 * UserInfo-Endpunkt.
 *
 * Datensparsamkeit: Der Claim wird nur im Arbeitsspeicher ausgewertet. Nach außen gehen ausschließlich `over18` und
 * `method` (Host des Ausstellers). Kein Geburtsdatum, kein `sub`, keine Tokens in Datenbank oder Protokollen.
 */
import { constants, createPublicKey, randomBytes, verify as verifySignature, type JsonWebKey as NodeJwk, type KeyObject } from 'node:crypto';
import { z } from 'zod';
import type { OidcSettings } from '../config';
import { base64url, pkcePair, type AgeFlowOutcome, type AgeFlowProvider, type AgeFlowStart } from './flow';

type Fetch = typeof fetch;

const DiscoverySchema = z.object({
  issuer: z.string(),
  authorization_endpoint: z.string().url(),
  token_endpoint: z.string().url(),
  jwks_uri: z.string().url().optional(),
  userinfo_endpoint: z.string().url().optional(),
  code_challenge_methods_supported: z.array(z.string()).optional(),
  authorization_response_iss_parameter_supported: z.boolean().optional(),
});
type Discovery = z.infer<typeof DiscoverySchema>;

const TokenResponseSchema = z.object({ id_token: z.string().min(10).max(20_000), access_token: z.string().max(20_000).optional() });
const JwksSchema = z.object({ keys: z.array(z.record(z.string(), z.unknown())).max(100) });

const SUPPORTED_ALGS = ['RS256', 'PS256', 'ES256', 'EdDSA'] as const;
type Alg = (typeof SUPPORTED_ALGS)[number];

/** Zulässige Uhrabweichung für `exp`/`iat` (Sekunden). */
const CLOCK_SKEW_S = 120;
const CACHE_MS = 60 * 60 * 1000;

class OidcError extends Error {}

/**
 * Wertet einen Alters-Claim aus: Wahrheitswert (`age_over_18`), Zahl (Alter in Jahren) oder Geburtsdatum
 * (`YYYY-MM-DD`; nur Jahr `YYYY` wird vorsichtig als 31.12. gewertet). `null` = nicht auswertbar.
 */
export function evaluateAgeClaim(value: unknown, minAge: number, now: Date): boolean | null {
  if (typeof value === 'boolean') return value;
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (typeof value === 'number') return Number.isFinite(value) ? value >= minAge : null;
  if (typeof value !== 'string') return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (y === 0 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    return now.getTime() >= Date.UTC(y + minAge, mo - 1, d);
  }
  m = /^(\d{4})$/.exec(value);
  if (m && Number(m[1]) > 0) return now.getTime() >= Date.UTC(Number(m[1]) + minAge, 11, 31);
  return null;
}

/** Claim lesen: zuerst unter dem vollen Namen, sonst als Punkt-Pfad (`verified_claims.claims.age_over_18`). */
export function readClaim(claims: Record<string, unknown>, name: string): unknown {
  if (name in claims) return claims[name];
  let cur: unknown = claims;
  for (const part of name.split('.')) {
    if (cur === null || typeof cur !== 'object' || !(part in (cur as Record<string, unknown>))) return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

function decodePart(part: string): Record<string, unknown> {
  const v = JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as unknown;
  if (v === null || typeof v !== 'object' || Array.isArray(v)) throw new OidcError('JWT-Teil ist kein Objekt');
  return v as Record<string, unknown>;
}

function keyMatches(jwk: Record<string, unknown>, alg: Alg, kid: unknown): boolean {
  if (jwk.use !== undefined && jwk.use !== 'sig') return false;
  if (jwk.alg !== undefined && jwk.alg !== alg) return false;
  if (typeof kid === 'string' && jwk.kid !== kid) return false;
  if (alg === 'RS256' || alg === 'PS256') return jwk.kty === 'RSA';
  if (alg === 'ES256') return jwk.kty === 'EC' && jwk.crv === 'P-256';
  return jwk.kty === 'OKP' && jwk.crv === 'Ed25519';
}

function checkSignature(alg: Alg, key: KeyObject, data: Buffer, sig: Buffer): boolean {
  switch (alg) {
    case 'RS256':
      return verifySignature('sha256', data, key, sig);
    case 'PS256':
      return verifySignature('sha256', data, { key, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 }, sig);
    case 'ES256':
      return verifySignature('sha256', data, { key, dsaEncoding: 'ieee-p1363' }, sig);
    case 'EdDSA':
      return verifySignature(null, data, key, sig);
  }
}

export interface OidcOptions {
  fetch?: Fetch;
  production?: boolean;
  timeoutMs?: number;
}

export class OidcAgeFlow implements AgeFlowProvider {
  readonly kind = 'oidc' as const;
  /** Gespeichertes Verfahren: Host des Ausstellers. */
  readonly method: string;
  private meta: { doc: Discovery; until: number } | null = null;
  private jwks: { keys: Record<string, unknown>[]; at: number } | null = null;

  constructor(
    private readonly s: OidcSettings,
    private readonly opts: OidcOptions = {},
  ) {
    this.method = new URL(s.issuer).host;
  }

  private fetcher(): Fetch {
    return this.opts.fetch ?? ((...a: Parameters<Fetch>) => globalThis.fetch(...a));
  }

  /** https Pflicht (http nur außerhalb des Produktionsbetriebs für localhost). */
  private endpoint(url: string): string {
    const u = new URL(url);
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local && !this.opts.production)) throw new OidcError('Endpunkt ohne https');
    return u.toString();
  }

  private async json(url: string, init: RequestInit = {}): Promise<unknown> {
    const res = await this.fetcher()(this.endpoint(url), { ...init, redirect: 'error', signal: AbortSignal.timeout(this.opts.timeoutMs ?? 10_000) });
    const text = await res.text();
    if (text.length > 1_000_000) throw new OidcError('Antwort zu groß');
    if (!res.ok) throw new OidcError(`HTTP ${res.status}`);
    return JSON.parse(text) as unknown;
  }

  private async metadata(now: Date): Promise<Discovery> {
    if (this.meta && this.meta.until > now.getTime()) return this.meta.doc;
    const doc = DiscoverySchema.parse(await this.json(`${this.s.issuer.replace(/\/+$/, '')}/.well-known/openid-configuration`, { headers: { accept: 'application/json' } }));
    // Discovery §4.3: Aussteller muss exakt übereinstimmen
    if (doc.issuer !== this.s.issuer) throw new OidcError('issuer der Discovery stimmt nicht');
    if (doc.code_challenge_methods_supported && !doc.code_challenge_methods_supported.includes('S256')) throw new OidcError('Anbieter unterstützt kein PKCE S256');
    this.meta = { doc, until: now.getTime() + CACHE_MS };
    return doc;
  }

  private async signingKeys(uri: string, now: Date, refresh: boolean): Promise<Record<string, unknown>[]> {
    if (this.jwks && !refresh && this.jwks.at + CACHE_MS > now.getTime()) return this.jwks.keys;
    const set = JwksSchema.parse(await this.json(uri, { headers: { accept: 'application/json' } }));
    this.jwks = { keys: set.keys, at: now.getTime() };
    return set.keys;
  }

  /** Prüft das ID-Token und liefert seine Claims. */
  private async idTokenClaims(token: string, meta: Discovery, nonce: string, now: Date): Promise<Record<string, unknown>> {
    const parts = token.split('.');
    if (parts.length !== 3) throw new OidcError('ID-Token ist kein JWS');
    const [h, p, sig] = parts as [string, string, string];
    const header = decodePart(h);
    const alg = header.alg as Alg;
    if (!SUPPORTED_ALGS.includes(alg)) throw new OidcError('Signaturverfahren nicht unterstützt');
    if (meta.jwks_uri) {
      const data = Buffer.from(`${h}.${p}`, 'ascii');
      const signature = Buffer.from(sig, 'base64url');
      let keys = (await this.signingKeys(meta.jwks_uri, now, false)).filter((k) => keyMatches(k, alg, header.kid));
      // Schlüsselwechsel beim Anbieter: einmal neu laden
      if (keys.length === 0 && this.jwks && this.jwks.at + 60_000 < now.getTime()) keys = (await this.signingKeys(meta.jwks_uri, now, true)).filter((k) => keyMatches(k, alg, header.kid));
      if (keys.length === 0) throw new OidcError('Kein passender Signaturschlüssel');
      const ok = keys.some((k) => {
        try {
          return checkSignature(alg, createPublicKey({ key: k as NodeJwk, format: 'jwk' }), data, signature);
        } catch {
          return false;
        }
      });
      if (!ok) throw new OidcError('Signatur ungültig');
    }
    // Ohne jwks_uri: Token kommt direkt per TLS vom Token-Endpunkt (OIDC Core §3.1.3.7 Nr. 6) – Claims trotzdem prüfen
    const c = decodePart(p);
    const t = Math.floor(now.getTime() / 1000);
    if (c.iss !== this.s.issuer) throw new OidcError('iss stimmt nicht');
    const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
    if (!aud.includes(this.s.clientId)) throw new OidcError('aud stimmt nicht');
    if (aud.length > 1 && c.azp !== this.s.clientId) throw new OidcError('azp stimmt nicht');
    if (typeof c.exp !== 'number' || c.exp + CLOCK_SKEW_S < t) throw new OidcError('Token abgelaufen');
    if (typeof c.iat === 'number' && c.iat - CLOCK_SKEW_S > t) throw new OidcError('iat in der Zukunft');
    if (c.nonce !== nonce) throw new OidcError('nonce stimmt nicht');
    return c;
  }

  async start(p: { state: string; redirectUri: string; now: Date }): Promise<AgeFlowStart> {
    const meta = await this.metadata(p.now);
    const { verifier, challenge } = pkcePair();
    const nonce = base64url(randomBytes(24));
    const url = new URL(this.endpoint(meta.authorization_endpoint));
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('client_id', this.s.clientId);
    url.searchParams.set('redirect_uri', p.redirectUri);
    url.searchParams.set('scope', this.s.scopes.join(' '));
    url.searchParams.set('state', p.state);
    url.searchParams.set('nonce', nonce);
    url.searchParams.set('code_challenge', challenge);
    url.searchParams.set('code_challenge_method', 'S256');
    return { url: url.toString(), data: { verifier, nonce } };
  }

  async complete(p: { query: Record<string, string>; data: Record<string, string>; redirectUri: string; now: Date }): Promise<AgeFlowOutcome> {
    const fail = (reason: 'underage' | 'inconclusive' | 'cancelled' | 'error'): AgeFlowOutcome => ({ over18: false, method: this.method, reason });
    if (p.query.error) return fail(p.query.error === 'access_denied' ? 'cancelled' : 'error');
    const code = p.query.code;
    if (!code || !p.data.verifier || !p.data.nonce) return fail('error');
    try {
      const meta = await this.metadata(p.now);
      // RFC 9207: Aussteller im Rücksprung (Schutz vor Verwechslung mehrerer Anbieter)
      if (p.query.iss !== undefined ? p.query.iss !== this.s.issuer : meta.authorization_response_iss_parameter_supported === true) return fail('error');
      const body = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: p.redirectUri, code_verifier: p.data.verifier });
      const headers: Record<string, string> = { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' };
      if (this.s.tokenAuth === 'client_secret_basic' && this.s.clientSecret) {
        headers.authorization = `Basic ${Buffer.from(`${encodeURIComponent(this.s.clientId)}:${encodeURIComponent(this.s.clientSecret)}`).toString('base64')}`;
      } else {
        body.set('client_id', this.s.clientId);
        if (this.s.tokenAuth === 'client_secret_post' && this.s.clientSecret) body.set('client_secret', this.s.clientSecret);
      }
      const tokens = TokenResponseSchema.parse(await this.json(meta.token_endpoint, { method: 'POST', headers, body: body.toString() }));
      const claims = await this.idTokenClaims(tokens.id_token, meta, p.data.nonce, p.now);
      let value = readClaim(claims, this.s.claim);
      if (value === undefined && meta.userinfo_endpoint && tokens.access_token) {
        const info = (await this.json(meta.userinfo_endpoint, { headers: { authorization: `Bearer ${tokens.access_token}`, accept: 'application/json' } })) as Record<string, unknown>;
        if (info && typeof info === 'object' && info.sub === claims.sub) value = readClaim(info, this.s.claim);
      }
      const adult = evaluateAgeClaim(value, this.s.minAge, p.now);
      if (adult === null) return fail('inconclusive');
      return adult ? { over18: true, method: this.method } : fail('underage');
    } catch {
      // Keine Details (keine Claims, keine Tokens) in Fehlermeldungen oder Protokollen
      return fail('error');
    }
  }
}
