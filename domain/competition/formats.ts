/**
 * Wertung je Format, Größenklassen und Team-Wertung (ADR-0017). Rein funktional und deterministisch.
 *
 * - Rangliste und K.-o.-Duelle werten den eingereichten Wert nach dem gewählten Ziel (`direction`).
 * - Schätz-Duell: gewertet wird der Abstand |Tipp − Zielwert|, kleinster Abstand gewinnt – erst nach dem
 *   Ende und nur mit vorliegender Auflösung (`guessTargetVisible`).
 * - Größenklassen: Grenzen in mm; untere Grenze inklusive, obere exklusive („170 bis unter 185 cm“).
 *   Einträge ohne Körpergröße stehen unter „ohne Klasse“ und werden nicht gewertet.
 * - Teams: Zuordnung ohne Beachtung von Groß-/Kleinschreibung; Teamwert = Mittelwert der gewerteten
 *   Werte der Mitglieder. Teams unter der Mindestgröße werden aufgeführt, aber nicht gewertet.
 */
import {
  competitionFormat,
  metricResolution,
  normalizeTeam,
  rankableEntries,
  rankByScore,
  rankItems,
  type Competition,
  type Direction,
  type Entry,
  type RankedEntry,
} from './competition';
import { guessTargetVisible } from './guess';

/** Standard-Größenklassen: unter 170 cm, 170 bis unter 185 cm, ab 185 cm. */
export const DEFAULT_CLASS_BOUNDARIES_MM: readonly number[] = [1700, 1850];
/** Standard-Mindestgröße eines Teams für die Wertung. */
export const DEFAULT_TEAM_MIN_SIZE = 2;

export interface Scorer {
  score: (e: Entry) => number;
  direction: Direction;
}

/** Ziel des Schätz-Duells: kleinster Abstand zum Zielwert. */
export function guessScorer(targetValue: number): Scorer {
  return { score: (e) => Math.abs(e.submittedValue - targetValue), direction: 'asc' };
}

/** Bewertung eines Wettbewerbs; `null`, solange ein Schätz-Duell nicht aufgelöst werden darf. */
export function competitionScorer(c: Competition, now: Date): Scorer | null {
  if (competitionFormat(c) === 'guess') {
    if (!guessTargetVisible(c, now)) return null;
    return guessScorer(c.guess!.reveal!.targetValue);
  }
  return { score: (e) => e.submittedValue, direction: c.direction };
}

/** Rangliste gemäß Format (Schätz-Duell: nach Abstand zum Zielwert; `null` vor der Auflösung). */
export function competitionRanking(c: Competition, entries: readonly Entry[], now: Date): RankedEntry[] | null {
  const s = competitionScorer(c, now);
  return s ? rankByScore(c, rankableEntries(c, entries), s.score, s.direction) : null;
}

// --- Größenklassen ---------------------------------------------------------------------------

export interface HeightClass {
  index: number;
  /** Untere Grenze (inklusive) in mm; `null` = offen nach unten. */
  minMm: number | null;
  /** Obere Grenze (exklusive) in mm; `null` = offen nach oben. */
  maxMm: number | null;
}

/** Klassen aus aufsteigenden Grenzen: n Grenzen → n + 1 Klassen. */
export function heightClassesFrom(boundariesMm: readonly number[]): HeightClass[] {
  return Array.from({ length: boundariesMm.length + 1 }, (_, i) => ({
    index: i,
    minMm: i === 0 ? null : boundariesMm[i - 1]!,
    maxMm: i === boundariesMm.length ? null : boundariesMm[i]!,
  }));
}

/** Index der Klasse für eine Körpergröße (untere Grenze inklusive, obere exklusive). */
export function classIndexForHeight(boundariesMm: readonly number[], heightMm: number): number {
  let i = 0;
  while (i < boundariesMm.length && heightMm >= boundariesMm[i]!) i++;
  return i;
}

