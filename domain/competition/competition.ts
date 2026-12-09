/**
 * Lokale Wettbewerbs-Engine (ADR-0009, Formate: ADR-0017).
 *
 * Grundsätze: freiwillig, nur Erwachsene, Pseudonyme, Einwilligung je Eintrag, jederzeitiger Rückzug,
 * Selbstauskünfte sind ausdrücklich unverifiziert, Ranglisten deterministisch und sachlich.
 *
 * Schema-Version bleibt 1: Alle mit den Formaten (K.-o.-Duelle, Schätz-Duell), Größenklassen und
 * Team-Wertung ergänzten Felder sind optional. Gespeicherte Wettbewerbe/Einträge und Austauschdateien
 * ohne diese Felder bleiben gültig und verhalten sich unverändert (Format „Rangliste“).
 */
import { z } from 'zod';
import { compareProtocols } from '../comparison/comparison';
import type { Locale } from '../i18n/locale';
import { CircumferencePositionSchema, MeasurementProtocolSchema, type MeasurementProtocol, type ProfileContent } from '../measurement/schema';
import type { ModelMetrics } from '../model/metrics';
import { heightRatio } from '../model/metrics';
import { BODY_RANGES } from '../measurement/ranges';
import { datasetById, datasetLabel } from '../statistics/datasets';
import { datasetCompatibility } from '../statistics/reference';
import { mulberry32 } from '../statistics/random';
import { simulatePopulation } from '../statistics/synthetic';
import { COMPETITION_MESSAGES } from './messages';

export const COMPETITION_SCHEMA_VERSION = 1 as const;

export const CompetitionMetricSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('length') }),
  z.object({ kind: z.literal('circumference'), position: CircumferencePositionSchema }),
  z.object({ kind: z.literal('volume') }),
  z.object({ kind: z.literal('heightRatio') }),
  z.object({ kind: z.literal('referenceDeviation'), datasetId: z.string().min(1) }),
  z.object({ kind: z.literal('custom'), label: z.string().trim().min(1).max(60), unit: z.string().trim().max(12) }),
  /** Körpergröße in mm (aus `bodyParameters.heightMm` des Profils oder ausdrücklich eingegeben). */
  z.object({ kind: z.literal('bodyHeight') }),
]);
export type CompetitionMetric = z.infer<typeof CompetitionMetricSchema>;

export const TiePolicySchema = z.enum(['shared', 'dense', 'earliestWins']);
export type TiePolicy = z.infer<typeof TiePolicySchema>;

/** Wettbewerbsformat; fehlt das Feld (ältere Daten), gilt „Rangliste“. */
export const CompetitionFormatSchema = z.enum(['ranking', 'knockout', 'guess']);
export type CompetitionFormat = z.infer<typeof CompetitionFormatSchema>;

/** K.-o.-Duelle: Setzung nach Wert (Rangliste) oder per Seed ausgelost. */
export const KnockoutSettingsSchema = z.object({
  seeding: z.enum(['value', 'random']),
  seed: z.number().int().min(0).max(2147483647),
});
export type KnockoutSettings = z.infer<typeof KnockoutSettingsSchema>;

/** Auflösung eines Schätz-Duells: Zielwert (Basiseinheit der Metrik) und Salz der Verpflichtung. */
export const GuessRevealSchema = z.object({
  targetValue: z.number().refine(Number.isFinite),
  /** Zufälliges Salz (hex), verhindert das Durchprobieren plausibler Zielwerte. */
  salt: z.string().regex(/^[0-9a-f]{32,128}$/),
  /** Herkunft des Zielwerts (nur in der Auflösung, nie in der Einladung). */
  source: z.enum(['manual', 'profile', 'synthetic']).optional(),
});
export type GuessReveal = z.infer<typeof GuessRevealSchema>;

/**
 * Schätz-Duell: In Einladungen steht nur die Verpflichtung (SHA-256 über Zielwert + Salz).
 * `reveal` liegt ausschließlich in den lokalen Daten der veranstaltenden Person bzw. nach dem
 * Import einer geprüften Auflösungs-Datei bei Teilnehmenden.
 */
export const GuessSettingsSchema = z.object({
  algorithm: z.literal('SHA-256'),
  commitment: z.string().regex(/^[0-9a-f]{64}$/),
  reveal: GuessRevealSchema.optional(),
});
export type GuessSettings = z.infer<typeof GuessSettingsSchema>;

