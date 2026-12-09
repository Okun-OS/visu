/**
 * Online-Wettbewerbe: Abbildung auf die lokale Wettbewerbs-Engine (`domain/competition`) für Prüfung, Rangliste und
 * K.-o.-Baum. Werte sind Selbstauskünfte und werden immer als „unverifiziert“ ausgewiesen.
 */
import type { z } from 'zod';
import { computeBracket } from '@/domain/competition/bracket';
import {
  BODY_HEIGHT_RANGE_MM,
  competitionPhase,
  type Competition,
  type CompetitionMetric,
  type Entry,
} from '@/domain/competition/competition';
import { competitionRanking } from '@/domain/competition/formats';
import { CIRCUMFERENCE_RANGES, LENGTH_RANGES } from '@/domain/measurement/ranges';
import type { PenileState } from '@/domain/measurement/schema';
import type { OnlineBracketSchema, OnlineCompetitionSchema, OnlineEntrySchema, OnlineRankingRowSchema } from '@/domain/online/contract';
import type { AppContext, Viewer } from '../context';
import type { Row } from '../db/database';
import { isModerator } from '../http/route';
import { membership } from './groups';
import { summaryFrom, userCols } from './users';

export type OnlineCompetition = z.infer<typeof OnlineCompetitionSchema>;
export type OnlineEntry = z.infer<typeof OnlineEntrySchema>;
type Protocol = OnlineCompetition['protocol'];

export interface CompetitionRow {
  id: string;
  owner_id: string;
  group_id: string | null;
  title: string;
  description: string;
  metric: string;
  direction: 'desc' | 'asc';
  format: OnlineCompetition['format'];
  tie_policy: OnlineCompetition['tiePolicy'];
  protocol: string;
  visibility: 'public' | 'group' | 'invite';
  participant_limit: number;
  start_at: string;
  end_at: string;
  closed_at: string | null;
  hidden: number;
  created_at: string;
  updated_at: string;
}

export interface EntryRow {
  id: string;
  competition_id: string;
  user_id: string;
  value: number;
  protocol: string;
  invite_code: string | null;
  consent_at: string;
  submitted_at: string;
  withdrawn_at: string | null;
}

export const COMPETITION_SELECT = `SELECT c.*, ${userCols('u', 'o_')} FROM competitions c JOIN users u ON u.id = c.owner_id`;
export const ENTRY_SELECT = `SELECT e.*, ${userCols('u', 'u_')} FROM competition_entries e JOIN users u ON u.id = e.user_id`;

export function loadCompetition(app: AppContext, id: string): (CompetitionRow & Row) | undefined {
  return app.db.get<CompetitionRow & Row>(`${COMPETITION_SELECT} WHERE c.id = ?`, id);
}

/** Domänenobjekt; den Zugang (Sichtbarkeit, Codes) prüft der Server selbst, daher `visibility: 'private'`. */
export function toDomainCompetition(r: CompetitionRow): Competition {
  // Vorzeitig geschlossen: Einträge bis einschließlich zum Schließzeitpunkt zählen (Domäne: Ende exklusiv).
  const closedEnd = r.closed_at ? new Date(Date.parse(r.closed_at) + 1).toISOString() : null;
  const endAt = closedEnd && closedEnd < r.end_at ? closedEnd : r.end_at;
  return {
    id: r.id,
    schemaVersion: 1,
    ownerId: r.owner_id,
    title: r.title,
    description: r.description,
    metric: JSON.parse(r.metric) as CompetitionMetric,
    direction: r.direction,
    protocol: JSON.parse(r.protocol) as Protocol,
    visibility: 'private',
    participantLimit: r.participant_limit,
    startAt: r.start_at,
    endAt,
    tiePolicy: r.tie_policy,
    inviteCodes: [],
    status: 'active',
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    format: r.format,
  };
}

export function toDomainEntry(r: EntryRow & Row): Entry {
  return {
    id: r.id,
    competitionId: r.competition_id,
    pseudonym: String(r.u_pseudonym ?? r.user_id),
    consentAt: r.consent_at,
    submittedValue: r.value,
    provenance: 'selfReported',
    protocol: JSON.parse(r.protocol) as Protocol,
    submittedAt: r.submitted_at,
    ...(r.withdrawn_at ? { withdrawnAt: r.withdrawn_at } : {}),
  };
}

export function phaseOf(r: CompetitionRow, now: Date): OnlineCompetition['phase'] {
  if (r.closed_at) return 'closed';
  const p = competitionPhase(toDomainCompetition(r), now);
  return p === 'scheduled' ? 'scheduled' : p === 'open' ? 'open' : 'closed';
}

export function entryFromRow(r: EntryRow & Row, now: Date): OnlineEntry {
  return {
    id: r.id,
    competitionId: r.competition_id,
    user: summaryFrom(r, 'u_', now),
    value: r.value,
    protocol: JSON.parse(r.protocol) as Protocol,
    submittedAt: r.submitted_at,
    withdrawnAt: r.withdrawn_at,
    verification: 'unverified',
  };
}

export function activeEntries(app: AppContext, competitionId: string): (EntryRow & Row)[] {
  return app.db.all<EntryRow & Row>(`${ENTRY_SELECT} WHERE e.competition_id = ? AND e.withdrawn_at IS NULL ORDER BY e.submitted_at, e.id`, competitionId);
}

