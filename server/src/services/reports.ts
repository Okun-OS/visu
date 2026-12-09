/** Meldungen: Ziel prüfen (existiert und für die meldende Person sichtbar), Darstellung. */
import type { z } from 'zod';
import type { ReportSchema, ReportTargetSchema } from '@/domain/online/contract';
import type { AppContext, Viewer } from '../context';
import type { Row } from '../db/database';
import { notFound } from '../http/errors';
import { isModerator } from '../http/route';
import { canViewCard, loadCard } from './cards';
import { canSeeCompetition, loadCompetition } from './competitions';
import { readableThread } from './forum';
import { canSeeGroup, loadGroup, membership } from './groups';
import { summaryFrom, userCols } from './users';

export type Report = z.infer<typeof ReportSchema>;
export type ReportTarget = z.infer<typeof ReportTargetSchema>;

export interface ReportRow {
  id: string;
  reporter_id: string | null;
  target_type: ReportTarget['type'];
  target_id: string;
  target_owner_id: string | null;
  reason: Report['reason'];
  details: string;
  excerpt: string | null;
  status: Report['status'];
  created_at: string;
  resolved_at: string | null;
  note: string | null;
}

export const REPORT_SELECT = `SELECT r.*, ${userCols('u', 'r_')} FROM reports r LEFT JOIN users u ON u.id = r.reporter_id`;

export function reportFromRow(r: ReportRow & Row, now: Date): Report {
  return {
    id: r.id,
    target: { type: r.target_type, id: r.target_id },
    reason: r.reason,
    details: r.details,
    excerpt: r.excerpt,
    reporter: summaryFrom(r, 'r_', now),
    status: r.status,
    createdAt: r.created_at,
    resolvedAt: r.resolved_at,
    note: r.note,
  };
}

/**
 * Prüft, dass das Ziel existiert und für die meldende Person sichtbar ist (sonst 404), und liefert das verantwortliche
 * Konto (Verfasser/Eigentümer) für spätere Maßnahmen.
 */
export function reportTargetOwner(app: AppContext, viewer: Viewer, t: ReportTarget): string | null {
  const db = app.db;
  const missing = () => notFound('Meldeziel nicht gefunden');
  switch (t.type) {
    case 'post': {
      const p = db.get<{ thread_id: string; author_id: string | null; hidden: number }>('SELECT thread_id, author_id, hidden FROM posts WHERE id = ?', t.id);
      if (!p || (p.hidden === 1 && !isModerator(viewer))) throw missing();
      readableThread(app, viewer, p.thread_id);
      return p.author_id;
    }
    case 'thread':
      return readableThread(app, viewer, t.id).thread.author_id;
    case 'user': {
      const u = db.get<{ id: string }>('SELECT id FROM users WHERE id = ?', t.id);
      if (!u) throw missing();
      return u.id;
    }
    case 'card': {
      const c = loadCard(app, t.id);
      if (!c || !canViewCard(viewer, c)) throw missing();
      return c.owner_id;
    }
    case 'chat': {
      const m = db.get<{ group_id: string; author_id: string | null; hidden: number }>('SELECT group_id, author_id, hidden FROM chat_messages WHERE id = ?', t.id);
      if (!m || (m.hidden === 1 && !isModerator(viewer))) throw missing();
      if (membership(db, m.group_id, viewer.id) === null && !isModerator(viewer)) throw missing();
      return m.author_id;
    }
    case 'message': {
      const m = db.get<{ sender_id: string }>('SELECT sender_id FROM direct_messages WHERE id = ? AND (sender_id = ? OR recipient_id = ?)', t.id, viewer.id, viewer.id);
      if (!m) throw missing();
      return m.sender_id;
    }
    case 'group': {
      const g = loadGroup(db, t.id);
      if (!g || !canSeeGroup(viewer, g, membership(db, t.id, viewer.id))) throw missing();
      return g.owner_id;
    }
    case 'competition': {
      const c = loadCompetition(app, t.id);
      if (!c || !canSeeCompetition(app, viewer, c)) throw missing();
      return c.owner_id;
    }
  }
}
