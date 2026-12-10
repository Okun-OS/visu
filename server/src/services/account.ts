/** Konten anlegen, exportieren und löschen (Art. 15/17/20 DSGVO). */
import type { z } from 'zod';
import type { AccountExportSchema, PublicKeyJwkSchema, RecoveryData, Role, SealedSchema } from '@/domain/online/contract';
import type { AppContext } from '../context';
import type { Row } from '../db/database';
import { conflict } from '../http/errors';
import { hashAuthSecret, newId, pseudonymKey } from '../security/crypto';
import { CARD_SELECT, cardFromRow, type CardRow } from './cards';
import { COMPETITION_SELECT, competitionFromRow, ENTRY_SELECT, entryFromRow, type CompetitionRow, type EntryRow } from './competitions';
import { POST_SELECT, postFromRow, THREAD_SELECT, threadFromRow, type PostRow, type ThreadRow } from './forum';
import { groupFromRow, handOverOrDelete, type GroupRole, type GroupRow } from './groups';
import { CHAT_SELECT, chatFromRow, dmFromRow, type ChatRow, type DmRow } from './messages';
import { REPORT_SELECT, reportFromRow, type ReportRow } from './reports';
import { summary, summaryFrom, userById, userCols, type UserRow } from './users';
import { exportVault } from './vault';
import { exportVerification } from './verification';

export interface NewAccount {
  pseudonym: string;
  authSecret: string;
  authSalt: string;
  encSalt: string;
  publicKey: z.infer<typeof PublicKeyJwkSchema>;
  encryptedPrivateKey: z.infer<typeof SealedSchema>;
  ageVerification: 'self' | 'external';
  ageVerificationRef: string | null;
  role?: Role;
  /** Wiederherstellungsdaten (Kontomodus); ohne Angabe kein Wiederherstellungsschlüssel. */
  recovery?: RecoveryData;
  /** Versicherte Textfassung der Selbstauskunft (z. B. `geburtsdatum-v1`); ohne Angabe `checkbox` (altes Häkchen). */
  ageDeclaration?: string;
}

/** Sperrdatum „dauerhaft“ (z. B. bei Verdacht auf Minderjährige, ADR-0019); aufheben kann nur die Moderation. */
export const PERMANENT_SUSPENSION = '9999-12-31T23:59:59.999Z';

/** Pseudonyme, die Verwechslung mit Betrieb/Moderation nahelegen (nicht für Registrierungen). */
const RESERVED = new Set(['admin', 'administrator', 'administration', 'mod', 'moderator', 'moderation', 'visu', 'support', 'system', 'team', 'deleted', 'geloescht', 'gelöscht', 'anonym', 'anonymous']);

export function isReservedPseudonym(pseudonym: string): boolean {
  return RESERVED.has(pseudonymKey(pseudonym));
}

export function pseudonymTaken(app: AppContext, pseudonym: string): boolean {
  return !!app.db.get('SELECT 1 AS x FROM users WHERE pseudonym_key = ?', pseudonymKey(pseudonym));
}

