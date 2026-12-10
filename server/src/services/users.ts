/** Konten: Darstellung (UserSummary, Me), Berechtigungen (Premium), Blockaden. */
import type { z } from 'zod';
import { LIMITS, type EntitlementsSchema, type Me, type Role, type UserSummary } from '@/domain/online/contract';
import type { AppContext, Viewer } from '../context';
import type { Db, Row } from '../db/database';

export interface UserRow {
  id: string;
  pseudonym: string;
  pseudonym_key: string;
  role: Role;
  auth_hash: string;
  auth_salt: string;
  enc_salt: string;
  public_key: string;
  sealed_key: string;
  bio: string;
  profile_visibility: 'public' | 'members' | 'private';
  premium_until: string | null;
  suspended_until: string | null;
  age_verification: 'self' | 'external';
  age_verification_ref: string | null;
  /** Echte Altersbestätigung (ADR-0019): nur Zeitpunkt und Anbieter, keine Personendaten. */
  age_verified_at: string | null;
  age_method: string | null;
  /** Kontomodus: scrypt(recoveryAuth), versiegelter Schlüssel (JSON) und Zeitpunkt; `null` = kein Wiederherstellungsschlüssel. */
  recovery_hash: string | null;
  recovery_sealed_key: string | null;
  recovery_set_at: string | null;
  /** Versicherte Textfassung der Selbstauskunft (`checkbox` = altes Häkchen; null bei Konten vor Migration 5). */
  age_declaration: string | null;
  consents_at: string;
  created_at: string;
}

/** Anzeige gelöschter Konten. */
export const DELETED_USER: UserSummary = { id: 'deleted', pseudonym: '[gelöscht]', role: 'user', premium: false, deleted: true };

export function isPremium(premiumUntil: string | null, now: Date): boolean {
  return premiumUntil !== null && premiumUntil > now.toISOString();
}

export function summary(u: Pick<UserRow, 'id' | 'pseudonym' | 'role' | 'premium_until'> | null | undefined, now: Date): UserSummary {
  if (!u) return DELETED_USER;
  return { id: u.id, pseudonym: u.pseudonym, role: u.role, premium: isPremium(u.premium_until, now) };
}

/** Spalten eines verknüpften Kontos für JOINs (`alias.id AS prefix_id` …). */
export function userCols(alias: string, prefix: string): string {
  return ['id', 'pseudonym', 'role', 'premium_until'].map((c) => `${alias}.${c} AS ${prefix}${c}`).join(', ');
}

/** UserSummary aus einer JOIN-Zeile (fehlendes Konto → „[gelöscht]“). */
export function summaryFrom(row: Row, prefix: string, now: Date): UserSummary {
  const id = row[`${prefix}id`];
  if (typeof id !== 'string') return DELETED_USER;
  return {
    id,
    pseudonym: String(row[`${prefix}pseudonym`]),
    role: row[`${prefix}role`] as Role,
    premium: isPremium((row[`${prefix}premium_until`] as string | null) ?? null, now),
  };
}

export function viewerSummary(v: Viewer, now: Date): UserSummary {
  return { id: v.id, pseudonym: v.pseudonym, role: v.role, premium: isPremium(v.premiumUntil, now) };
}

export function entitlements(premiumUntil: string | null, now: Date): z.infer<typeof EntitlementsSchema> {
  const premium = isPremium(premiumUntil, now);
  return { premium, premiumUntil, limits: { ...(premium ? LIMITS.premium : LIMITS.free) } };
}

export function userById(db: Db, id: string): UserRow | undefined {
  return db.get<UserRow>('SELECT * FROM users WHERE id = ?', id);
}

export function hasBlocked(db: Db, blocker: string, blocked: string): boolean {
  return !!db.get('SELECT 1 AS x FROM blocks WHERE blocker_id = ? AND blocked_id = ?', blocker, blocked);
}

export function blockedEitherWay(db: Db, a: string, b: string): boolean {
  return !!db.get('SELECT 1 AS x FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)', a, b, b, a);
}

/** SQL-Bedingung: Inhalte von Konten, die die anfragende Person blockiert hat, ausblenden. */
export function notBlockedBy(column: string, viewer: Viewer | null): { sql: string; params: string[] } {
  if (!viewer) return { sql: '1 = 1', params: [] };
  return { sql: `(${column} IS NULL OR ${column} NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?))`, params: [viewer.id] };
}

export function unreadCounts(db: Db, userId: string): { messages: number; notifications: number } {
  const messages = db.get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM direct_messages
     WHERE recipient_id = ? AND read_at IS NULL AND sender_id NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ?)`,
    userId,
    userId,
  )!.n;
  const notifications = db.get<{ n: number }>('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL', userId)!.n;
  return { messages, notifications };
}

export function buildMe(app: AppContext, u: UserRow): Me {
  const now = app.now();
  return {
    user: summary(u, now),
    bio: u.bio,
    profileVisibility: u.profile_visibility,
    createdAt: u.created_at,
    keys: { publicKey: JSON.parse(u.public_key), encryptedPrivateKey: JSON.parse(u.sealed_key), encSalt: u.enc_salt },
    entitlements: entitlements(u.premium_until, now),
    unread: unreadCounts(app.db, u.id),
    suspendedUntil: u.suspended_until !== null && u.suspended_until > now.toISOString() ? u.suspended_until : null,
    age: { verified: u.age_verified_at !== null, method: u.age_method, verifiedAt: u.age_verified_at },
    recovery: { enabled: u.recovery_hash !== null, setAt: u.recovery_set_at },
  };
}