/** Größenklassen nach Körpergröße: aufsteigende Grenzen in mm (untere Grenze inklusive, obere exklusive). */
export const HeightClassesSchema = z.object({
  boundariesMm: z.array(z.number().refine(Number.isFinite)).min(1).max(8),
});
export type HeightClassSettings = z.infer<typeof HeightClassesSchema>;

/** Team-Wertung: Teams unterhalb der Mindestgröße werden aufgeführt, aber nicht gewertet. */
export const TeamSettingsSchema = z.object({
  minSize: z.number().int().min(1).max(50),
});
export type TeamSettings = z.infer<typeof TeamSettingsSchema>;

/** Plausibler Bereich der Körpergröße (harte Grenzen der Profilprüfung). */
export const BODY_HEIGHT_RANGE_MM = BODY_RANGES.heightMm.hard;

export const InviteCodeSchema = z.object({
  code: z.string().min(6).max(32),
  label: z.string().max(40).optional(),
  createdAt: z.string(),
  revokedAt: z.string().optional(),
});
export type InviteCode = z.infer<typeof InviteCodeSchema>;

export const CompetitionSchema = z.object({
  id: z.string().min(1),
  schemaVersion: z.literal(COMPETITION_SCHEMA_VERSION),
  ownerId: z.string().min(1),
  title: z.string().trim().min(1, 'Titel erforderlich').max(80),
  description: z.string().max(500).optional(),
  metric: CompetitionMetricSchema,
  direction: z.enum(['desc', 'asc']),
  protocol: MeasurementProtocolSchema.omit({ notes: true }),
  /** `public` ist im MVP bewusst nicht vorgesehen (Datenschutz-/Moderationsprüfung ausstehend). */
  visibility: z.enum(['private', 'inviteOnly']),
  participantLimit: z.number().int().min(2).max(1000),
  startAt: z.string(),
  endAt: z.string(),
  tiePolicy: TiePolicySchema,
  inviteCodes: z.array(InviteCodeSchema).max(200),
  status: z.enum(['draft', 'active', 'archived']),
  createdAt: z.string(),
  updatedAt: z.string(),
  // --- optional (ADR-0017); fehlen bei älteren Daten ---
  format: CompetitionFormatSchema.optional(),
  knockout: KnockoutSettingsSchema.optional(),
  guess: GuessSettingsSchema.optional(),
  heightClasses: HeightClassesSchema.optional(),
  teams: TeamSettingsSchema.optional(),
});
export type Competition = z.infer<typeof CompetitionSchema>;

/** Format eines Wettbewerbs (ältere Daten ohne Angabe: Rangliste). */
export function competitionFormat(c: Pick<Competition, 'format'>): CompetitionFormat {
  return c.format ?? 'ranking';
}

/** Anzeigename eines Formats. */
export function competitionFormatLabel(f: CompetitionFormat, locale: Locale = 'de'): string {
  return COMPETITION_MESSAGES[locale].format[f];
}

/** Zusatzangaben eines Eintrags, die nur bestimmte Wettbewerbe benötigen (Datenminimierung). */
export type EntryExtra = 'bodyHeight' | 'team';

/** Welche Zusatzangaben ein Wettbewerb benötigt bzw. zulässt. */
export function requiredExtras(c: Competition): EntryExtra[] {
  const out: EntryExtra[] = [];
  // Bei der Metrik „Körpergröße“ ist der eingereichte Wert bereits die Körpergröße.
  if (c.heightClasses && c.metric.kind !== 'bodyHeight') out.push('bodyHeight');
  if (c.teams) out.push('team');
  return out;
}

export const EntrySchema = z.object({
  id: z.string().min(1),
  competitionId: z.string().min(1),
  pseudonym: z.string().trim().min(1, 'Pseudonym erforderlich').max(40),
  consentAt: z.string(),
  /** Wert in der Basiseinheit der Metrik (mm, mm³, Verhältnis oder frei). */
  submittedValue: z.number().refine(Number.isFinite),
  provenance: z.enum(['selfReported', 'synthetic']),
  protocol: MeasurementProtocolSchema.omit({ notes: true }),
  submittedAt: z.string(),
  withdrawnAt: z.string().optional(),
  inviteCode: z.string().optional(),
  /** Optional, nur bei Größenklassen und nur nach ausdrücklicher Freigabe (mm). */
  bodyHeightMm: z.number().refine(Number.isFinite).optional(),
  /** Optional, nur bei Team-Wertung und nur nach ausdrücklicher Freigabe. */
  team: z.string().trim().min(1).max(40).optional(),
});
export type Entry = z.infer<typeof EntrySchema>;

