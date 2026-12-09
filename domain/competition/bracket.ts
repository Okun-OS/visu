/**
 * K.-o.-Duelle (ADR-0017): deterministischer Turnierbaum aus den gültigen Einträgen.
 *
 * - Setzung: nach Wert (Reihenfolge der Rangliste) oder ausgelost per Seed (Fisher-Yates mit Mulberry32
 *   über die nach Einreichung sortierten Einträge – unabhängig von der Eingabereihenfolge).
 * - Baumgröße: nächste Zweierpotenz. Freilose erhalten die bestgesetzten Einträge (Standard-Setzliste:
 *   1 gegen n, 2 gegen n − 1 …; Nummer 1 und 2 können sich frühestens im Finale treffen).
 * - Jedes Duell entscheidet der eingereichte Wert nach dem Ziel des Wettbewerbs (Auflösung wie in der
 *   Rangliste). Gleichstand nach der Gleichstandsregel des Wettbewerbs:
 *   „früherer Eintrag gewinnt“ → der früher eingereichte Eintrag kommt weiter (danach kleinere ID);
 *   „gleicher Rang“ (mit/ohne Lücke) → ein Duell kann nicht geteilt werden, es kommt der besser gesetzte
 *   Eintrag weiter (bei Setzung nach Wert ist das ebenfalls der frühere Eintrag).
 */
import { mulberry32 } from '../statistics/random';
import { metricResolution, rankableEntries, rankByScore, type Competition, type Entry, type KnockoutSettings } from './competition';

export const DEFAULT_KNOCKOUT: KnockoutSettings = { seeding: 'value', seed: 1 };

export type KnockoutTieRule = 'earlierSubmission' | 'betterSeed';

export function knockoutTieRule(c: Pick<Competition, 'tiePolicy'>): KnockoutTieRule {
  return c.tiePolicy === 'earliestWins' ? 'earlierSubmission' : 'betterSeed';
}

export interface BracketSlot {
  entry: Entry;
  /** Setzplatz (1 = bestgesetzt). */
  seed: number;
  /** Gewerteter Wert (eingereichter Wert). */
  score: number;
}

export interface Duel {
  /** Runde ab 0 (letzte Runde = Finale). */
  round: number;
  index: number;
  a: BracketSlot | null;
  b: BracketSlot | null;
  winner: BracketSlot | null;
  /** Freilos: nur eine Seite besetzt, der Eintrag kommt kampflos weiter. */
  bye: boolean;
  /** Gleicher Wert – entschieden durch die Gleichstandsregel. */
  tie: boolean;
}

export interface Bracket {
  /** Anzahl Plätze im ersten Durchgang (Zweierpotenz; 0 bzw. 1 bei weniger als zwei Einträgen). */
  size: number;
  seeds: BracketSlot[];
  rounds: Duel[][];
  winner: BracketSlot | null;
  tieRule: KnockoutTieRule;
  settings: KnockoutSettings;
}

/** Setzplätze in Baumreihenfolge, z. B. 8 → [1, 8, 4, 5, 2, 7, 3, 6]. `size` muss eine Zweierpotenz sein. */
export function bracketPositions(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const n = order.length * 2;
    order = order.flatMap((s) => [s, n + 1 - s]);
  }
  return order;
}

/** Deterministisches Mischen per Seed (Fisher-Yates, Mulberry32). */
export function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  const rng = mulberry32(seed);
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

const bySubmission = (a: Entry, b: Entry) => Date.parse(a.submittedAt) - Date.parse(b.submittedAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Setzliste (Index 0 = Setzplatz 1). */
export function seedEntries(c: Competition, entries: readonly Entry[]): Entry[] {
  const list = rankableEntries(c, entries);
  const settings = c.knockout ?? DEFAULT_KNOCKOUT;
  if (settings.seeding === 'value') return rankByScore(c, list, (e) => e.submittedValue, c.direction).map((r) => r.entry);
  return seededShuffle([...list].sort(bySubmission), settings.seed);
}

export function computeBracket(c: Competition, entries: readonly Entry[]): Bracket {
  const settings = c.knockout ?? DEFAULT_KNOCKOUT;
  const tieRule = knockoutTieRule(c);
  const seeds: BracketSlot[] = seedEntries(c, entries).map((entry, i) => ({ entry, seed: i + 1, score: entry.submittedValue }));
  const n = seeds.length;
  if (n < 2) return { size: n, seeds, rounds: [], winner: seeds[0] ?? null, tieRule, settings };
  let size = 1;
  while (size < n) size *= 2;
  const res = metricResolution(c.metric);
  const q = (v: number) => Math.round(v / res);
  const sign = c.direction === 'desc' ? -1 : 1;
  const decide = (a: BracketSlot, b: BracketSlot): { winner: BracketSlot; tie: boolean } => {
    const d = sign * (q(a.score) - q(b.score));
    if (d !== 0) return { winner: d < 0 ? a : b, tie: false };
    if (tieRule === 'betterSeed') return { winner: a.seed < b.seed ? a : b, tie: true };
    return { winner: bySubmission(a.entry, b.entry) <= 0 ? a : b, tie: true };
  };
  const rounds: Duel[][] = [];
  let current: (BracketSlot | null)[] = bracketPositions(size).map((s) => seeds[s - 1] ?? null);
  for (let round = 0; current.length > 1; round++) {
    const duels: Duel[] = [];
    const next: (BracketSlot | null)[] = [];
    for (let i = 0; i < current.length; i += 2) {
      const a = current[i] ?? null;
      const b = current[i + 1] ?? null;
      const decided = a && b ? decide(a, b) : { winner: a ?? b, tie: false };
      duels.push({ round, index: i / 2, a, b, winner: decided.winner, bye: !(a && b), tie: decided.tie });
      next.push(decided.winner);
    }
    rounds.push(duels);
    current = next;
  }
  return { size, seeds, rounds, winner: current[0] ?? null, tieRule, settings };
}

/** Runde, in der ein Eintrag ausgeschieden ist (`null` = Sieg bzw. nicht im Baum). */
export function eliminationRound(b: Bracket, entryId: string): number | null {
  for (const duels of b.rounds) {
    for (const d of duels) {
      if (d.winner && d.winner.entry.id !== entryId && (d.a?.entry.id === entryId || d.b?.entry.id === entryId)) return d.round;
    }
  }
  return null;
}
