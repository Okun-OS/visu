/**
 * Lokale Wettbewerbs-Engine (ADR-0009).
 *
 * Grundsätze: freiwillig, nur Erwachsene, Pseudonyme, Einwilligung je Eintrag, jederzeitiger Rückzug,
 * Selbstauskünfte sind ausdrücklich unverifiziert, Ranglisten deterministisch und sachlich.
 */
import { z } from 'zod';
import { compareProtocols } from '../comparison/comparison';
import type { Locale } from '../i18n/locale';
import { CircumferencePositionSchema, MeasurementProtocolSchema, type MeasurementProtocol, type ProfileContent } from '../measurement/schema';
import type { ModelMetrics } from '../model/metrics';
import { heightRatio } from '../model/metrics';
import { datasetById, datasetLabel } from '../statistics/datasets';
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
]);
export type CompetitionMetric = z.infer<typeof CompetitionMetricSchema>;

export const TiePolicySchema = z.enum(['shared', 'dense', 'earliestWins']);
export type TiePolicy = z.infer<typeof TiePolicySchema>;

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
});
export type Competition = z.infer<typeof CompetitionSchema>;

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
  return errors;
}

export interface EntryDraft {
  pseudonym: string;
  value: number;
  protocol: Omit<MeasurementProtocol, 'notes'>;
  provenance: Entry['provenance'];
  consent: boolean;
  inviteCode?: string;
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
  if (!Number.isFinite(draft.value)) errors.push(msg.invalidValue);
  else if (unit !== 'custom' && c.metric.kind !== 'referenceDeviation' && !(draft.value > 0)) errors.push(msg.valueNotPositive);
  else if (c.metric.kind === 'referenceDeviation' && draft.value < 0) errors.push(msg.deviationNegative);
  if (c.metric.kind !== 'custom') {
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
    },
  };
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

/**
 * Deterministische Rangliste.
 * - `shared` (Standard): gleiche Werte → gleicher Rang, danach Lücke (1, 2, 2, 4).
 * - `dense`: gleiche Werte → gleicher Rang, ohne Lücke (1, 2, 2, 3).
 * - `earliestWins`: bei Gleichstand entscheidet der frühere Eintrag; nur bei identischem Zeitpunkt gleicher Rang.
 * Reihenfolge innerhalb eines Gleichstands: Einreichungszeit, dann ID (stabil).
 */
export function computeRanking(c: Competition, entries: readonly Entry[]): RankedEntry[] {
  const res = metricResolution(c.metric);
  const q = (v: number) => Math.round(v / res);
  const sign = c.direction === 'desc' ? -1 : 1;
  const list = rankableEntries(c, entries).sort((a, b) => {
    const dv = sign * (q(a.submittedValue) - q(b.submittedValue));
    if (dv !== 0) return dv;
    const dt = Date.parse(a.submittedAt) - Date.parse(b.submittedAt);
    if (dt !== 0) return dt;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  const out: RankedEntry[] = [];
  let denseRank = 0;
  for (let i = 0; i < list.length; i++) {
    const e = list[i]!;
    const prev = list[i - 1];
    const sameValueAsPrev = prev !== undefined && q(prev.submittedValue) === q(e.submittedValue);
    const tiedValue = sameValueAsPrev || (list[i + 1] !== undefined && q(list[i + 1]!.submittedValue) === q(e.submittedValue));
    if (!sameValueAsPrev) denseRank++;
    let rank: number;
    if (c.tiePolicy === 'shared') {
      rank = sameValueAsPrev ? out[i - 1]!.rank : i + 1;
    } else if (c.tiePolicy === 'dense') {
      rank = denseRank;
    } else {
      const sameTime = sameValueAsPrev && Date.parse(prev!.submittedAt) === Date.parse(e.submittedAt);
      rank = sameTime ? out[i - 1]!.rank : i + 1;
    }
    out.push({ rank, entry: e, tied: tiedValue });
  }
  return out;
}

// --- Dateiaustausch (ohne Server) -------------------------------------------------------------

export const CompetitionPackageSchema = z.object({
  format: z.literal('visu-competition'),
  formatVersion: z.literal(1),
  exportedAt: z.string(),
  competition: CompetitionSchema.omit({ inviteCodes: true, ownerId: true }),
  inviteCode: z.string().optional(),
});
export type CompetitionPackage = z.infer<typeof CompetitionPackageSchema>;

export const EntryFileSchema = z.object({
  format: z.literal('visu-entry'),
  formatVersion: z.literal(1),
  exportedAt: z.string(),
  entry: EntrySchema.omit({ withdrawnAt: true }),
});
export type EntryFile = z.infer<typeof EntryFileSchema>;

/** Paket für Teilnehmende: ohne Besitzer-ID und ohne Liste aller Einladungscodes. */
export function createCompetitionPackage(c: Competition, inviteCode: string | undefined, now: Date): CompetitionPackage {
  const { inviteCodes: _codes, ownerId: _owner, ...publicPart } = c;
  return {
    format: 'visu-competition',
    formatVersion: 1,
    exportedAt: now.toISOString(),
    competition: publicPart,
    ...(inviteCode ? { inviteCode } : {}),
  };
}

export function createEntryFile(entry: Entry, now: Date): EntryFile {
  const { withdrawnAt: _w, ...rest } = entry;
  return { format: 'visu-entry', formatVersion: 1, exportedAt: now.toISOString(), entry: rest };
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

export function generateSyntheticEntries(c: Competition, count: number, seed: number, now: Date, idFactory: () => string): Entry[] {
  const rng = mulberry32(seed);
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
    }
    const t = start + Math.floor(rng() * Math.max(1, end - start));
    const iso = new Date(t).toISOString();
    return {
      id: idFactory(),
      competitionId: c.id,
      pseudonym: `Synth-${String(i + 1).padStart(2, '0')}`,
      consentAt: iso,
      submittedValue: Math.round(value * 100) / 100,
      provenance: 'synthetic' as const,
      protocol: { ...c.protocol },
      submittedAt: iso,
    };
  });
}