export type CompetitionPhase = 'draft' | 'scheduled' | 'open' | 'closed' | 'archived';

/** Anzeigename einer Phase (auch in Meldungen). */
export function phaseLabel(phase: CompetitionPhase, locale: Locale = 'de'): string {
  return COMPETITION_MESSAGES[locale].phase[phase];
}

export function competitionPhase(c: Competition, now: Date): CompetitionPhase {
  if (c.status === 'archived') return 'archived';
  if (c.status === 'draft') return 'draft';
  const t = now.getTime();
  if (t < Date.parse(c.startAt)) return 'scheduled';
  if (t >= Date.parse(c.endAt)) return 'closed';
  return 'open';
}

export type MetricUnit = 'mm' | 'mm3' | 'ratio' | 'custom';

export function metricUnit(m: CompetitionMetric): MetricUnit {
  switch (m.kind) {
    case 'length':
    case 'circumference':
    case 'referenceDeviation':
    case 'bodyHeight':
      return 'mm';
    case 'volume':
      return 'mm3';
    case 'heightRatio':
      return 'ratio';
    case 'custom':
      return 'custom';
  }
}

export function metricLabel(m: CompetitionMetric, locale: Locale = 'de'): string {
  const msg = COMPETITION_MESSAGES[locale].metric;
  switch (m.kind) {
    case 'length':
      return msg.length;
    case 'circumference':
      return msg.circumference(msg.circPos[m.position]);
    case 'volume':
      return msg.volume;
    case 'heightRatio':
      return msg.heightRatio;
    case 'referenceDeviation': {
      const d = datasetById(m.datasetId);
      return msg.referenceDeviation(d ? datasetLabel(d, locale) : m.datasetId);
    }
    case 'custom':
      return m.label;
    case 'bodyHeight':
      return msg.bodyHeight;
  }
}

/** Auflösung für Gleichstände: Werte, die sich darunter unterscheiden, gelten als gleich. */
export function metricResolution(m: CompetitionMetric): number {
  switch (metricUnit(m)) {
    case 'mm':
      return 0.01;
    case 'mm3':
      return 1;
    case 'ratio':
      return 1e-5;
    case 'custom':
      return 1e-9;
  }
}

/** Wert eines lokalen Profils für die Metrik (zur bewussten Freigabe durch den Nutzer). */
export function valueFromProfile(m: CompetitionMetric, content: ProfileContent, metrics: ModelMetrics): number | null {
  switch (m.kind) {
    case 'length':
      return content.measurements.lengthMm;
    case 'circumference':
      return metrics.crossSections.find((c) => c.position === m.position)?.circumferenceMm ?? null;
    case 'volume':
      return metrics.volumeModelMm3;
    case 'heightRatio':
      return heightRatio(content);
    case 'referenceDeviation': {
      const d = datasetById(m.datasetId);
      if (!d) return null;
      const v = d.measure === 'length' ? content.measurements.lengthMm : (metrics.crossSections[1]?.circumferenceMm ?? null);
      return v === null ? null : Math.abs(v - d.distribution.meanMm);
    }
    case 'custom':
      return null;
    case 'bodyHeight':
      return content.bodyParameters.heightMm ?? null;
  }
}

export interface ValidationError {
  field: string;
  message: string;
}

/** Schema-Fehler als Text der gewählten Sprache (bekannte Formularfelder; sonst Originalmeldung). */
function issueMessage(issue: z.core.$ZodIssue, field: string, locale: Locale): string {
  const msg = COMPETITION_MESSAGES[locale];
  if (field === 'participantLimit') return msg.participantLimitRange(2, 1000);
  if (field === 'teams.minSize') return msg.teamMinSizeRange(1, 50);
  if (field.startsWith('knockout.seed')) return msg.seedRange(0, 2147483647);
  if (field.startsWith('heightClasses')) return msg.classBoundariesCount(1, 8);
  const label = msg.field[field];
  if (label === undefined) return issue.message;
  if (issue.code === 'too_small') return msg.required(label);
  if (issue.code === 'too_big') return msg.tooLong(label, Number(issue.maximum));
  return issue.message;
}

