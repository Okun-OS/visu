/**
 * Melden und Moderation. Jede Moderationsaktion erzeugt einen Audit-Eintrag (wer, was, Ziel, Notiz, wann).
 * Moderation darf keine Moderations-/Admin-Konten sperren; Rollen und Premium vergibt nur die Administration.
 */
import { z } from 'zod';
import {
  ModerateContentSchema,
  ModerateUserSchema,
  PAGE_SIZE,
  PageQuerySchema,
  ReportInputSchema,
  ReportListQuerySchema,
  ResolveReportSchema,
} from '@/domain/online/contract';
import type { AppContext, Viewer } from '../context';
import type { Param, Row } from '../db/database';
import { badRequest, conflict, forbidden, notFound } from '../http/errors';
import type { Router } from '../http/route';
import { newId } from '../security/crypto';
import { cardFromRow, loadCard } from '../services/cards';
import { DELETED_BODY, POST_SELECT, postFromRow, threadFromRow, loadThread, type PostRow } from '../services/forum';
import { CHAT_SELECT, chatFromRow, type ChatRow } from '../services/messages';
import { audit, notify, pingModerators } from '../services/notify';
import { REPORT_SELECT, reportFromRow, reportTargetOwner, type ReportRow, type ReportTarget } from '../services/reports';
import { isPremium, summary, summaryFrom, userById, userCols } from '../services/users';

const IdParams = z.object({ id: z.string().min(1).max(64) });

type ContentType = 'thread' | 'post' | 'chat' | 'card' | 'group' | 'competition';
const CONTENT: Record<ContentType, { table: string; owner: string }> = {
  thread: { table: 'threads', owner: 'author_id' },
  post: { table: 'posts', owner: 'author_id' },
  chat: { table: 'chat_messages', owner: 'author_id' },
  card: { table: 'cards', owner: 'owner_id' },
  group: { table: 'groups', owner: 'owner_id' },
  competition: { table: 'competitions', owner: 'owner_id' },
};

function contentOwner(app: AppContext, type: ContentType, id: string): { exists: boolean; owner: string | null } {
  const c = CONTENT[type];
  const row = app.db.get<{ owner: string | null }>(`SELECT ${c.owner} AS owner FROM ${c.table} WHERE id = ?`, id);
  return { exists: !!row, owner: row?.owner ?? null };
}

function setHidden(app: AppContext, actor: Viewer, type: ContentType, id: string, hidden: boolean, note: string): void {
  const { exists, owner } = contentOwner(app, type, id);
  if (!exists) return;
  app.db.run(`UPDATE ${CONTENT[type].table} SET hidden = ? WHERE id = ?`, hidden ? 1 : 0, id);
  audit(app, actor.id, `${type}.${hidden ? 'hide' : 'unhide'}`, `${type}:${id}`, note);
  if (hidden) notify(app, owner, 'moderation', `${type}:${id}`);
}

function deleteContent(app: AppContext, actor: Viewer, type: ContentType | 'message', id: string, note: string): void {
  if (type === 'message') {
    const n = app.db.run('DELETE FROM direct_messages WHERE id = ?', id);
    if (n > 0) audit(app, actor.id, 'message.delete', `message:${id}`, note);
    return;
  }
  const { exists, owner } = contentOwner(app, type, id);
  if (!exists) return;
  if (type === 'post') {
    app.db.run('UPDATE posts SET body = ?, card_id = NULL, deleted = 1 WHERE id = ?', DELETED_BODY, id);
  } else {
    app.db.run(`DELETE FROM ${CONTENT[type].table} WHERE id = ?`, id);
  }
  audit(app, actor.id, `${type}.delete`, `${type}:${id}`, note);
  notify(app, owner, 'moderation', `${type}:${id}`);
}