/** Körpergröße eines Eintrags: bei der Metrik „Körpergröße“ der Wert selbst, sonst die freigegebene Angabe. */
export function entryBodyHeightMm(c: Competition, e: Entry): number | undefined {
  return c.metric.kind === 'bodyHeight' ? e.submittedValue : e.bodyHeightMm;
}

export interface ClassRanking {
  cls: HeightClass;
  ranking: RankedEntry[];
}

export interface ClassResult {
  classes: ClassRanking[];
  /** Einträge ohne Körpergröße („ohne Klasse“), nach Einreichung sortiert. */
  unclassified: Entry[];
}

/** Ranglisten je Größenklasse; `null` ohne Klasseneinstellung oder vor der Auflösung eines Schätz-Duells. */
export function computeClassRankings(c: Competition, entries: readonly Entry[], now: Date): ClassResult | null {
  if (!c.heightClasses) return null;
  const scorer = competitionScorer(c, now);
  if (!scorer) return null;
  const b = c.heightClasses.boundariesMm;
  const list = rankableEntries(c, entries);
  const unclassified = list.filter((e) => entryBodyHeightMm(c, e) === undefined).sort(bySubmission);
  const classes = heightClassesFrom(b).map((cls) => {
    const members = list.filter((e) => {
      const h = entryBodyHeightMm(c, e);
      return h !== undefined && classIndexForHeight(b, h) === cls.index;
    });
    return { cls, ranking: rankByScore(c, members, scorer.score, scorer.direction) };
  });
  return { classes, unclassified };
}

// --- Team-Wertung ----------------------------------------------------------------------------

export interface TeamResult {
  /** Normalisierter Schlüssel (Kleinschreibung, Leerraum zusammengefasst). */
  key: string;
  /** Angezeigter Name: Schreibweise des frühesten Mitglieds. */
  name: string;
  members: Entry[];
  n: number;
  /** Mittelwert der gewerteten Werte der Mitglieder. */
  mean: number;
  /** Rang (nur gewertete Teams). */
  rank: number | null;
  tied: boolean;
}

export interface TeamRanking {
  minSize: number;
  ranked: TeamResult[];
  /** Teams unter der Mindestgröße – aufgeführt, aber nicht gewertet. */
  unranked: TeamResult[];
  /** Einträge ohne Team-Angabe. */
  withoutTeam: Entry[];
}

const bySubmission = (a: Entry, b: Entry) => Date.parse(a.submittedAt) - Date.parse(b.submittedAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Team-Wertung; `null` ohne Team-Einstellung oder vor der Auflösung eines Schätz-Duells. */
export function computeTeamRanking(c: Competition, entries: readonly Entry[], now: Date): TeamRanking | null {
  if (!c.teams) return null;
  const scorer = competitionScorer(c, now);
  if (!scorer) return null;
  const list = rankableEntries(c, entries).sort(bySubmission);
  const groups = new Map<string, Entry[]>();
  const withoutTeam: Entry[] = [];
  for (const e of list) {
    const key = e.team ? normalizeTeam(e.team) : '';
    if (!key) {
      withoutTeam.push(e);
      continue;
    }
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  const teams: TeamResult[] = [...groups.entries()].map(([key, members]) => ({
    key,
    name: members[0]!.team!.trim().replace(/\s+/g, ' '),
    members,
    n: members.length,
    mean: members.reduce((s, e) => s + scorer.score(e), 0) / members.length,
    rank: null,
    tied: false,
  }));
  const minSize = c.teams.minSize;
  const eligible = teams.filter((t) => t.n >= minSize);
  const ranked = rankItems(
    eligible,
    (t) => ({ score: t.mean, time: Date.parse(t.members[0]!.submittedAt), id: t.key }),
    scorer.direction,
    c.tiePolicy,
    metricResolution(c.metric),
  ).map((r) => ({ ...r.item, rank: r.rank, tied: r.tied }));
  const unranked = teams.filter((t) => t.n < minSize).sort((a, b) => a.name.localeCompare(b.name, 'de') || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return { minSize, ranked, unranked, withoutTeam };
}