export function validateCompetition(c: Competition, locale: Locale = 'de'): ValidationError[] {
  const msg = COMPETITION_MESSAGES[locale];
  const errors: ValidationError[] = [];
  const parsed = CompetitionSchema.safeParse(c);
  if (!parsed.success) {
    for (const i of parsed.error.issues) {
      const field = i.path.join('.');
      errors.push({ field, message: issueMessage(i, field, locale) });
    }
    return errors;
  }
  const start = Date.parse(c.startAt);
  const end = Date.parse(c.endAt);
  if (!Number.isFinite(start) || !Number.isFinite(end)) errors.push({ field: 'startAt', message: msg.invalidPeriod });
  else if (end <= start) errors.push({ field: 'endAt', message: msg.endBeforeStart });
  if (c.metric.kind === 'referenceDeviation' && !datasetById(c.metric.datasetId)) {
    errors.push({ field: 'metric', message: msg.unknownDataset });
  }
  if (c.metric.kind === 'referenceDeviation' && c.direction !== 'asc') {
    errors.push({ field: 'direction', message: msg.deviationNeedsAsc });
  }
  if (c.metric.kind === 'referenceDeviation') {
    // „Am nächsten am Durchschnitt“ nur mit einem Datensatz, dessen Protokoll zum Wettbewerb passt.
    const d = datasetById(c.metric.datasetId);
    const comp = d ? datasetCompatibility(d, c.protocol, 0, locale) : null;
    if (comp?.compatibility === 'incompatible') errors.push({ field: 'metric', message: msg.datasetIncompatible(comp.reasons.join(' ')) });
  }
  if (c.heightClasses) {
    const b = c.heightClasses.boundariesMm;
    if (b.some((x) => x < BODY_HEIGHT_RANGE_MM.min || x > BODY_HEIGHT_RANGE_MM.max)) {
      errors.push({ field: 'heightClasses', message: msg.classBoundariesRange(BODY_HEIGHT_RANGE_MM.min / 10, BODY_HEIGHT_RANGE_MM.max / 10) });
    }
    if (b.some((x, i) => i > 0 && !(x > b[i - 1]!))) errors.push({ field: 'heightClasses', message: msg.classBoundariesOrder });
  }
  const format = competitionFormat(c);
  if (format === 'knockout' && (c.heightClasses || c.teams)) errors.push({ field: 'format', message: msg.knockoutNoGroups });
  if (format === 'guess') {
    if (!c.guess) errors.push({ field: 'guess', message: msg.guessTargetMissing });
    if (c.metric.kind === 'referenceDeviation') errors.push({ field: 'metric', message: msg.guessNoDeviation });
    // Zielwert (nur lokal bekannt) wie ein eingereichter Wert prüfen
    const target = c.guess?.reveal?.targetValue;
    if (target !== undefined) {
      if (metricUnit(c.metric) !== 'custom' && !(target > 0)) errors.push({ field: 'guess', message: msg.valueNotPositive });
      else if (c.metric.kind === 'bodyHeight' && !bodyHeightPlausible(target)) {
        errors.push({ field: 'guess', message: msg.bodyHeightRange(BODY_HEIGHT_RANGE_MM.min / 10, BODY_HEIGHT_RANGE_MM.max / 10) });
      }
    }
  }
  return errors;
}

export interface EntryDraft {
  pseudonym: string;
  value: number;
  protocol: Omit<MeasurementProtocol, 'notes'>;
  provenance: Entry['provenance'];
  consent: boolean;
  inviteCode?: string;
  /** Körpergröße (mm) – nur bei Größenklassen; erfordert `bodyHeightConsent`. */
  bodyHeightMm?: number;
  bodyHeightConsent?: boolean;
  /** Team-Name – nur bei Team-Wertung; erfordert `teamConsent`. */
  team?: string;
  teamConsent?: boolean;
}

export type SubmitResult = { ok: true; entry: Entry; warnings: string[] } | { ok: false; errors: string[] };

export function activeEntries(entries: readonly Entry[], competitionId: string): Entry[] {
  return entries.filter((e) => e.competitionId === competitionId && !e.withdrawnAt);
}

function inviteValid(c: Competition, code: string | undefined): boolean {
  if (c.visibility !== 'inviteOnly') return true;
  if (!code) return false;
  const inv = c.inviteCodes.find((i) => i.code === code.trim().toUpperCase());
  return !!inv && !inv.revokedAt;
}

export interface SubmitOptions {
  /** Lokaler Eintrag der veranstaltenden Person auf dem eigenen Gerät – benötigt keinen Einladungscode. */
  ownerLocal?: boolean;
  /** Sprache der Fehler- und Hinweistexte (Standard: Deutsch). */
  locale?: Locale;
}