/** Sperre setzen/aufheben mit Rollenprüfung. */
function suspend(app: AppContext, actor: Viewer, userId: string, until: string | null, note: string): void {
  const target = userById(app.db, userId);
  if (!target) throw notFound('Konto nicht gefunden');
  if (target.id === actor.id) throw forbidden('Das eigene Konto kann nicht gesperrt werden');
  if (target.role !== 'user' && actor.role !== 'admin') throw forbidden('Moderations- und Admin-Konten kann nur die Administration sperren');
  app.db.run('UPDATE users SET suspended_until = ? WHERE id = ?', until, target.id);
  audit(app, actor.id, until ? 'user.suspend' : 'user.unsuspend', `user:${target.id}`, until ? `bis ${until}${note ? ` – ${note}` : ''}` : note);
  notify(app, target.id, 'moderation', `user:${target.id}`);
}

function isoOrNull(v: string | null, field: string): string | null {
  if (v === null) return null;
  const t = Date.parse(v);
  if (!Number.isFinite(t)) throw badRequest(`${field}: ungültiges Datum`);
  return new Date(t).toISOString();
}

function onlyHidden(body: z.infer<typeof ModerateContentSchema>): boolean {
  if (body.locked !== undefined || body.pinned !== undefined) throw badRequest('Nur „hidden“ ist hier möglich');
  if (body.hidden === undefined) throw badRequest('Keine Änderung angegeben');
  return body.hidden;
}

