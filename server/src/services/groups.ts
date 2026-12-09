/** Gruppen: Mitgliedschaft, Sichtbarkeit, Darstellung, Besitzübergabe. */
import type { z } from 'zod';
import { LIMITS, type GroupSchema } from '@/domain/online/contract';
import type { AppContext, Viewer } from '../context';
import type { Db, Row } from '../db/database';
import { isModerator } from '../http/route';
import { notify } from './notify';
import { isPremium, summaryFrom, userCols } from './users';

export type Group = z.infer<typeof GroupSchema>;
export type GroupRole = 'owner' | 'member';

export interface GroupRow {
  id: string;
  name: string;
  description: string;
  visibility: 'public' | 'private';
  owner_id: string | null;
  hidden: number;
  created_at: string;
  member_count: number;
}

export const GROUP_SELECT = `SELECT g.*, ${userCols('u', 'o_')},
  (SELECT COUNT(*) FROM group_members m WHERE m.group_id = g.id) AS member_count
  FROM groups g LEFT JOIN users u ON u.id = g.owner_id`;

export function loadGroup(db: Db, id: string): (GroupRow & Row) | undefined {
  return db.get<GroupRow & Row>(`${GROUP_SELECT} WHERE g.id = ?`, id);
}

export function membership(db: Db, groupId: string, userId: string | undefined): GroupRole | null {
  if (!userId) return null;
  return db.get<{ role: GroupRole }>('SELECT role FROM group_members WHERE group_id = ? AND user_id = ?', groupId, userId)?.role ?? null;
}

export function groupFromRow(row: GroupRow & Row, now: Date, myRole: GroupRole | null): Group {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    visibility: row.visibility,
    owner: summaryFrom(row, 'o_', now),
    memberCount: row.member_count,
    myRole,
    createdAt: row.created_at,
  };
}

/** Gruppe (Name, Beschreibung) sichtbar? Öffentliche für Angemeldete, private nur für Mitglieder; Moderation sieht alle. */
export function canSeeGroup(viewer: Viewer | null, row: Pick<GroupRow, 'visibility' | 'hidden'>, role: GroupRole | null): boolean {
  if (!viewer) return false;
  if (isModerator(viewer)) return true;
  if (row.hidden === 1) return false;
  return row.visibility === 'public' || role !== null;
}

/** Höchstzahl Mitglieder nach Berechtigung der Eigentümerin/des Eigentümers. */
export function memberLimit(db: Db, ownerId: string | null, now: Date): number {
  const owner = ownerId ? db.get<{ premium_until: string | null }>('SELECT premium_until FROM users WHERE id = ?', ownerId) : undefined;
  return isPremium(owner?.premium_until ?? null, now) ? LIMITS.premium.groupMembers : LIMITS.free.groupMembers;
}

/**
 * Die Eigentümerin/der Eigentümer verlässt die Gruppe (oder löscht das Konto): Besitz geht an das am längsten
 * vorhandene Mitglied; ohne weitere Mitglieder wird die Gruppe samt Themen, Chat und Wettbewerben gelöscht.
 */
export function handOverOrDelete(app: AppContext, groupId: string, leavingUserId: string): 'transferred' | 'deleted' {
  const db = app.db;
  const next = db.get<{ user_id: string }>(
    'SELECT user_id FROM group_members WHERE group_id = ? AND user_id <> ? ORDER BY joined_at, rowid LIMIT 1',
    groupId,
    leavingUserId,
  );
  if (!next) {
    db.run('DELETE FROM groups WHERE id = ?', groupId);
    return 'deleted';
  }
  db.run('UPDATE groups SET owner_id = ? WHERE id = ?', next.user_id, groupId);
  db.run("UPDATE group_members SET role = 'owner' WHERE group_id = ? AND user_id = ?", groupId, next.user_id);
  db.run('DELETE FROM group_members WHERE group_id = ? AND user_id = ?', groupId, leavingUserId);
  notify(app, next.user_id, 'group', `group:${groupId}`);
  return 'transferred';
}