export function submitEntry(c: Competition, entries: readonly Entry[], draft: EntryDraft, now: Date, id: string, opts: SubmitOptions = {}): SubmitResult {
  const locale = opts.locale ?? 'de';
  const msg = COMPETITION_MESSAGES[locale];
  const errors: string[] = [];
  const warnings: string[] = [];
  const phase = competitionPhase(c, now);
  if (phase !== 'open') errors.push(msg.notOpen(phaseLabel(phase, locale)));
  if (!draft.consent) errors.push(msg.consentRequired);
  const pseudonym = draft.pseudonym.trim();
  if (pseudonym.length === 0 || pseudonym.length > 40) errors.push(msg.pseudonymRequired);
  const active = activeEntries(entries, c.id);
  // Vergleich sprachunabhängig (deutsche Regeln), damit die Eindeutigkeit nicht von der Oberflächensprache abhängt.
  if (active.some((e) => e.pseudonym.toLocaleLowerCase('de') === pseudonym.toLocaleLowerCase('de'))) {
    errors.push(msg.pseudonymTaken);
  }
  if (active.length >= c.participantLimit) errors.push(msg.limitReached);
  if (!opts.ownerLocal && !inviteValid(c, draft.inviteCode)) errors.push(msg.inviteInvalid);
  const unit = metricUnit(c.metric);
  const format = competitionFormat(c);
  if (!Number.isFinite(draft.value)) errors.push(msg.invalidValue);
  else if (unit !== 'custom' && c.metric.kind !== 'referenceDeviation' && !(draft.value > 0)) errors.push(msg.valueNotPositive);
  else if (c.metric.kind === 'referenceDeviation' && draft.value < 0) errors.push(msg.deviationNegative);
  else if (c.metric.kind === 'bodyHeight' && !bodyHeightPlausible(draft.value)) {
    errors.push(msg.bodyHeightRange(BODY_HEIGHT_RANGE_MM.min / 10, BODY_HEIGHT_RANGE_MM.max / 10));
  }
  // Zusatzangaben: nur, wenn der Wettbewerb sie benötigt, und nur mit ausdrücklicher Freigabe (keine stille Übernahme).
  const extras = requiredExtras(c);
  if (draft.bodyHeightMm !== undefined) {
    const label = msg.extra.bodyHeight;
    if (!extras.includes('bodyHeight')) errors.push(msg.extraNotNeeded(label));
    else if (!draft.bodyHeightConsent) errors.push(msg.extraConsentRequired(label));
    else if (!bodyHeightPlausible(draft.bodyHeightMm)) errors.push(msg.bodyHeightRange(BODY_HEIGHT_RANGE_MM.min / 10, BODY_HEIGHT_RANGE_MM.max / 10));
  }
  const team = draft.team?.trim();
  if (draft.team !== undefined) {
    const label = msg.extra.team;
    if (!extras.includes('team')) errors.push(msg.extraNotNeeded(label));
    else if (!draft.teamConsent) errors.push(msg.extraConsentRequired(label));
    else if (!team || team.length > 40) errors.push(msg.teamInvalid);
  }
  // Protokollprüfung nur für Messwerte am Penis (nicht für Körpergröße, freie Kriterien oder Tipps).
  if (c.metric.kind !== 'custom' && c.metric.kind !== 'bodyHeight' && format !== 'guess') {
    const diffs = compareProtocols({ ...c.protocol }, { ...draft.protocol }, locale);
    const mismatches = diffs.filter((d) => d.kind === 'mismatch' && d.field !== 'measuredBy');
    if (mismatches.length > 0) errors.push(msg.protocolMismatch(mismatches.map((d) => d.message).join('; ')));
    const uncertain = diffs.filter((d) => d.kind === 'uncertain' || d.field === 'measuredBy');
    if (uncertain.length > 0) warnings.push(msg.protocolNote(uncertain.map((d) => d.message).join('; ')));
  }
  if (errors.length > 0) return { ok: false, errors };
  const iso = now.toISOString();
  return {
    ok: true,
    warnings,
    entry: {
      id,
      competitionId: c.id,
      pseudonym,
      consentAt: iso,
      submittedValue: draft.value,
      provenance: draft.provenance,
      protocol: { ...draft.protocol },
      submittedAt: iso,
      ...(draft.inviteCode ? { inviteCode: draft.inviteCode.trim().toUpperCase() } : {}),
      ...(draft.bodyHeightMm !== undefined ? { bodyHeightMm: draft.bodyHeightMm } : {}),
      ...(team ? { team } : {}),
    },
  };
}

function bodyHeightPlausible(mm: number): boolean {
  return Number.isFinite(mm) && mm >= BODY_HEIGHT_RANGE_MM.min && mm <= BODY_HEIGHT_RANGE_MM.max;
}

