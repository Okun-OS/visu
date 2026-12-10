/**
 * Verifizierung von Messwerten (ADR-0019, `VISU_VERIFICATION=1`).
 *
 * - Penisfotos nur mit echter Altersbestätigung (Körpergröße und Umrissbilder der Penislänge mit der Selbstauskunft);
 *   Foto bzw. Umriss ist im Browser Ende-zu-Ende für alle prüfberechtigten Moderationskonten verschlüsselt (der Server
 *   sieht nur Chiffretext und verpackte Schlüssel – er kann nicht prüfen, ob ein „Umriss“ wirklich einer ist; das tut
 *   der Browser der Moderation vor der Anzeige).
 * - Prüfen nur Moderation/Admin (Penisfotos nur mit echter Altersbestätigung), nie die eigene Einreichung, nur wenn für
 *   sie verschlüsselt.
 * - Jede Entscheidung (und Rückzug, Ablauf nach 14 Tagen) löscht Foto, Messpunkte und Schlüssel sofort.
 * - Verdacht auf Minderjährige: Konto dauerhaft gesperrt, Sitzungen beendet, Inhalte gelöscht, Audit-Eintrag.
 * - Keine Messwerte im Audit-Log oder in Protokollen.
 */
import { z } from 'zod';
import {
  PAGE_SIZE,
  PageQuerySchema,
  VERIFICATION_LIMITS,
  VerificationDecisionSchema,
  VerificationSubmitSchema,
  type ModVerificationItem,
  ModeratorKeysQuerySchema,
} from '@/domain/online/contract';
import { supportsSilhouette } from '@/domain/verification/types';
import type { AppContext, Viewer } from '../context';
import type { Row } from '../db/database';
import { ApiError, badRequest, conflict, forbidden, notFound } from '../http/errors';
import type { Router } from '../http/route';
import { newId } from '../security/crypto';
import { endOtherSessions } from '../security/session';
import { PERMANENT_SUSPENSION } from '../services/account';
import { audit, notify } from '../services/notify';
import { summaryFrom, userCols } from '../services/users';
import {
  canModerate,
  canReviewKind,
  closeSubmission,
  eligibleModerators,
  expireSubmissions,
  loadSubmission,
  newExpiry,
  requireAgeForKind,
  reviewableWithoutAgeSql,
  requireEnabled,
  submissionFromRow,
  valueVerifications,
  type SubmissionRow,
} from '../services/verification';

const IdParams = z.object({ id: z.string().min(1).max(64) });
const HOUR = 60 * 60_000;
/** Body-Grenze: Chiffretext (base64) + Schlüssel + Messung. */
const SUBMIT_BODY_LIMIT = Math.ceil(((VERIFICATION_LIMITS.maxImageBytes + 16) * 4) / 3) + 128 * 1024;

function decodeB64(s: string): Buffer {
  return Buffer.from(s, 'base64url');
}

function requireReviewer(app: AppContext, me: Viewer): void {
  requireEnabled(app);
  if (!canModerate(app, me)) throw forbidden('Prüfen dürfen nur nicht gesperrte Moderationskonten');
}

type QueueRow = SubmissionRow & Row & { has_key: number };

function queueItem(r: QueueRow, now: Date): ModVerificationItem {
  return {
    id: r.id,
    owner: summaryFrom(r, 'o_', now),
    kind: r.kind,
    valueMm: r.value_mm,
    protocol: r.protocol ? JSON.parse(r.protocol) : null,
    measurement: JSON.parse(r.measurement ?? '{}'),
    createdAt: r.created_at,
    expiresAt: r.expires_at,
    canDecrypt: r.has_key === 1,
    evidence: r.evidence ?? 'photo',
  };
}

/** Offene Einreichung für die Prüfung laden: nie die eigene (→ 404). */
function pendingForReview(app: AppContext, me: Viewer, id: string): QueueRow {
  const row = app.db.get<QueueRow>(
    `SELECT s.*, ${userCols('u', 'o_')}, EXISTS (SELECT 1 FROM verification_keys k WHERE k.submission_id = s.id AND k.moderator_id = ?) AS has_key
     FROM verification_submissions s JOIN users u ON u.id = s.owner_id WHERE s.id = ?`,
    me.id,
    id,
  );
  if (!row || row.owner_id === me.id) throw notFound('Einreichung nicht gefunden');
  if (row.status !== 'pending') throw conflict('Einreichung ist bereits abgeschlossen');
  // Penisfotos prüfen nur Moderationskonten mit echter Altersbestätigung (Umrisse und Körpergröße alle)
  if (!canReviewKind(app, me, row.kind, row.evidence)) throw new ApiError('age_verification_required', 'Dafür ist eine echte Altersbestätigung nötig (keine Selbstauskunft)');
  return row;
}