export async function createAccount(app: AppContext, a: NewAccount): Promise<UserRow> {
  if (pseudonymTaken(app, a.pseudonym)) throw conflict('Pseudonym ist bereits vergeben');
  const hash = await hashAuthSecret(a.authSecret, app.config.scrypt);
  const recoveryHash = a.recovery ? await hashAuthSecret(a.recovery.authSecret, app.config.scrypt) : null;
  const id = newId();
  const now = app.now().toISOString();
  try {
    app.db.run(
      `INSERT INTO users (id, pseudonym, pseudonym_key, role, auth_hash, auth_salt, enc_salt, public_key, sealed_key,
        age_verification, age_verification_ref, age_verified_at, age_method, recovery_hash, recovery_sealed_key, recovery_set_at,
        age_declaration, consents_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      a.pseudonym.trim(),
      pseudonymKey(a.pseudonym),
      a.role ?? 'user',
      hash,
      a.authSalt,
      a.encSalt,
      JSON.stringify(a.publicKey),
      JSON.stringify(a.encryptedPrivateKey),
      a.ageVerification,
      a.ageVerificationRef,
      // Nachweis eines Altersverifikationsdienstes bei der Registrierung = echte Bestätigung; Selbstauskunft nicht
      a.ageVerification === 'external' ? now : null,
      a.ageVerification === 'external' ? 'external' : null,
      recoveryHash,
      a.recovery ? JSON.stringify(a.recovery.encryptedPrivateKey) : null,
      a.recovery ? now : null,
      // Dokumentation der Selbstauskunft: welche Versicherung wann (consents_at) abgegeben wurde – kein Geburtsdatum
      a.ageDeclaration ?? 'checkbox',
      now,
      now,
    );
  } catch (e) {
    if (String((e as Error).message).includes('UNIQUE')) throw conflict('Pseudonym ist bereits vergeben');
    throw e;
  }
  return userById(app.db, id)!;
}

/**
 * Konto löschen: Karten, Wettbewerbseinträge und eigene Wettbewerbe, Mitgliedschaften, gesendete und empfangene
 * Direktnachrichten, Sitzungen, Blockaden, Benachrichtigungen und der verschlüsselte Datentresor (ADR-0020) werden gelöscht
 * (Fremdschlüssel mit ON DELETE CASCADE).
 * Forenbeiträge, Themen und Chatnachrichten bleiben lesbar, erscheinen aber als „[gelöscht]“ (ON DELETE SET NULL).
 * Eigene Gruppen gehen an das älteste Mitglied über bzw. werden gelöscht, wenn niemand sonst Mitglied ist.
 */
export function deleteAccount(app: AppContext, userId: string): void {
  app.db.tx(() => {
    const owned = app.db.all<{ id: string }>('SELECT id FROM groups WHERE owner_id = ?', userId);
    for (const g of owned) handOverOrDelete(app, g.id, userId);
    app.db.run('DELETE FROM users WHERE id = ?', userId);
  });
}

export type AccountExport = z.infer<typeof AccountExportSchema>;

/** Alle eigenen Daten als JSON (inkl. Chiffretexte der eigenen Direktnachrichten). */
export function exportAccount(app: AppContext, userId: string): AccountExport {
  const db = app.db;
  const now = app.now();
  const u = userById(db, userId)!;
  const viewer = { id: u.id, pseudonym: u.pseudonym, role: u.role, premiumUntil: u.premium_until, suspendedUntil: u.suspended_until, sessionHash: '' };
  const groups = db.all<GroupRow & Row & { my_role: GroupRole }>(
    `SELECT g.*, ${userCols('u', 'o_')}, m.role AS my_role, (SELECT COUNT(*) FROM group_members x WHERE x.group_id = g.id) AS member_count
     FROM group_members m JOIN groups g ON g.id = m.group_id LEFT JOIN users u ON u.id = g.owner_id WHERE m.user_id = ? ORDER BY m.joined_at`,
    userId,
  );
  return {
    format: 'visu-account-export',
    formatVersion: 1,
    exportedAt: now.toISOString(),
    account: {
      user: summary(u, now),
      bio: u.bio,
      profileVisibility: u.profile_visibility,
      createdAt: u.created_at,
      consentsAt: u.consents_at,
      ageVerification: u.age_verification,
      ageVerifiedAt: u.age_verified_at,
      ageMethod: u.age_method,
      ageDeclaration: u.age_declaration,
      recoverySetAt: u.recovery_set_at,
      premiumUntil: u.premium_until,
      suspendedUntil: u.suspended_until,
      keys: { publicKey: JSON.parse(u.public_key), encryptedPrivateKey: JSON.parse(u.sealed_key), encSalt: u.enc_salt },
      authSalt: u.auth_salt,
    },
    cards: db.all<CardRow & Row>(`${CARD_SELECT} WHERE c.owner_id = ? ORDER BY c.created_at`, userId).map((r) => cardFromRow(r, now)),
    threads: db.all<ThreadRow & Row>(`${THREAD_SELECT} WHERE t.author_id = ? ORDER BY t.created_at`, userId).map((r) => threadFromRow(r, now)),
    posts: db.all<PostRow & Row>(`${POST_SELECT} WHERE p.author_id = ? ORDER BY p.seq`, userId).map((r) => postFromRow(app, viewer, r)),
    groups: groups.map((g) => groupFromRow(g, now, g.my_role)),
    chatMessages: db.all<ChatRow & Row>(`${CHAT_SELECT} WHERE m.author_id = ? ORDER BY m.seq`, userId).map((r) => chatFromRow(r, now)),
    directMessages: db.all<DmRow>('SELECT * FROM direct_messages WHERE sender_id = ? OR recipient_id = ? ORDER BY seq', userId, userId).map(dmFromRow),
    competitions: db.all<CompetitionRow & Row>(`${COMPETITION_SELECT} WHERE c.owner_id = ? ORDER BY c.created_at`, userId).map((r) => competitionFromRow(app, viewer, r)),
    entries: db.all<EntryRow & Row>(`${ENTRY_SELECT} WHERE e.user_id = ? ORDER BY e.submitted_at`, userId).map((r) => entryFromRow(r, now)),
    reports: db.all<ReportRow & Row>(`${REPORT_SELECT} WHERE r.reporter_id = ? ORDER BY r.seq`, userId).map((r) => reportFromRow(r, now)),
    blocks: db
      .all<Row>(`SELECT b.created_at, ${userCols('u', 'b_')} FROM blocks b JOIN users u ON u.id = b.blocked_id WHERE b.blocker_id = ? ORDER BY b.created_at`, userId)
      .map((r) => ({ user: summaryFrom(r, 'b_', now), createdAt: String(r.created_at) })),
    notifications: db
      .all<{ id: string; kind: 'reply' | 'report' | 'moderation' | 'group'; ref: string; created_at: string; read_at: string | null }>(
        'SELECT id, kind, ref, created_at, read_at FROM notifications WHERE user_id = ? ORDER BY seq',
        userId,
      )
      .map((n) => ({ id: n.id, kind: n.kind, ref: n.ref, createdAt: n.created_at, readAt: n.read_at })),
    verification: exportVerification(app, userId),
    // ADR-0020: nur Chiffretext und Metadaten – entschlüsseln kann nur das Konto selbst
    vault: exportVault(app, userId),
  };
}
