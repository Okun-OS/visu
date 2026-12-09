/** Forum: Darstellung von Themen/Beiträgen und Zugriff auf Gruppenthemen. */
import type { z } from 'zod';
import type { PostSchema, ThreadSchema } from '@/domain/online/contract';
import type { AppContext, Viewer } from '../context';
import type { Row } from '../db/database';
import { notFound } from '../http/errors';
import { isModerator } from '../http/route';
import { visibleCard } from './cards';
import { canSeeGroup, loadGroup, membership, type GroupRole } from './groups';
import { summaryFrom, userCols } from './users';

export type Thread = z.infer<typeof ThreadSchema>;
export type Post = z.infer<typeof PostSchema>;

export const DELETED_BODY = '[gelöscht]';

export interface ThreadRow {
  id: string;
  category_id: string | null;
  group_id: string | null;
  title: string;
  author_id: string | null;
  created_at: string;
  last_post_at: string;
  locked: number;
  pinned: number;
  hidden: number;
  post_count: number;
}

export interface PostRow {
  id: string;
  thread_id: string;
  author_id: string | null;
  body: string;
  card_id: string | null;
  created_at: string;
  edited_at: string | null;
  hidden: number;
  deleted: number;
}

export const THREAD_SELECT = `SELECT t.*, ${userCols('u', 'a_')},
  (SELECT COUNT(*) FROM posts p WHERE p.thread_id = t.id AND p.hidden = 0) AS post_count
  FROM threads t LEFT JOIN users u ON u.id = t.author_id`;

export const POST_SELECT = `SELECT p.*, ${userCols('u', 'a_')} FROM posts p LEFT JOIN users u ON u.id = p.author_id`;

export function threadFromRow(row: ThreadRow & Row, now: Date): Thread {
  return {
    id: row.id,
    categoryId: row.category_id,
    groupId: row.group_id,
    title: row.title,
    author: summaryFrom(row, 'a_', now),
    createdAt: row.created_at,
    lastPostAt: row.last_post_at,
    postCount: row.post_count,
    locked: row.locked === 1,
    pinned: row.pinned === 1,
    hidden: row.hidden === 1,
  };
}

export function postFromRow(app: AppContext, viewer: Viewer | null, row: PostRow & Row): Post {
  return {
    id: row.id,
    threadId: row.thread_id,
    author: summaryFrom(row, 'a_', app.now()),
    body: row.body,
    card: visibleCard(app, viewer, row.card_id),
    createdAt: row.created_at,
    editedAt: row.edited_at,
    hidden: row.hidden === 1,
    deleted: row.deleted === 1,
  };
}

export function loadThread(app: AppContext, id: string): (ThreadRow & Row) | undefined {
  return app.db.get<ThreadRow & Row>(`${THREAD_SELECT} WHERE t.id = ?`, id);
}

export interface ThreadAccess {
  thread: ThreadRow & Row;
  groupRole: GroupRole | null;
}

/**
 * Thema lesen dürfen: ausgeblendete nur Moderation; Gruppenthemen nur, wenn die Gruppe sichtbar ist
 * (private Gruppen: nur Mitglieder). Sonst 404 (keine Bestätigung der Existenz).
 */
export function readableThread(app: AppContext, viewer: Viewer | null, id: string): ThreadAccess {
  const thread = loadThread(app, id);
  if (!thread) throw notFound('Thema nicht gefunden');
  if (thread.hidden === 1 && !isModerator(viewer)) throw notFound('Thema nicht gefunden');
  let groupRole: GroupRole | null = null;
  if (thread.group_id) {
    const group = loadGroup(app.db, thread.group_id);
    groupRole = membership(app.db, thread.group_id, viewer?.id);
    if (!group || !canSeeGroup(viewer, group, groupRole)) throw notFound('Thema nicht gefunden');
  }
  return { thread, groupRole };
}