/**
 * Verdacht auf Minderjährige: Konto dauerhaft sperren, Sitzungen und laufende Altersprüfungen beenden, Altersbestätigung
 * entziehen, Einreichungen (samt Fotos), bestätigte Werte, Modellkarten, Wettbewerbseinträge und den Datentresor löschen.
 * Nichts davon wird aufbewahrt (Verfahren: docs/online/betrieb.md).
 */
function handleMinorSuspicion(app: AppContext, actor: Viewer, ownerId: string, submissionId: string, note: string): void {
  app.db.tx(() => {
    app.db.run('DELETE FROM verification_submissions WHERE owner_id = ?', ownerId);
    app.db.run('DELETE FROM value_verifications WHERE user_id = ?', ownerId);
    app.db.run('DELETE FROM cards WHERE owner_id = ?', ownerId);
    app.db.run('DELETE FROM competition_entries WHERE user_id = ?', ownerId);
    app.db.run('DELETE FROM age_flows WHERE user_id = ?', ownerId);
    // ADR-0020: auch der verschlüsselte Datentresor (das Konto ist dauerhaft gesperrt und kann ihn nicht neu anlegen)
    app.db.run('DELETE FROM vaults WHERE user_id = ?', ownerId);
    app.db.run('UPDATE users SET suspended_until = ?, age_verified_at = NULL, age_method = NULL WHERE id = ?', PERMANENT_SUSPENSION, ownerId);
    endOtherSessions(app, ownerId, null);
    audit(app, actor.id, 'verification.minorSuspicion', `user:${ownerId}`, `Einreichung ${submissionId}: Konto gesperrt, Inhalte gelöscht${note ? ` – ${note}` : ''}`);
  });
}

