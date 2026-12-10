/**
 * Altersbestätigung über einen Anbieter-Ablauf (ADR-0019) – austauschbare Anbindung.
 *
 * Ablauf: Die angemeldete Person startet in der App „Alter bestätigen“ → `POST /age/start` liefert die Adresse des
 * Anbieters → der Browser wechselt dorthin (z. B. Selfie-Altersschätzung, Online-Ausweis, automatische Ausweis- und
 * Selfie-Prüfung – das bietet der Anbieter an, nicht Visu) → Rücksprung auf `GET /age/callback` → der Server fragt das
 * Ergebnis beim Anbieter ab → zurück in die App.
 *
 * Eine Anbindung (`AgeFlowProvider`) kennt nur zwei Schritte: Start-Adresse erzeugen und Rückruf auswerten. Ergebnis
 * ist ausschließlich `{ over18, method }`. Geburtsdatum, Name, Dokument- oder Bilddaten verlassen die Anbindung nie;
 * gespeichert werden nur Zeitpunkt und `method` (Anbieter-Host). Mitgeliefert: generisches OpenID Connect
 * (`oidc.ts`) und ein Testanbieter (`MockAgeFlow`, nie im Produktionsbetrieb). Eigene Anbindungen (z. B. eine
 * anbieterspezifische REST-/Redirect-Schnittstelle) als Modul: `AGE_VERIFICATION=provider AGE_FLOW_MODULE=./adapter.ts`
 * mit `export function createAgeFlowProvider(env): AgeFlowProvider`.
 *
 * Zustand, Einmalverwendung, Bindung an den Browser (Cookie) und Rücksprung erledigt `routes/age.ts` für alle
 * Anbindungen gleich.
 */
import { createHash, randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { API_PREFIX } from '@/domain/online/contract';

export interface AgeFlowStart {
  /** Adresse beim Anbieter, zu der der Browser wechselt. */
  url: string;
  /** Anbieterseitige Daten für den Rückruf (z. B. PKCE-Verifier, Nonce). Nur serverseitig, höchstens 10 Minuten. */
  data: Record<string, string>;
}

export type AgeFlowOutcome =
  | { over18: true; method: string }
  | {
      over18: false;
      method: string;
      /** `underage`: Anbieter meldet unter 18 · `inconclusive`: kein eindeutiges Ergebnis · `cancelled`: abgebrochen. */
      reason: 'underage' | 'inconclusive' | 'cancelled' | 'error';
    };

export interface AgeFlowProvider {
  readonly kind: 'oidc' | 'provider' | 'mock';
  /** Startet einen Ablauf. `state` ist zufällig und einmalig; er muss beim Rücksprung unverändert zurückkommen. */
  start(p: { state: string; redirectUri: string; now: Date }): Promise<AgeFlowStart>;
  /** Wertet den Rücksprung aus (`query` ohne `state`) – wirft nicht, sondern liefert `reason: 'error'`. */
  complete(p: { query: Record<string, string>; data: Record<string, string>; redirectUri: string; now: Date }): Promise<AgeFlowOutcome>;
}

export function base64url(buf: Buffer): string {
  return buf.toString('base64url');
}

/** PKCE (RFC 7636, S256). */
export function pkcePair(): { verifier: string; challenge: string } {
  const verifier = base64url(randomBytes(32));
  return { verifier, challenge: base64url(createHash('sha256').update(verifier).digest()) };
}

export function pkceChallenge(verifier: string): string {
  return base64url(createHash('sha256').update(verifier).digest());
}

// ------------------------------------------------------------------------------------------- Testanbieter --

interface MockCode {
  challenge: string;
  adult: boolean;
  expiresAt: number;
}

/**
 * Testanbieter (`AGE_VERIFICATION=mock`, nur Entwicklung/Tests): Eine Seite des eigenen Servers
 * (`GET /age/mock/authorize`) simuliert den Anbieter mit „volljährig“, „nicht volljährig“ und „abbrechen“.
 * Prüft PKCE wie ein echter Anbieter. Der Produktionsbetrieb verweigert diesen Modus.
 */
export class MockAgeFlow implements AgeFlowProvider {
  readonly kind = 'mock' as const;
  private readonly codes = new Map<string, MockCode>();

  async start(p: { state: string; redirectUri: string }): Promise<AgeFlowStart> {
    const { verifier, challenge } = pkcePair();
    const url = new URL(`${API_PREFIX}/age/mock/authorize`, p.redirectUri);
    url.searchParams.set('state', p.state);
    url.searchParams.set('code_challenge', challenge);
    url.searchParams.set('redirect_uri', p.redirectUri);
    return { url: url.toString(), data: { verifier } };
  }

  /** Vom Test-Anbieterformular: Code ausstellen, gebunden an die PKCE-Challenge. */
  issue(challenge: string, adult: boolean, now: Date): string {
    for (const [k, v] of this.codes) if (v.expiresAt <= now.getTime()) this.codes.delete(k);
    if (this.codes.size > 10_000) this.codes.clear();
    const code = base64url(randomBytes(24));
    this.codes.set(code, { challenge, adult, expiresAt: now.getTime() + 10 * 60_000 });
    return code;
  }

  async complete(p: { query: Record<string, string>; data: Record<string, string>; now: Date }): Promise<AgeFlowOutcome> {
    if (p.query.error) return { over18: false, method: 'mock', reason: p.query.error === 'access_denied' ? 'cancelled' : 'error' };
    const entry = p.query.code ? this.codes.get(p.query.code) : undefined;
    if (p.query.code) this.codes.delete(p.query.code);
    if (!entry || entry.expiresAt <= p.now.getTime() || !p.data.verifier || pkceChallenge(p.data.verifier) !== entry.challenge) {
      return { over18: false, method: 'mock', reason: 'error' };
    }
    return entry.adult ? { over18: true, method: 'mock' } : { over18: false, method: 'mock', reason: 'underage' };
  }
}

// ------------------------------------------------------------------------------------- Eigene Anbindung --

export type AgeFlowFactory = (env: Record<string, string | undefined>) => AgeFlowProvider | Promise<AgeFlowProvider>;

/** Lädt eine eigene Anbindung aus `AGE_FLOW_MODULE` (Modus `provider`). */
export async function loadFlowProvider(env: Record<string, string | undefined>): Promise<AgeFlowProvider> {
  const modulePath = env.AGE_FLOW_MODULE?.trim();
  if (!modulePath) throw new Error('AGE_VERIFICATION=provider erfordert AGE_FLOW_MODULE=<Pfad zu einem Modul mit createAgeFlowProvider(env)>.');
  const mod = (await import(pathToFileURL(resolve(modulePath)).href)) as { createAgeFlowProvider?: AgeFlowFactory };
  if (typeof mod.createAgeFlowProvider !== 'function') throw new Error(`${modulePath} exportiert keine Funktion createAgeFlowProvider(env).`);
  const provider = await mod.createAgeFlowProvider(env);
  if (provider.kind !== 'provider') throw new Error('Die Anbindung muss kind = "provider" melden.');
  return provider;
}