export function moderationRoutes(route: Router, app: AppContext): void {
  route({
    method: 'POST',
    path: '/reports',
    auth: 'user',
    status: 201,
    body: ReportInputSchema,
    rateLimit: { max: app.config.rateLimits.reports, timeWindow: 10 * 60_000 },
    handler: ({ body, me, now, setStatus }) => {
      if (body.excerpt !== undefined && body.target.type !== 'message') throw badRequest('Ein Auszug ist nur bei Direktnachrichten vorgesehen');
      const owner = reportTargetOwner(app, me, body.target);
      if (owner === me.id) throw badRequest('Eigene Inhalte können nicht gemeldet werden');
      const existing = app.db.get<ReportRow & Row>(
        `${REPORT_SELECT} WHERE r.reporter_id = ? AND r.target_type = ? AND r.target_id = ? AND r.status = 'open'`,
        me.id,
        body.target.type,
        body.target.id,
      );
      if (existing) {
        setStatus(200);
        return reportFromRow(existing, now);
      }
      const id = newId();
      app.db.run(
        `INSERT INTO reports (id, reporter_id, target_type, target_id, target_owner_id, reason, details, excerpt, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        me.id,
        body.target.type,
        body.target.id,
        owner,
        body.reason,
        body.details,
        body.excerpt ?? null,
        now.toISOString(),
      );
      pingModerators(app, id);
      return reportFromRow(app.db.get<ReportRow & Row>(`${REPORT_SELECT} WHERE r.id = ?`, id)!, now);
    },
  });

  route({
    method: 'GET',
    path: '/mod/reports',
    auth: 'moderator',
    query: ReportListQuerySchema,
    handler: ({ query, now }) => {
      const cond = query.status ? 'r.status = ?' : '1 = 1';
      const params: Param[] = query.status ? [query.status] : [];
      const total = app.db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM reports r WHERE ${cond}`, ...params)!.n;
      const rows = app.db.all<ReportRow & Row>(`${REPORT_SELECT} WHERE ${cond} ORDER BY r.seq DESC LIMIT ? OFFSET ?`, ...params, PAGE_SIZE, (query.page - 1) * PAGE_SIZE);
      return { items: rows.map((r) => reportFromRow(r, now)), page: query.page, pageSize: PAGE_SIZE, total };
    },
  });

  route({
    method: 'POST',
    path: '/mod/reports/:id',
    auth: 'moderator',
    params: IdParams,
    body: ResolveReportSchema,
    handler: ({ params, body, me, now }) => {
      const report = app.db.get<ReportRow & Row>(`${REPORT_SELECT} WHERE r.id = ?`, params.id);
      if (!report) throw notFound('Meldung nicht gefunden');
      if (report.status !== 'open') throw conflict('Meldung ist bereits bearbeitet');
      if (body.status === 'dismissed' && body.action !== 'none') throw badRequest('Abgewiesene Meldungen haben keine Maßnahme');
      const t: ReportTarget = { type: report.target_type, id: report.target_id };
      app.db.tx(() => {
        if (body.action === 'hide') {
          if (t.type === 'user' || t.type === 'message') throw badRequest('Ausblenden ist für dieses Ziel nicht möglich');
          setHidden(app, me, t.type, t.id, true, body.note);
        } else if (body.action === 'deleteContent') {
          if (t.type === 'user') throw badRequest('Konten werden gesperrt, nicht gelöscht');
          deleteContent(app, me, t.type, t.id, body.note);
        } else if (body.action === 'suspendUser') {
          const owner = report.target_owner_id ?? (t.type === 'user' ? t.id : null);
          if (!owner) throw badRequest('Kein verantwortliches Konto für dieses Ziel');
          suspend(app, me, owner, new Date(now.getTime() + body.suspendDays * 86_400_000).toISOString(), body.note);
        }
        app.db.run('UPDATE reports SET status = ?, resolved_at = ?, resolved_by = ?, note = ? WHERE id = ?', body.status, now.toISOString(), me.id, body.note, report.id);
        audit(app, me.id, `report.${body.status}`, `report:${report.id}`, `${body.action}${body.note ? ` – ${body.note}` : ''}`);
      });
      notify(app, report.reporter_id, 'report', `report:${report.id}`);
      return reportFromRow(app.db.get<ReportRow & Row>(`${REPORT_SELECT} WHERE r.id = ?`, report.id)!, now);
    },
  });

  route({
    method: 'POST',
    path: '/mod/threads/:id',
    auth: 'moderator',
    params: IdParams,
    body: ModerateContentSchema,
    handler: ({ params, body, me, now }) => {
      const thread = loadThread(app, params.id);
      if (!thread) throw notFound('Thema nicht gefunden');
      if (body.hidden === undefined && body.locked === undefined && body.pinned === undefined) throw badRequest('Keine Änderung angegeben');
      app.db.tx(() => {
        if (body.hidden !== undefined) setHidden(app, me, 'thread', thread.id, body.hidden, '');
        for (const [flag, on, off] of [
          ['locked', 'lock', 'unlock'],
          ['pinned', 'pin', 'unpin'],
        ] as const) {
          const v = body[flag];
          if (v === undefined) continue;
          app.db.run(`UPDATE threads SET ${flag} = ? WHERE id = ?`, v ? 1 : 0, thread.id);
          audit(app, me.id, `thread.${v ? on : off}`, `thread:${thread.id}`);
        }
      });
      return threadFromRow(loadThread(app, thread.id)!, now);
    },
  });

  route({
    method: 'POST',
    path: '/mod/posts/:id',
    auth: 'moderator',
    params: IdParams,
    body: ModerateContentSchema,
    handler: ({ params, body, me }) => {
      const hidden = onlyHidden(body);
      if (!app.db.get('SELECT 1 AS x FROM posts WHERE id = ?', params.id)) throw notFound('Beitrag nicht gefunden');
      setHidden(app, me, 'post', params.id, hidden, '');
      return postFromRow(app, me, app.db.get<PostRow & Row>(`${POST_SELECT} WHERE p.id = ?`, params.id)!);
    },
  });

  route({
    method: 'POST',
    path: '/mod/chat/:id',
    auth: 'moderator',
    params: IdParams,
    body: ModerateContentSchema,
    handler: ({ params, body, me, now }) => {
      const hidden = onlyHidden(body);
      if (!app.db.get('SELECT 1 AS x FROM chat_messages WHERE id = ?', params.id)) throw notFound('Nachricht nicht gefunden');
      setHidden(app, me, 'chat', params.id, hidden, '');
      return chatFromRow(app.db.get<ChatRow & Row>(`${CHAT_SELECT} WHERE m.id = ?`, params.id)!, now);
    },
  });

  route({
    method: 'POST',
    path: '/mod/cards/:id',
    auth: 'moderator',
    params: IdParams,
    body: ModerateContentSchema,
    handler: ({ params, body, me, now }) => {
      const hidden = onlyHidden(body);
      const card = loadCard(app, params.id);
      // Private Karten sind nicht veröffentlicht und damit nicht Gegenstand der Moderation.
      if (!card || card.visibility === 'private') throw notFound('Karte nicht gefunden');
      setHidden(app, me, 'card', card.id, hidden, '');
      return cardFromRow(loadCard(app, card.id)!, now);
    },
  });

  route({
    method: 'POST',
    path: '/mod/users/:id',
    auth: 'moderator',
    params: IdParams,
    body: ModerateUserSchema,
    handler: ({ params, body, me, now }) => {
      const target = userById(app.db, params.id);
      if (!target) throw notFound('Konto nicht gefunden');
      if (body.suspendedUntil === undefined && body.role === undefined && body.premiumUntil === undefined) throw badRequest('Keine Änderung angegeben');
      if ((body.role !== undefined || body.premiumUntil !== undefined) && me.role !== 'admin') throw forbidden('Rollen und Premium vergibt nur die Administration');
      if (body.role !== undefined && target.id === me.id) throw forbidden('Die eigene Rolle kann nicht geändert werden');
      const suspendedUntil = body.suspendedUntil === undefined ? undefined : isoOrNull(body.suspendedUntil, 'suspendedUntil');
      const premiumUntil = body.premiumUntil === undefined ? undefined : isoOrNull(body.premiumUntil, 'premiumUntil');
      app.db.tx(() => {
        if (suspendedUntil !== undefined) suspend(app, me, target.id, suspendedUntil, body.note);
        if (body.role !== undefined && body.role !== target.role) {
          app.db.run('UPDATE users SET role = ? WHERE id = ?', body.role, target.id);
          // Keine Moderationsrolle mehr: für dieses Konto verpackte Fotoschlüssel entfernen (ADR-0019)
          if (body.role === 'user') app.db.run('DELETE FROM verification_keys WHERE moderator_id = ?', target.id);
          audit(app, me.id, 'user.role', `user:${target.id}`, `${target.role} → ${body.role}${body.note ? ` – ${body.note}` : ''}`);
        }
        if (premiumUntil !== undefined) {
          app.db.run('UPDATE users SET premium_until = ? WHERE id = ?', premiumUntil, target.id);
          audit(app, me.id, 'user.premium', `user:${target.id}`, `${premiumUntil ?? 'entzogen'}${body.note ? ` – ${body.note}` : ''}`);
        }
      });
      const u = userById(app.db, target.id)!;
      const active = u.suspended_until !== null && u.suspended_until > now.toISOString();
      return { user: summary(u, now), suspendedUntil: active ? u.suspended_until : null, premiumUntil: isPremium(u.premium_until, now) ? u.premium_until : null };
    },
  });

  route({
    method: 'GET',
    path: '/mod/audit',
    auth: 'moderator',
    query: PageQuerySchema,
    handler: ({ query, now }) => {
      const total = app.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM audit_log')!.n;
      const rows = app.db.all<Row & { id: string; action: string; target: string; note: string; created_at: string }>(
        `SELECT a.id, a.action, a.target, a.note, a.created_at, ${userCols('u', 'a_')} FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id
         ORDER BY a.seq DESC LIMIT ? OFFSET ?`,
        PAGE_SIZE,
        (query.page - 1) * PAGE_SIZE,
      );
      return {
        items: rows.map((r) => ({ id: r.id, actor: summaryFrom(r, 'a_', now), action: r.action, target: r.target, note: r.note, createdAt: r.created_at })),
        page: query.page,
        pageSize: PAGE_SIZE,
        total,
      };
    },
  });
}