/**
 * Schlüssel für die Team-Zuordnung: Leerraum zusammengefasst, Groß-/Kleinschreibung ignoriert
 * (deutsche Regeln, unabhängig von der Oberflächensprache).
 */
export function normalizeTeam(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('de');
}

export function withdrawEntry(e: Entry, now: Date): Entry {
  return e.withdrawnAt ? e : { ...e, withdrawnAt: now.toISOString() };
}

export function revokeInvite(c: Competition, code: string, now: Date): Competition {
  return {
    ...c,
    updatedAt: now.toISOString(),
    inviteCodes: c.inviteCodes.map((i) => (i.code === code && !i.revokedAt ? { ...i, revokedAt: now.toISOString() } : i)),
  };
}

export interface RankedEntry {
  rank: number;
  entry: Entry;
  /** Wert gilt als gleich mit mindestens einem anderen Eintrag. */
  tied: boolean;
  /** Gewerteter Wert (Rangliste: eingereichter Wert; Schätz-Duell: Abstand zum Zielwert). */
  score: number;
}

/**
 * Einträge, die in der Rangliste zählen: nicht zurückgezogen, im Zeitraum eingereicht und – sofern sie
 * über einen Einladungscode kamen – mit nicht widerrufenem Code. Einträge ohne Code sind lokale
 * Einträge der veranstaltenden Person (z. B. synthetische Testteilnehmende).
 */
export function rankableEntries(c: Competition, entries: readonly Entry[]): Entry[] {
  const start = Date.parse(c.startAt);
  const end = Date.parse(c.endAt);
  return activeEntries(entries, c.id).filter((e) => {
    const t = Date.parse(e.submittedAt);
    return t >= start && t < end && (!e.inviteCode || inviteValid(c, e.inviteCode));
  });
}

/** Was beim Ranking verglichen wird: Wert, Zeitpunkt (Gleichstandsregel) und stabile ID. */
export interface RankKey {
  score: number;
  time: number;
  id: string;
}

export type Direction = Competition['direction'];

/**
 * Generische, deterministische Rangfolge (auch für Teams und Klassen).
 * - `shared` (Standard): gleiche Werte → gleicher Rang, danach Lücke (1, 2, 2, 4).
 * - `dense`: gleiche Werte → gleicher Rang, ohne Lücke (1, 2, 2, 3).
 * - `earliestWins`: bei Gleichstand entscheidet der frühere Eintrag; nur bei identischem Zeitpunkt gleicher Rang.
 * Reihenfolge innerhalb eines Gleichstands: Zeitpunkt, dann ID (stabil). Werte, die sich um weniger als
 * `resolution` unterscheiden, gelten als gleich.
 */
export function rankItems<T>(items: readonly T[], key: (t: T) => RankKey, direction: Direction, tiePolicy: TiePolicy, resolution: number): { item: T; rank: number; tied: boolean; score: number }[] {
  const q = (v: number) => Math.round(v / resolution);
  const sign = direction === 'desc' ? -1 : 1;
  const list = items.map((item) => ({ item, k: key(item) }));
  list.sort((a, b) => {
    const dv = sign * (q(a.k.score) - q(b.k.score));
    if (dv !== 0) return dv;
    const dt = a.k.time - b.k.time;
    if (dt !== 0) return dt;
    return a.k.id < b.k.id ? -1 : a.k.id > b.k.id ? 1 : 0;
  });
  const out: { item: T; rank: number; tied: boolean; score: number }[] = [];
  let denseRank = 0;
  for (let i = 0; i < list.length; i++) {
    const e = list[i]!;
    const prev = list[i - 1];
    const next = list[i + 1];
    const sameValueAsPrev = prev !== undefined && q(prev.k.score) === q(e.k.score);
    const tiedValue = sameValueAsPrev || (next !== undefined && q(next.k.score) === q(e.k.score));
    if (!sameValueAsPrev) denseRank++;
    let rank: number;
    if (tiePolicy === 'shared') {
      rank = sameValueAsPrev ? out[i - 1]!.rank : i + 1;
    } else if (tiePolicy === 'dense') {
      rank = denseRank;
    } else {
      const sameTime = sameValueAsPrev && prev!.k.time === e.k.time;
      rank = sameTime ? out[i - 1]!.rank : i + 1;
    }
    out.push({ item: e.item, rank, tied: tiedValue, score: e.k.score });
  }
  return out;
}