export function verificationRoutes(route: Router, app: AppContext): void {
  route({
    method: 'GET',
    path: '/verification/moderator-keys',
    auth: 'user',
    query: ModeratorKeysQuerySchema,
    handler: ({ me, query }) => {
      requireEnabled(app);
      // Ohne Angabe streng (wie Penisfotos) – ältere App-Versionen fragen ohne Art bzw. Nachweis
      const kind = query.kind ?? 'penisLength';
      const evidence = query.evidence ?? 'photo';
      if (evidence === 'silhouette' && !supportsSilhouette(kind)) throw badRequest('Umrisse gibt es nur für die Penislänge');
      requireAgeForKind(me, kind, evidence);
      return { items: eligibleModerators(app, me.id, kind, evidence).map((m) => ({ moderatorId: m.id, publicKey: JSON.parse(m.public_key) })) };
    },
  });

  route({
    method: 'GET',
    path: '/verification/mine',
    auth: 'user',
    ageExempt: true,
    handler: ({ me }) => {
      expireSubmissions(app);
      const submissions = app.db.all<SubmissionRow>('SELECT * FROM verification_submissions WHERE owner_id = ? ORDER BY created_at DESC LIMIT 50', me.id).map(submissionFromRow);
      return { enabled: app.config.verificationEnabled, submissions, verified: valueVerifications(app.db, [me.id]).get(me.id) ?? [] };
    },
  });

  route({
    method: 'POST',
    path: '/verification/submissions',
    auth: 'user',
    write: true,
    status: 201,
    body: VerificationSubmitSchema,
    bodyLimit: SUBMIT_BODY_LIMIT,
    rateLimit: { max: app.config.rateLimits.verifications, timeWindow: HOUR },
    handler: ({ me, body, now }) => {
      requireEnabled(app);
      requireAgeForKind(me, body.measurement.kind, body.evidence);
      expireSubmissions(app);
      const pending = app.db.get<{ n: number }>("SELECT COUNT(*) AS n FROM verification_submissions WHERE owner_id = ? AND status = 'pending'", me.id)!.n;
      if (pending >= VERIFICATION_LIMITS.maxPending) throw new ApiError('limit_reached', `Höchstens ${VERIFICATION_LIMITS.maxPending} offene Einreichungen`);
      const { measurement, protocol, envelope, evidence } = body;
      if (measurement.kind === 'penisGirth' && protocol && protocol.lengthReference !== 'unknown') {
        // Längenbezug ist beim Umfang bedeutungslos – vereinheitlichen, damit der Abgleich eindeutig bleibt
        protocol.lengthReference = 'unknown';
      }
      const ct = decodeB64(envelope.ct);
      if (ct.length > VERIFICATION_LIMITS.maxImageBytes + 16) throw new ApiError('payload_too_large', 'Foto zu groß');
      if (ct.length < 16 + 100) throw badRequest('Chiffretext zu kurz');
      if (decodeB64(envelope.iv).length !== 12) throw badRequest('IV muss 12 Byte lang sein');
      // Empfänger: genau die aktuell prüfberechtigten Moderationskonten (ohne das eigene) – nicht frei wählbar
      const eligible = new Set(eligibleModerators(app, me.id, measurement.kind, evidence).map((m) => m.id));
      if (eligible.size === 0) throw conflict('Derzeit kann niemand aus der Moderation prüfen – bitte später erneut versuchen');
      const recipients = envelope.keys.map((k) => k.moderatorId);
      if (new Set(recipients).size !== recipients.length) throw badRequest('Empfänger doppelt');
      if (recipients.length !== eligible.size || recipients.some((r) => !eligible.has(r))) {
        throw conflict('Die Moderationsschlüssel haben sich geändert – bitte erneut einreichen');
      }
      for (const k of envelope.keys) if (decodeB64(k.iv).length !== 12 || decodeB64(k.wrapped).length !== 48) throw badRequest('Verpackter Schlüssel ungültig');
      const id = newId();
      app.db.tx(() => {
        app.db.run(
          `INSERT INTO verification_submissions (id, owner_id, kind, value_mm, protocol, measurement, iv, ct, status, created_at, expires_at, evidence)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
          id,
          me.id,
          measurement.kind,
          measurement.valueMm,
          protocol ? JSON.stringify(protocol) : null,
          JSON.stringify(measurement),
          envelope.iv,
          ct,
          now.toISOString(),
          newExpiry(now),
          evidence,
        );
        for (const k of envelope.keys) {
          app.db.run('INSERT INTO verification_keys (submission_id, moderator_id, epk, iv, wrapped) VALUES (?, ?, ?, ?, ?)', id, k.moderatorId, JSON.stringify(k.epk), k.iv, k.wrapped);
        }
      });
      // Nur ein Ereignis an die Moderation (keine gespeicherte Benachrichtigung, keine Werte)
      for (const m of eligible) app.bus.publish(m, { type: 'notification', kind: 'moderation', ref: `verification:${id}` });
      return submissionFromRow(loadSubmission(app.db, id)!);
    },
  });

  route({
    method: 'DELETE',
    path: '/verification/submissions/:id',
    auth: 'user',
    ageExempt: true,
    params: IdParams,
    handler: ({ me, params }) => {
      const row = loadSubmission(app.db, params.id);
      if (!row || row.owner_id !== me.id) throw notFound('Einreichung nicht gefunden');
      if (row.status !== 'pending' || !closeSubmission(app, row.id, 'withdrawn')) throw conflict('Einreichung ist bereits abgeschlossen');
      return submissionFromRow(loadSubmission(app.db, row.id)!);
    },
  });

  route({
    method: 'GET',
    path: '/mod/verification',
    auth: 'moderator',
    query: PageQuerySchema,
    handler: ({ me, query, now }) => {
      requireReviewer(app, me);
      expireSubmissions(app);
      // Ohne echte Altersbestätigung sieht die Moderation nur Körpergrößen- und Umriss-Einreichungen (keine Penisfotos)
      const kinds = me.ageVerified ? '' : `AND ${reviewableWithoutAgeSql()}`;
      const total = app.db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM verification_submissions s WHERE s.status = 'pending' AND s.owner_id <> ? ${kinds}`, me.id)!.n;
      const rows = app.db.all<QueueRow>(
        `SELECT s.id, s.owner_id, s.kind, s.value_mm, s.protocol, s.measurement, s.status, s.created_at, s.expires_at, s.evidence, ${userCols('u', 'o_')},
           EXISTS (SELECT 1 FROM verification_keys k WHERE k.submission_id = s.id AND k.moderator_id = ?) AS has_key
         FROM verification_submissions s JOIN users u ON u.id = s.owner_id
         WHERE s.status = 'pending' AND s.owner_id <> ? ${kinds} ORDER BY s.created_at, s.id LIMIT ? OFFSET ?`,
        me.id,
        me.id,
        PAGE_SIZE,
        (query.page - 1) * PAGE_SIZE,
      );
      return { items: rows.map((r) => queueItem(r, now)), page: query.page, pageSize: PAGE_SIZE, total };
    },
  });

  route({
    method: 'GET',
    path: '/mod/verification/:id',
    auth: 'moderator',
    params: IdParams,
    handler: ({ me, params, now }) => {
      requireReviewer(app, me);
      expireSubmissions(app);
      const row = pendingForReview(app, me, params.id);
      const key = app.db.get<{ epk: string; iv: string; wrapped: string }>('SELECT epk, iv, wrapped FROM verification_keys WHERE submission_id = ? AND moderator_id = ?', row.id, me.id);
      if (!key || !row.ct || !row.iv) throw forbidden('Diese Einreichung ist nicht für dich verschlüsselt');
      // Nachvollziehbarkeit: wer welches Foto bzw. welchen Umriss geöffnet hat (ohne Inhalte oder Werte)
      audit(app, me.id, 'verification.view', `verification:${row.id}`, row.evidence === 'silhouette' ? 'Umriss' : '');
      return {
        ...queueItem(row, now),
        envelope: { v: 1 as const, iv: row.iv, ct: Buffer.from(row.ct).toString('base64url'), key: { moderatorId: me.id, epk: JSON.parse(key.epk), iv: key.iv, wrapped: key.wrapped } },
      };
    },
  });

  route({
    method: 'POST',
    path: '/mod/verification/:id',
    auth: 'moderator',
    write: true,
    params: IdParams,
    body: VerificationDecisionSchema,
    handler: ({ me, params, body, now }) => {
      requireReviewer(app, me);
      expireSubmissions(app);
      const row = pendingForReview(app, me, params.id);
      // Entscheiden nur, wer das Foto entschlüsseln konnte
      if (row.has_key !== 1) throw forbidden('Diese Einreichung ist nicht für dich verschlüsselt');
      if (body.decision === 'minor') {
        if (row.o_role !== 'user' && me.role !== 'admin') throw forbidden('Moderations- und Admin-Konten kann nur die Administration sperren');
        handleMinorSuspicion(app, me, row.owner_id, row.id, body.reason);
        return { id: row.id, status: 'rejected' as const };
      }
      const status = body.decision === 'approve' ? ('approved' as const) : ('rejected' as const);
      app.db.tx(() => {
        if (!closeSubmission(app, row.id, status, { reason: status === 'rejected' ? body.reason : null, decidedBy: me.id })) throw conflict('Einreichung ist bereits abgeschlossen');
        if (status === 'approved') {
          // Je Konto und Art gilt der zuletzt bestätigte Wert
          app.db.run(
            `INSERT INTO value_verifications (user_id, kind, value_mm, protocol, submission_id, verified_by, verified_by_pseudonym, verified_at, evidence)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(user_id, kind) DO UPDATE SET value_mm = excluded.value_mm, protocol = excluded.protocol, submission_id = excluded.submission_id,
               verified_by = excluded.verified_by, verified_by_pseudonym = excluded.verified_by_pseudonym, verified_at = excluded.verified_at,
               evidence = excluded.evidence`,
            row.owner_id,
            row.kind,
            row.value_mm,
            row.protocol,
            row.id,
            me.id,
            me.pseudonym,
            now.toISOString(),
            row.evidence ?? 'photo',
          );
        }
        audit(app, me.id, `verification.${body.decision}`, `verification:${row.id}`, status === 'rejected' ? body.reason : '');
      });
      notify(app, row.owner_id, 'moderation', `verification:${row.id}`);
      return { id: row.id, status };
    },
  });
}
