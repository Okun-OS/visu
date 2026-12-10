/**
 * Verifizierung von Messwerten durch die Moderation (ADR-0019): Einreichungen (nur Chiffretext), Fristen, bestätigte
 * Werte und deren Abgleich mit Modellkarten („verifiziert“-Kennzeichnung, Ranglistenfilter).
 */
import type { z } from 'zod';
import {
  rankingValueVerified,
  VERIFICATION_LIMITS,
  type Card,
  type MeasurementKindSchema,
  type RankingMetricSchema,
  type ValueVerificationDto,
  type VerificationProtocol,
  type VerificationSubmission,
} from '@/domain/online/contract';
import type { AppContext, Viewer } from '../context';
import { placeholders, type Db } from '../db/database';
import { ApiError } from '../http/errors';
import { isSuspended } from '../http/route';
import type { CardContent } from './cards';
import { isIntimateKind } from '@/domain/verification/types';

export type MeasurementKind = z.infer<typeof MeasurementKindSchema>;
export type RankingMetric = z.infer<typeof RankingMetricSchema>;

const DAY = 24 * 60 * 60 * 1000;
/** Metadaten abgeschlossener Einreichungen (ohne Foto) bleiben für die Einreichenden so lange sichtbar. */
export const DECIDED_RETENTION_DAYS = 90;

export interface SubmissionRow {
  id: string;
  owner_id: string;
  kind: MeasurementKind;
  value_mm: number;
  protocol: string | null;
  measurement: string | null;
  iv: string | null;
  ct: Uint8Array | null;
  status: VerificationSubmission['status'];
  reason: string | null;
  decided_by: string | null;
  decided_at: string | null;
  created_at: string;
  expires_at: string;
}

interface ValueRow {
  user_id: string;
  kind: MeasurementKind;
  value_mm: number;
  protocol: string | null;
  verified_by_pseudonym: string;
  verified_at: string;
}

export function submissionFromRow(r: SubmissionRow): VerificationSubmission {
  return {
    id: r.id,
    kind: r.kind,
    valueMm: r.value_mm,
    protocol: r.protocol ? (JSON.parse(r.protocol) as VerificationProtocol) : null,
    status: r.status,
    reason: r.reason,
    createdAt: r.created_at,
    expiresAt: r.expires_at,
    decidedAt: r.decided_at,
  };
}

function valueFromRow(r: ValueRow): ValueVerificationDto {
  return {
    kind: r.kind,
    evidence: 'verified',
    valueMm: r.value_mm,
    at: r.verified_at,
    by: r.verified_by_pseudonym,
    ...(r.protocol ? { protocol: JSON.parse(r.protocol) as VerificationProtocol } : {}),
  };
}

/** Foto, Messpunkte und verpackte Schlüssel einer Einreichung löschen und den Status setzen (nur aus `pending`). */
export function closeSubmission(app: AppContext, id: string, status: Exclude<VerificationSubmission['status'], 'pending'>, extra: { reason?: string | null; decidedBy?: string | null } = {}): boolean {
  return app.db.tx(() => {
    const n = app.db.run(
      `UPDATE verification_submissions SET status = ?, reason = ?, decided_by = ?, decided_at = ?, ct = NULL, iv = NULL, measurement = NULL
       WHERE id = ? AND status = 'pending'`,
      status,
      extra.reason ?? null,
      extra.decidedBy ?? null,
      app.now().toISOString(),
      id,
    );
    app.db.run('DELETE FROM verification_keys WHERE submission_id = ?', id);
    return n > 0;
  });
}

/**
 * Fristen: offene Einreichungen nach 14 Tagen → `expired` (Foto gelöscht); Metadaten abgeschlossener Einreichungen nach
 * 90 Tagen ganz entfernen. Läuft im stündlichen Aufräumen und vor jedem Zugriff auf die Warteschlange.
 */
export function expireSubmissions(app: AppContext): void {
  const now = app.now();
  const iso = now.toISOString();
  app.db.tx(() => {
    app.db.run(
      `UPDATE verification_submissions SET status = 'expired', decided_at = ?, ct = NULL, iv = NULL, measurement = NULL
       WHERE status = 'pending' AND expires_at <= ?`,
      iso,
      iso,
    );
    app.db.run("DELETE FROM verification_keys WHERE submission_id IN (SELECT id FROM verification_submissions WHERE status <> 'pending')");
    app.db.run("DELETE FROM verification_submissions WHERE status <> 'pending' AND decided_at <= ?", new Date(now.getTime() - DECIDED_RETENTION_DAYS * DAY).toISOString());
  });
}

export function newExpiry(now: Date): string {
  return new Date(now.getTime() + VERIFICATION_LIMITS.retentionDays * DAY).toISOString();
}

/** Funktion eingeschaltet? Sonst 403. */
export function requireEnabled(app: AppContext): void {
  if (!app.config.verificationEnabled) throw new ApiError('forbidden', 'Die Verifizierung ist auf diesem Server ausgeschaltet');
}

/** Echte Altersbestätigung (nie Selbstauskunft) – Pflicht für intime Maße (Einreichende und Prüfende). */
export function requireAgeVerified(viewer: Viewer): void {
  if (!viewer.ageVerified) throw new ApiError('age_verification_required', 'Dafür ist eine echte Altersbestätigung nötig (keine Selbstauskunft)');
}

