/** Direktnachrichten (nur Chiffretext) und Gruppenchat: Darstellung und Blättern. */
import type { z } from 'zod';
import type { ChatMessageSchema, DirectMessageSchema } from '@/domain/online/contract';
import type { Db, Param, Row } from '../db/database';
import { notFound } from '../http/errors';
import { summaryFrom, userCols } from './users';

export type DirectMessage = z.infer<typeof DirectMessageSchema>;
export type ChatMessage = z.infer<typeof ChatMessageSchema>;

export interface DmRow {
  seq: number;
  id: string;
  sender_id: string;
  recipient_id: string;
  iv: string;
  ct: string;
  created_at: string;
  read_at: string | null;
}

export interface ChatRow {
  seq: number;
  id: string;
  group_id: string;
  author_id: string | null;
  body: string;
  created_at: string;
  hidden: number;
}

export const CHAT_SELECT = `SELECT m.*, ${userCols('u', 'a_')} FROM chat_messages m LEFT JOIN users u ON u.id = m.author_id`;

export function dmFromRow(r: DmRow): DirectMessage {
  return { id: r.id, from: r.sender_id, to: r.recipient_id, iv: r.iv, ct: r.ct, createdAt: r.created_at, readAt: r.read_at };
}

export function chatFromRow(r: ChatRow & Row, now: Date): ChatMessage {
  return { id: r.id, groupId: r.group_id, author: summaryFrom(r, 'a_', now), body: r.body, createdAt: r.created_at, hidden: r.hidden === 1 };
}

export interface Cursor {
  before?: string | undefined;
  after?: string | undefined;
  limit: number;
}

/**
 * Seitenweises Lesen nach interner Reihenfolge (`seq`): ohne Cursor die neuesten `limit` Einträge, mit `before`
 * ältere, mit `after` neuere. Ergebnis immer aufsteigend. `where`/`params` begrenzen auf Gruppe bzw. Gespräch.
 */
export function pageBySeq<T extends { seq: number }>(
  db: Db,
  select: string,
  alias: string,
  table: string,
  where: string,
  params: Param[],
  cursor: Cursor,
): { rows: T[]; hasMore: boolean } {
  let seqCond = '';
  const extra: Param[] = [];
  const ref = cursor.before ?? cursor.after;
  if (ref) {
    const r = db.get<{ seq: number }>(`SELECT ${alias}.seq FROM ${table} ${alias} WHERE ${alias}.id = ? AND ${where}`, ref, ...params);
    if (!r) throw notFound('Bezugsnachricht nicht gefunden');
    seqCond = cursor.before ? ` AND ${alias}.seq < ?` : ` AND ${alias}.seq > ?`;
    extra.push(r.seq);
  }
  const order = cursor.after ? 'ASC' : 'DESC';
  const rows = db.all<T>(`${select} WHERE ${where}${seqCond} ORDER BY ${alias}.seq ${order} LIMIT ?`, ...params, ...extra, cursor.limit + 1);
  const hasMore = rows.length > cursor.limit;
  const page = rows.slice(0, cursor.limit);
  if (order === 'DESC') page.reverse();
  return { rows: page, hasMore };
}