/** Rangfolge von Einträgen nach einer Bewertungsfunktion (Gleichstandsregel und Auflösung des Wettbewerbs). */
export function rankByScore(c: Pick<Competition, 'metric' | 'tiePolicy'>, list: readonly Entry[], score: (e: Entry) => number, direction: Direction): RankedEntry[] {
  return rankItems(list, (e) => ({ score: score(e), time: Date.parse(e.submittedAt), id: e.id }), direction, c.tiePolicy, metricResolution(c.metric)).map((r) => ({
    rank: r.rank,
    entry: r.item,
    tied: r.tied,
    score: r.score,
  }));
}

/**
 * Deterministische Rangliste nach eingereichtem Wert und Ziel (`direction`), siehe `rankItems`.
 * Für Schätz-Duelle (Abstand zum Zielwert) `competitionRanking` aus `formats.ts` verwenden.
 */
export function computeRanking(c: Competition, entries: readonly Entry[]): RankedEntry[] {
  return rankByScore(c, rankableEntries(c, entries), (e) => e.submittedValue, c.direction);
}

// --- Dateiaustausch (ohne Server) -------------------------------------------------------------

/**
 * Austauschformate: Version 1 (ursprünglich) bleibt lesbar. Version 2 wird nur geschrieben, wenn eine Datei
 * Felder der neuen Formate enthält – ältere App-Versionen lehnen sie dann ausdrücklich ab, statt sie still
 * als einfache Rangliste zu deuten. Dateien ohne neue Felder bleiben Version 1.
 */
const FileVersionSchema = z.union([z.literal(1), z.literal(2)]);

export const CompetitionPackageSchema = z.object({
  format: z.literal('visu-competition'),
  formatVersion: FileVersionSchema,
  exportedAt: z.string(),
  competition: CompetitionSchema.omit({ inviteCodes: true, ownerId: true }),
  inviteCode: z.string().optional(),
});
export type CompetitionPackage = z.infer<typeof CompetitionPackageSchema>;

export const EntryFileSchema = z.object({
  format: z.literal('visu-entry'),
  formatVersion: FileVersionSchema,
  exportedAt: z.string(),
  entry: EntrySchema.omit({ withdrawnAt: true }),
});
export type EntryFile = z.infer<typeof EntryFileSchema>;

/**
 * Paket für Teilnehmende: ohne Besitzer-ID, ohne Liste aller Einladungscodes und – beim Schätz-Duell –
 * ohne Zielwert und Salz (nur die Verpflichtung).
 */
export function createCompetitionPackage(c: Competition, inviteCode: string | undefined, now: Date): CompetitionPackage {
  const { inviteCodes: _codes, ownerId: _owner, guess, ...rest } = c;
  const publicPart = guess ? { ...rest, guess: { algorithm: guess.algorithm, commitment: guess.commitment } } : rest;
  const v2 = c.format !== undefined || c.knockout !== undefined || guess !== undefined || c.heightClasses !== undefined || c.teams !== undefined || c.metric.kind === 'bodyHeight';
  return {
    format: 'visu-competition',
    formatVersion: v2 ? 2 : 1,
    exportedAt: now.toISOString(),
    competition: publicPart,
    ...(inviteCode ? { inviteCode } : {}),
  };
}

/**
 * Wettbewerb aus einem importierten Einladungspaket (Teilnehmenden-Seite). Eine etwa enthaltene
 * Auflösung eines Schätz-Duells wird nie übernommen – der Zielwert gilt nur nach Prüfung einer
 * Auflösungs-Datei gegen den Fingerabdruck.
 */
export function competitionFromPackage(pkg: CompetitionPackage, ownerId: string): Competition {
  const { guess, ...rest } = pkg.competition;
  return {
    ...rest,
    ...(guess ? { guess: { algorithm: guess.algorithm, commitment: guess.commitment } } : {}),
    ownerId,
    inviteCodes: pkg.inviteCode ? [{ code: pkg.inviteCode, createdAt: pkg.exportedAt }] : [],
  };
}

export function createEntryFile(entry: Entry, now: Date): EntryFile {
  const { withdrawnAt: _w, ...rest } = entry;
  const v2 = rest.bodyHeightMm !== undefined || rest.team !== undefined;
  return { format: 'visu-entry', formatVersion: v2 ? 2 : 1, exportedAt: now.toISOString(), entry: rest };
}

