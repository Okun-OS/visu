/**
 * Schätz-Duell (ADR-0017): verdeckter Zielwert mit Verpflichtung („Commitment“).
 *
 * - Die veranstaltende Person legt einen Zielwert fest. Gespeichert wird lokal die Auflösung
 *   (Zielwert + zufälliges Salz); in Einladungen steht nur `SHA-256(Nutzlast)` als Fingerabdruck.
 * - Nutzlast: `visu-guess-v1|<Wettbewerbs-ID>|<Zielwert>|<Salz>` (Zielwert in der Basiseinheit der Metrik,
 *   kanonische Zahlschreibweise von JavaScript). Das Salz verhindert, dass plausible Zielwerte
 *   durchprobiert werden; die Wettbewerbs-ID bindet die Verpflichtung an genau diesen Wettbewerb.
 * - Nach dem Ende exportiert die veranstaltende Person eine Auflösungs-Datei. Jede Person kann den
 *   Fingerabdruck daraus neu berechnen und mit dem der Einladung vergleichen.
 *
 * Die Domäne bleibt rein: Die Hash-Funktion wird übergeben (Web Crypto liegt in `storage/commitment.ts`).
 */
import { z } from 'zod';
import type { Locale } from '../i18n/locale';
import {
  competitionFormat,
  generateSyntheticEntries,
  GuessRevealSchema,
  type Competition,
  type GuessReveal,
  type GuessSettings,
} from './competition';
import { COMPETITION_MESSAGES } from './messages';

export const GUESS_COMMITMENT_SCHEME = 'visu-guess-v1';

/** SHA-256 eines Textes (UTF-8) als Hex-Zeichenkette – wird von außen bereitgestellt. */
export type Sha256Hex = (text: string) => Promise<string>;

/** Eindeutige, kanonische Nutzlast der Verpflichtung. */
export function guessCommitmentPayload(competitionId: string, targetValue: number, salt: string): string {
  if (!Number.isFinite(targetValue)) throw new Error('Zielwert ist keine endliche Zahl.');
  return [GUESS_COMMITMENT_SCHEME, competitionId, String(targetValue), salt].join('|');
}

/** Vergleich zweier Fingerabdrücke (Hex, Groß-/Kleinschreibung egal). */
export function commitmentsEqual(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

export async function createGuessSettings(competitionId: string, reveal: GuessReveal, sha256: Sha256Hex): Promise<GuessSettings> {
  const commitment = (await sha256(guessCommitmentPayload(competitionId, reveal.targetValue, reveal.salt))).toLowerCase();
  return { algorithm: 'SHA-256', commitment, reveal };
}

/** Prüft, ob Zielwert und Salz exakt zum Fingerabdruck passen. */
export async function verifyGuessReveal(competitionId: string, commitment: string, reveal: GuessReveal, sha256: Sha256Hex): Promise<boolean> {
  if (!Number.isFinite(reveal.targetValue)) return false;
  return commitmentsEqual(await sha256(guessCommitmentPayload(competitionId, reveal.targetValue, reveal.salt)), commitment);
}

/**
 * Das Schätz-Duell ist beendet (Zeitraum abgelaufen, kein Entwurf). Erst dann wird der Zielwert angezeigt,
 * gewertet und eine Auflösung exportiert bzw. importiert.
 */
export function guessClosed(c: Competition, now: Date): boolean {
  return c.status !== 'draft' && now.getTime() >= Date.parse(c.endAt);
}

/** Zielwert darf angezeigt und gewertet werden: Schätz-Duell, beendet und Auflösung vorhanden. */
export function guessTargetVisible(c: Competition, now: Date): boolean {
  return competitionFormat(c) === 'guess' && !!c.guess?.reveal && guessClosed(c, now);
}

// --- Auflösungs-Datei ----------------------------------------------------------------------

export const GuessResultFileSchema = z.object({
  format: z.literal('visu-guess-result'),
  formatVersion: z.literal(1),
  exportedAt: z.string(),
  competitionId: z.string().min(1),
  algorithm: z.literal('SHA-256'),
  commitment: z.string().regex(/^[0-9a-f]{64}$/),
  reveal: GuessRevealSchema,
});
export type GuessResultFile = z.infer<typeof GuessResultFileSchema>;

/** Auflösungs-Datei (nur nach dem Ende, nur mit lokaler Auflösung). Enthält keine Einträge. */
export function createGuessResultFile(c: Competition, now: Date): GuessResultFile | null {
  if (!guessTargetVisible(c, now)) return null;
  const g = c.guess!;
  return {
    format: 'visu-guess-result',
    formatVersion: 1,
    exportedAt: now.toISOString(),
    competitionId: c.id,
    algorithm: 'SHA-256',
    commitment: g.commitment,
    reveal: g.reveal!,
  };
}

export type AcceptResult = { ok: true; competition: Competition } | { ok: false; errors: string[] };

/**
 * Prüft eine Auflösungs-Datei gegen den lokal gespeicherten Fingerabdruck (aus der Einladung) und
 * übernimmt den Zielwert nur, wenn er exakt dazu passt.
 */
export async function acceptGuessResultFile(c: Competition, file: unknown, now: Date, sha256: Sha256Hex, locale: Locale = 'de'): Promise<AcceptResult> {
  const msg = COMPETITION_MESSAGES[locale];
  if (competitionFormat(c) !== 'guess' || !c.guess) return { ok: false, errors: [msg.notGuess] };
  const parsed = GuessResultFileSchema.safeParse(file);
  if (!parsed.success) return { ok: false, errors: [msg.invalidResultFile] };
  const f = parsed.data;
  if (f.competitionId !== c.id) return { ok: false, errors: [msg.resultOtherCompetition] };
  if (!guessClosed(c, now)) return { ok: false, errors: [msg.resultNotClosed] };
  if (!commitmentsEqual(f.commitment, c.guess.commitment)) return { ok: false, errors: [msg.commitmentMismatch] };
  if (!(await verifyGuessReveal(c.id, c.guess.commitment, f.reveal, sha256))) return { ok: false, errors: [msg.revealTampered] };
  return { ok: true, competition: { ...c, guess: { ...c.guess, reveal: f.reveal } } };
}

/**
 * Synthetischer Zielwert (per Seed reproduzierbar) aus denselben Referenzverteilungen wie die
 * synthetischen Testteilnehmenden – ausdrücklich als „synthetisch“ gekennzeichnet.
 */
export function syntheticGuessTarget(c: Competition, seed: number): number {
  const [e] = generateSyntheticEntries({ ...c, heightClasses: undefined, teams: undefined }, 1, seed, new Date(c.endAt), () => 'synthetic-target');
  return e!.submittedValue;
}