/**
 * Altersanforderung je Art: Penismaße nur mit echter Altersbestätigung; Körpergröße (Foto in Kleidung) genügt die
 * Selbstauskunft, die jedes Konto bei der Registrierung abgegeben hat.
 */
export function requireAgeForKind(viewer: Viewer, kind: MeasurementKind): void {
  if (isIntimateKind(kind)) requireAgeVerified(viewer);
}

/** Konten, die Einreichungen dieser Art prüfen dürfen: Moderation/Admin, nicht gesperrt; bei intimen Maßen Alter bestätigt. */
export function eligibleModerators(app: AppContext, exceptId: string | null, kind: MeasurementKind): { id: string; public_key: string }[] {
  return app.db.all<{ id: string; public_key: string }>(
    `SELECT id, public_key FROM users
     WHERE role IN ('moderator', 'admin') ${isIntimateKind(kind) ? 'AND age_verified_at IS NOT NULL' : ''}
       AND (suspended_until IS NULL OR suspended_until <= ?) AND id <> ?
     ORDER BY created_at, id`,
    app.now().toISOString(),
    exceptId ?? '',
  );
}

/** Moderation/Admin und nicht gesperrt (Prüfen überhaupt). */
export function canModerate(app: AppContext, viewer: Viewer): boolean {
  return (viewer.role === 'moderator' || viewer.role === 'admin') && !isSuspended(viewer, app.now());
}

/** Darf diese Art prüfen: intime Maße nur mit echter Altersbestätigung. */
export function canReviewKind(app: AppContext, viewer: Viewer, kind: MeasurementKind): boolean {
  return canModerate(app, viewer) && (!isIntimateKind(kind) || !!viewer.ageVerified);
}

/** Bestätigte Werte je Konto (für Karten, Ranglisten, „Meine Verifizierungen“). */
export function valueVerifications(db: Db, userIds: string[]): Map<string, ValueVerificationDto[]> {
  const out = new Map<string, ValueVerificationDto[]>();
  const ids = [...new Set(userIds)];
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    const rows = db.all<ValueRow>(`SELECT * FROM value_verifications WHERE user_id IN (${placeholders(chunk.length)}) ORDER BY kind`, ...chunk);
    for (const r of rows) {
      const list = out.get(r.user_id) ?? [];
      list.push(valueFromRow(r));
      out.set(r.user_id, list);
    }
  }
  return out;
}

/** Gleicher Wert: Werte werden in mm mit höchstens 0,1 mm Auflösung geführt. */
function sameValue(a: number | undefined, b: number): boolean {
  return a !== undefined && Math.abs(a - b) < 0.05;
}

/**
 * Welche bestätigten Werte stimmen exakt mit der Karte überein? Penislänge: Länge + Zustand + Längenbezug;
 * Umfang: Umfang in Schaftmitte + Zustand; Körpergröße: Körpergröße.
 */
export function matchCard(content: CardContent, verified: ValueVerificationDto[]): ValueVerificationDto[] {
  const p = content.measurementProtocol;
  return verified.filter((v) => {
    switch (v.kind) {
      case 'bodyHeight':
        return sameValue(content.bodyParameters.heightMm, v.valueMm);
      case 'penisLength':
        return sameValue(content.measurements.lengthMm, v.valueMm) && v.protocol?.state === p.state && v.protocol.lengthReference === p.lengthReference;
      case 'penisGirth':
        return sameValue(content.measurements.circumferenceMidMm, v.valueMm) && v.protocol?.state === p.state;
    }
  });
}

/** Karten um `verifiedValues` ergänzen (eine Abfrage für alle Eigentümer). */
export function withVerifiedValues(app: AppContext, cards: Card[]): Card[] {
  const owners = cards.filter((c) => !c.owner.deleted).map((c) => c.owner.id);
  if (owners.length === 0) return cards;
  const map = valueVerifications(app.db, owners);
  return cards.map((c) => {
    const matched = matchCard(c.content, map.get(c.owner.id) ?? []);
    return matched.length > 0 ? { ...c, verifiedValues: matched } : c;
  });
}

/** Ranglistenwert durch bestätigte Werte gedeckt (Zuordnung im Vertrag, gleich für App und Server). */
export function rankingVerified(metric: RankingMetric, verifiedValues: ValueVerificationDto[] | undefined): boolean {
  return rankingValueVerified(metric, verifiedValues);
}

/** Einreichung laden (oder `undefined`). */
export function loadSubmission(db: Db, id: string): SubmissionRow | undefined {
  return db.get<SubmissionRow>('SELECT * FROM verification_submissions WHERE id = ?', id);
}

/** Datenexport: eigene Einreichungen (ohne Foto/Messpunkte) und bestätigte Werte. */
export function exportVerification(app: AppContext, userId: string): { submissions: VerificationSubmission[]; verified: ValueVerificationDto[] } {
  return {
    submissions: app.db.all<SubmissionRow>('SELECT * FROM verification_submissions WHERE owner_id = ? ORDER BY created_at', userId).map(submissionFromRow),
    verified: valueVerifications(app.db, [userId]).get(userId) ?? [],
  };
}
