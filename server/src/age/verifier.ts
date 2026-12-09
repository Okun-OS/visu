/**
 * Altersverifikation (ADR-0018 Nr. 6).
 *
 * - `self`: nur Selbstauskunft (Einwilligung `adult: true`). Für Entwicklung und Tests – nicht für einen öffentlichen
 *   Betrieb. Im Produktionsbetrieb verweigert der Server den Start, außer mit `VISU_ALLOW_SELF_AGE=1`.
 * - `external`: ein Altersverifikationsdienst (AVS) prüft ein Token, das die App vom Dienst erhält. Die konkrete
 *   Anbindung ist anbieterspezifisch und wird als Modul nachgeladen (`AGE_VERIFIER_MODULE`, siehe README).
 *   Gespeichert wird nur Verfahren und Referenz des Nachweises – kein Geburtsdatum, kein Ausweisbild.
 */
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

export interface AgeVerificationResult {
  ok: boolean;
  /** Referenz/Transaktionskennung des Dienstes (wird gespeichert, um den Nachweis zuordnen zu können). */
  reference?: string;
  /** Grund der Ablehnung (für die Antwort, ohne personenbezogene Details). */
  reason?: string;
}

export interface AgeVerifier {
  readonly mode: 'self' | 'external';
  verify(token: string | undefined): Promise<AgeVerificationResult>;
}

/** Selbstauskunft: Die Einwilligung `adult: true` wird bereits per Schema erzwungen. */
export class SelfDeclarationVerifier implements AgeVerifier {
  readonly mode = 'self' as const;
  async verify(): Promise<AgeVerificationResult> {
    return { ok: true, reference: 'self-declaration' };
  }
}

/** Fabrik, die ein Anbieter-Modul exportieren muss: `export function createAgeVerifier(env): AgeVerifier`. */
export type AgeVerifierFactory = (env: Record<string, string | undefined>) => AgeVerifier | Promise<AgeVerifier>;

/** Lädt die Anbindung eines Altersverifikationsdienstes aus `AGE_VERIFIER_MODULE`. Wirft, wenn keine vorhanden ist. */
export async function loadExternalVerifier(env: Record<string, string | undefined>): Promise<AgeVerifier> {
  const modulePath = env.AGE_VERIFIER_MODULE?.trim();
  if (!modulePath) {
    throw new Error('AGE_VERIFICATION=external erfordert eine Anbindung: AGE_VERIFIER_MODULE=<Pfad zu einem Modul mit createAgeVerifier(env)>.');
  }
  const mod = (await import(pathToFileURL(resolve(modulePath)).href)) as { createAgeVerifier?: AgeVerifierFactory };
  if (typeof mod.createAgeVerifier !== 'function') throw new Error(`${modulePath} exportiert keine Funktion createAgeVerifier(env).`);
  const verifier = await mod.createAgeVerifier(env);
  if (verifier.mode !== 'external') throw new Error('Die Anbindung muss mode = "external" melden.');
  return verifier;
}