export function competitionFromRow(app: AppContext, viewer: Viewer | null, r: CompetitionRow & Row): OnlineCompetition {
  const now = app.now();
  const db = app.db;
  const count = db.get<{ n: number }>('SELECT COUNT(*) AS n FROM competition_entries WHERE competition_id = ? AND withdrawn_at IS NULL', r.id)!.n;
  const mine = viewer ? db.get<EntryRow & Row>(`${ENTRY_SELECT} WHERE e.competition_id = ? AND e.user_id = ? AND e.withdrawn_at IS NULL`, r.id, viewer.id) : undefined;
  const isOrganizer = viewer?.id === r.owner_id;
  const codes =
    isOrganizer && r.visibility === 'invite'
      ? db
          .all<{ code: string; created_at: string; revoked_at: string | null }>('SELECT code, created_at, revoked_at FROM competition_invites WHERE competition_id = ? ORDER BY created_at, code', r.id)
          .map((c) => ({ code: c.code, createdAt: c.created_at, revokedAt: c.revoked_at }))
      : null;
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    metric: JSON.parse(r.metric) as CompetitionMetric,
    direction: r.direction,
    format: r.format,
    tiePolicy: r.tie_policy,
    protocol: JSON.parse(r.protocol) as Protocol,
    visibility: r.visibility,
    groupId: r.group_id,
    participantLimit: r.participant_limit,
    startAt: r.start_at,
    endAt: r.end_at,
    organizer: summaryFrom(r, 'o_', now),
    phase: phaseOf(r, now),
    closedAt: r.closed_at,
    entryCount: count,
    myEntry: mine ? entryFromRow(mine, now) : null,
    inviteCodes: codes,
    hidden: r.hidden === 1,
    createdAt: r.created_at,
  };
}

/** Rangliste und (bei K.-o.) Turnierbaum mit der Domänen-Engine. */
export function standings(
  app: AppContext,
  r: CompetitionRow,
): { ranking: z.infer<typeof OnlineRankingRowSchema>[]; bracket: z.infer<typeof OnlineBracketSchema> | null } {
  const now = app.now();
  const rows = activeEntries(app, r.id);
  const byId = new Map(rows.map((e) => [e.id, e]));
  const c = toDomainCompetition(r);
  const entries = rows.map(toDomainEntry);
  const ranked = competitionRanking(c, entries, now) ?? [];
  const ranking = ranked.map((x) => ({ rank: x.rank, tied: x.tied, entry: entryFromRow(byId.get(x.entry.id)!, now) }));
  if (r.format !== 'knockout') return { ranking, bracket: null };
  const b = computeBracket(c, entries);
  return {
    ranking,
    bracket: {
      size: b.size,
      seeds: b.seeds.map((s) => ({ entryId: s.entry.id, seed: s.seed })),
      rounds: b.rounds.map((duels) =>
        duels.map((d) => ({ round: d.round, index: d.index, a: d.a?.entry.id ?? null, b: d.b?.entry.id ?? null, winner: d.winner?.entry.id ?? null, bye: d.bye, tie: d.tie })),
      ),
      winner: b.winner?.entry.id ?? null,
    },
  };
}

/** Wer darf den Wettbewerb sehen? Veranstaltende, Teilnehmende, Moderation; sonst nach Sichtbarkeit. */
export function canSeeCompetition(app: AppContext, viewer: Viewer | null, r: CompetitionRow, inviteCode?: string): boolean {
  if (isModerator(viewer)) return true;
  if (r.hidden === 1) return viewer?.id === r.owner_id;
  if (viewer && (viewer.id === r.owner_id || app.db.get('SELECT 1 AS x FROM competition_entries WHERE competition_id = ? AND user_id = ?', r.id, viewer.id))) return true;
  switch (r.visibility) {
    case 'public':
      return true;
    case 'group':
      return !!viewer && !!r.group_id && membership(app.db, r.group_id, viewer.id) !== null;
    case 'invite':
      return !!inviteCode && validInvite(app, r.id, inviteCode);
  }
}

export function validInvite(app: AppContext, competitionId: string, code: string): boolean {
  return !!app.db.get('SELECT 1 AS x FROM competition_invites WHERE competition_id = ? AND code = ? AND revoked_at IS NULL', competitionId, code.trim().toUpperCase());
}

/**
 * Wertebereich je Metrik aus den harten Grenzen der Profilprüfung (`domain/measurement/ranges`). Die Domäne prüft
 * zusätzlich Vorzeichen und Körpergröße (`submitEntry`). Rückgabe: Fehlermeldung oder `null`.
 */
export function entryValueProblem(metric: CompetitionMetric, state: PenileState, value: number): string | null {
  const L = LENGTH_RANGES[state].hard;
  const C = CIRCUMFERENCE_RANGES[state].hard;
  const within = (min: number, max: number, inclusiveMin = true) => (inclusiveMin ? value >= min : value > min) && value <= max;
  switch (metric.kind) {
    case 'length':
      return within(L.min, L.max) ? null : `Länge außerhalb des zulässigen Bereichs (${L.min}–${L.max} mm)`;
    case 'circumference':
      return within(C.min, C.max) ? null : `Umfang außerhalb des zulässigen Bereichs (${C.min}–${C.max} mm)`;
    case 'volume': {
      const max = (L.max * C.max * C.max) / (4 * Math.PI);
      return within(0, max, false) ? null : 'Volumen außerhalb des zulässigen Bereichs';
    }
    case 'heightRatio':
      return within(0, L.max / BODY_HEIGHT_RANGE_MM.min, false) ? null : 'Verhältnis außerhalb des zulässigen Bereichs';
    case 'referenceDeviation':
      return within(0, L.max) ? null : 'Abweichung außerhalb des zulässigen Bereichs';
    case 'bodyHeight':
      return null;
    case 'custom':
      return Math.abs(value) <= 1e9 ? null : 'Wert außerhalb des zulässigen Bereichs';
  }
}