/** Prüft eine eingehende Teilnahme-Datei vollständig wie eine lokale Einreichung. */
export function acceptEntryFile(c: Competition, entries: readonly Entry[], file: unknown, now: Date, locale: Locale = 'de'): SubmitResult {
  const msg = COMPETITION_MESSAGES[locale];
  const parsed = EntryFileSchema.safeParse(file);
  if (!parsed.success) return { ok: false, errors: [msg.invalidEntryFile] };
  const e = parsed.data.entry;
  if (e.competitionId !== c.id) return { ok: false, errors: [msg.otherCompetition] };
  if (entries.some((x) => x.id === e.id)) return { ok: false, errors: [msg.alreadyImported] };
  const submittedAt = new Date(e.submittedAt);
  const res = submitEntry(
    c,
    entries,
    {
      pseudonym: e.pseudonym,
      value: e.submittedValue,
      protocol: e.protocol,
      provenance: e.provenance,
      consent: !!e.consentAt,
      ...(e.inviteCode ? { inviteCode: e.inviteCode } : {}),
      // Zusatzangaben stehen nur in der Datei, wenn sie beim Erstellen ausdrücklich freigegeben wurden.
      ...(e.bodyHeightMm !== undefined ? { bodyHeightMm: e.bodyHeightMm, bodyHeightConsent: true } : {}),
      ...(e.team !== undefined ? { team: e.team, teamConsent: true } : {}),
    },
    // Zeitpunkt der Einreichung zählt für den Zeitraum, nicht der Importzeitpunkt (der aber nicht davor liegen kann).
    submittedAt.getTime() <= now.getTime() ? submittedAt : now,
    e.id,
    { locale },
  );
  if (!res.ok) return res;
  return { ok: true, warnings: res.warnings, entry: { ...res.entry, consentAt: e.consentAt, submittedAt: e.submittedAt } };
}

// --- Synthetische Testteilnehmer -------------------------------------------------------------

/**
 * Synthetische Testteilnehmende (klar gekennzeichnet, per Seed reproduzierbar). Körpergrößen und Teams
 * sind gleichverteilte bzw. reihum vergebene Testwerte – ausdrücklich keine Statistik.
 */
export function generateSyntheticEntries(c: Competition, count: number, seed: number, now: Date, idFactory: () => string): Entry[] {
  const rng = mulberry32(seed);
  // Eigener Zufallsstrom für Zusatzangaben, damit bestehende Werte bei gleichem Seed unverändert bleiben.
  const rngExtra = mulberry32(seed ^ 0x5bd1e995);
  const extras = requiredExtras(c);
  const state = c.protocol.state;
  const lid = state === 'erect' ? 'veale2015-erect-length' : state === 'flaccid' ? 'veale2015-flaccid-length' : 'veale2015-stretched-length';
  const cid = state === 'erect' ? 'veale2015-erect-circumference' : 'veale2015-flaccid-circumference';
  const pop = simulatePopulation({ lengthDatasetId: lid, circumferenceDatasetId: cid, size: count, seed, correlation: 0 });
  const start = Date.parse(c.startAt);
  const end = Math.min(Date.parse(c.endAt), now.getTime());
  return pop.map((s, i) => {
    let value: number;
    switch (c.metric.kind) {
      case 'length':
        value = s.lengthMm;
        break;
      case 'circumference':
        value = s.circumferenceMm;
        break;
      case 'volume':
        value = (s.lengthMm * s.circumferenceMm * s.circumferenceMm) / (4 * Math.PI);
        break;
      case 'heightRatio':
        value = s.lengthMm / (1600 + rng() * 350);
        break;
      case 'referenceDeviation': {
        const d = datasetById(c.metric.datasetId);
        const v = d?.measure === 'circumference' ? s.circumferenceMm : s.lengthMm;
        value = Math.abs(v - (d?.distribution.meanMm ?? 0));
        break;
      }
      case 'custom':
        value = Math.round(rng() * 1000) / 10;
        break;
      case 'bodyHeight':
        value = 1600 + rng() * 350;
        break;
    }
    const t = start + Math.floor(rng() * Math.max(1, end - start));
    const iso = new Date(t).toISOString();
    const heightMm = Math.round(1600 + rngExtra() * 350);
    return {
      id: idFactory(),
      competitionId: c.id,
      pseudonym: `Synth-${String(i + 1).padStart(2, '0')}`,
      consentAt: iso,
      submittedValue: Math.round(value * 100) / 100,
      provenance: 'synthetic' as const,
      protocol: { ...c.protocol },
      submittedAt: iso,
      ...(extras.includes('bodyHeight') ? { bodyHeightMm: heightMm } : {}),
      ...(extras.includes('team') ? { team: `Synth-Team ${'ABC'[i % 3]}` } : {}),
    };
  });
}
