/**
 * Verpflichtung für Schätz-Duelle (ADR-0017) mit Web Crypto: SHA-256 und zufälliges Salz.
 * Die Domäne (`domain/competition/guess.ts`) bleibt rein und erhält die Hash-Funktion als Parameter.
 */
import type { GuessReveal, GuessSettings } from '@/domain/competition/competition';
import { createGuessSettings } from '@/domain/competition/guess';

const hex = (bytes: Uint8Array): string => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');

/** SHA-256 eines Textes (UTF-8) als Hex-Zeichenkette. */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return hex(new Uint8Array(digest));
}

/** Zufälliges Salz (Standard 16 Byte = 32 Hex-Zeichen). */
export function createSalt(bytes = 16): string {
  const b = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(b);
  return hex(b);
}

/** Legt den verdeckten Zielwert fest: Auflösung (lokal) + Fingerabdruck (für Einladungen). */
export async function commitGuessTarget(competitionId: string, targetValue: number, source: NonNullable<GuessReveal['source']>): Promise<GuessSettings> {
  return createGuessSettings(competitionId, { targetValue, salt: createSalt(), source }, sha256Hex);
}
