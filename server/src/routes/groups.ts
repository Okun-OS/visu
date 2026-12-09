/** Gruppen (öffentlich/privat mit Einladungscodes), Mitgliedschaft und Gruppenchat (nicht E2E – Moderation liest mit). */
import { z } from 'zod';
import {
  ChatMessageInputSchema,
  CursorQuerySchema,
  GroupInputSchema,
  GroupInviteInputSchema,
  GroupListQuerySchema,
  JoinGroupRequestSchema,
  PAGE_SIZE,
} from '@/domain/online/contract';
import type { AppContext, Viewer } from '../context';
import { likePattern, type Param, type Row } from '../db/database';
import { ApiError, badRequest, forbidden, notFound } from '../http/errors';
import { isModerator, type Router } from '../http/route';
import { newId, newInviteCode, normalizeCode } from '../security/crypto';
import { canSeeGroup, groupFromRow, GROUP_SELECT, handOverOrDelete, loadGroup, memberLimit, membership, type GroupRole, type GroupRow } from '../services/groups';
import { CHAT_SELECT, chatFromRow, pageBySeq, type ChatRow } from '../services/messages';
import { notify } from '../services/notify';
import { entitlements, hasBlocked, notBlockedBy, summaryFrom, userCols } from '../services/users';

const IdParams = z.object({ id: z.string().min(1).max(64) });

function visibleGroup(app: AppContext, viewer: Viewer, id: string): { group: GroupRow & Row; role: GroupRole | null } {
  const group = loadGroup(app.db, id);
  const role = membership(app.db, id, viewer.id);
  if (!group || !canSeeGroup(viewer, group, role)) throw notFound('Gruppe nicht gefunden');
  return { group, role };
}

function ownedGroup(app: AppContext, viewer: Viewer, id: string): GroupRow & Row {
  const { group, role } = visibleGroup(app, viewer, id);
  if (role !== 'owner') throw forbidden('Nur für die Gruppeneigentümerin/den Gruppeneigentümer');
  return group;
}

export function groupRoutes(route: Router, app: AppContext): void {
  route({
    method: 'GET',
    path: '/groups',
    auth: 'user',
    query: GroupListQuerySchema,
    handler: ({ query, me, now }) => {
      const where: string[] = [];
      const params: Param[] = [];
      const member = 'EXISTS (SELECT 1 FROM group_members m WHERE m.group_id = g.id AND m.user_id = ?)';
      if (!isModerator(me)) {
        where.push(`g.hidden = 0 AND (g.visibility = 'public' OR ${member})`);
        params.push(me.id);
      }
      if (query.mine) {
        where.push(member);
        params.push(me.id);
      }
      if (query.q) {
        where.push("g.name LIKE ? ESCAPE '\\'");
        params.push(likePattern(query.q));
      }
      const blocked = notBlockedBy('g.owner_id', me);
      where.push(blocked.sql);
      params.push(...blocked.params);
      const cond = where.join(' AND ');
      const total = app.db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM groups g WHERE ${cond}`, ...params)!.n;
      const rows = app.db.all<GroupRow & Row>(`${GROUP_SELECT} WHERE ${cond} ORDER BY g.created_at DESC, g.id LIMIT ? OFFSET ?`, ...params, PAGE_SIZE, (query.page - 1) * PAGE_SIZE);
      return { items: rows.map((r) => groupFromRow(r, now, membership(app.db, r.id, me.id))), page: query.page, pageSize: PAGE_SIZE, total };
    },
  });

  route({
    method: 'POST',
    path: '/groups',
    auth: 'user',
    write: true,
    status: 201,
    body: GroupInputSchema,
    handler: ({ body, me, now }) => {
      const limit = entitlements(me.premiumUntil, now).limits.ownedGroups;
      const owned = app.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM groups WHERE owner_id = ?', me.id)!.n;
      if (owned >= limit) throw new ApiError('limit_reached', `Höchstzahl eigener Gruppen erreicht (${limit})`);
      const id = newId();
      const at = now.toISOString();
      app.db.tx(() => {
        app.db.run('INSERT INTO groups (id, name, description, visibility, owner_id, created_at) VALUES (?, ?, ?, ?, ?, ?)', id, body.name, body.description, body.visibility, me.id, at);
        app.db.run("INSERT INTO group_members (group_id, user_id, role, joined_at) VALUES (?, ?, 'owner', ?)", id, me.id, at);
      });
      return groupFromRow(loadGroup(app.db, id)!, now, 'owner');
    },
  });

  route({
    method: 'GET',
    path: '/groups/:id',
    auth: 'user',
    params: IdParams,
    handler: ({ params, me, now }) => {
      const { group, role } = visibleGroup(app, me, params.id);
      const members =
        role !== null || isModerator(me)
          ? app.db
              .all<Row>(
                `SELECT m.role, m.joined_at, ${userCols('u', 'm_')} FROM group_members m JOIN users u ON u.id = m.user_id
                 WHERE m.group_id = ? ORDER BY m.role DESC, m.joined_at, m.rowid`,
                group.id,
              )
              .map((r) => ({ user: summaryFrom(r, 'm_', now), role: r.role as GroupRole, joinedAt: String(r.joined_at) }))
          : null;
      return { ...groupFromRow(group, now, role), members };
    },
  });

  route({
    method: 'POST',
    path: '/groups/:id/join',
    auth: 'user',
    write: true,
    params: IdParams,
    body: JoinGroupRequestSchema,
    handler: ({ params, body, me, now }) => {
      const group = loadGroup(app.db, params.id);
      if (!group || (group.hidden === 1 && !isModerator(me))) throw notFound('Gruppe nicht gefunden');
      const role = membership(app.db, group.id, me.id);
      if (role) return groupFromRow(group, now, role);
      if (group.owner_id && hasBlocked(app.db, group.owner_id, me.id)) throw new ApiError('blocked', 'Beitritt nicht möglich');
      const at = now.toISOString();
      app.db.tx(() => {
        let code: string | null = null;
        if (group.visibility === 'private') {
          code = body.inviteCode ? normalizeCode(body.inviteCode) : null;
          const ok = code && app.db.get('SELECT 1 AS x FROM group_invites WHERE code = ? AND group_id = ? AND uses < max_uses AND expires_at > ?', code, group.id, at);
          if (!ok) throw forbidden('Einladungscode ungültig oder abgelaufen');
        }
        const count = app.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM group_members WHERE group_id = ?', group.id)!.n;
        const limit = memberLimit(app.db, group.owner_id, now);
        if (count >= limit) throw new ApiError('limit_reached', `Die Gruppe ist voll (${limit} Mitglieder)`);
        app.db.run("INSERT INTO group_members (group_id, user_id, role, joined_at) VALUES (?, ?, 'member', ?)", group.id, me.id, at);
        if (code) app.db.run('UPDATE group_invites SET uses = uses + 1 WHERE code = ?', code);
      });
      notify(app, group.owner_id, 'group', `group:${group.id}`);
      return groupFromRow(loadGroup(app.db, group.id)!, now, 'member');
    },
  });

  route({
    method: 'POST',
    path: '/groups/:id/leave',
    auth: 'user',
    params: IdParams,
    handler: ({ params, me }) => {
      const role = membership(app.db, params.id, me.id);
      if (!role) throw notFound('Keine Mitgliedschaft in dieser Gruppe');
      app.db.tx(() => {
        if (role === 'owner') handOverOrDelete(app, params.id, me.id);
        else app.db.run('DELETE FROM group_members WHERE group_id = ? AND user_id = ?', params.id, me.id);
      });
      return { ok: true };
    },
  });

  route({
    method: 'POST',
    path: '/groups/:id/invites',
    auth: 'user',
    write: true,
    status: 201,
    params: IdParams,
    body: GroupInviteInputSchema,
    handler: ({ params, body, me, now }) => {
      const group = ownedGroup(app, me, params.id);
      const code = newInviteCode();
      const expiresAt = new Date(now.getTime() + body.expiresInHours * 3_600_000).toISOString();
      app.db.run(
        'INSERT INTO group_invites (code, group_id, created_by, max_uses, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        code,
        group.id,
        me.id,
        body.maxUses,
        expiresAt,
        now.toISOString(),
      );
      return { groupId: group.id, code, maxUses: body.maxUses, uses: 0, expiresAt, createdAt: now.toISOString() };
    },
  });

  route({
    method: 'DELETE',
    path: '/groups/:id/members/:userId',
    auth: 'user',
    write: true,
    params: z.object({ id: z.string().min(1).max(64), userId: z.string().min(1).max(64) }),
    handler: ({ params, me }) => {
      const group = ownedGroup(app, me, params.id);
      if (params.userId === me.id) throw badRequest('Zum Verlassen der eigenen Gruppe „Verlassen“ verwenden');
      const removed = app.db.run("DELETE FROM group_members WHERE group_id = ? AND user_id = ? AND role = 'member'", group.id, params.userId);
      if (removed === 0) throw notFound('Mitglied nicht gefunden');
      notify(app, params.userId, 'group', `group:${group.id}`);
      return { ok: true };
    },
  });

  route({
    method: 'GET',
    path: '/groups/:id/chat',
    auth: 'user',
    params: IdParams,
    query: CursorQuerySchema,
    handler: ({ params, query, me, now }) => {
      const { group, role } = visibleGroup(app, me, params.id);
      // Chat nur für Mitglieder; Moderation darf zur Prüfung mitlesen (kein E2E, so gekennzeichnet).
      if (!role && !isModerator(me)) throw forbidden('Chat nur für Mitglieder');
      const blocked = notBlockedBy('m.author_id', me);
      const where = `m.group_id = ?${isModerator(me) ? '' : ' AND m.hidden = 0'} AND ${blocked.sql}`;
      const { rows, hasMore } = pageBySeq<ChatRow & Row>(app.db, CHAT_SELECT, 'm', 'chat_messages', where, [group.id, ...blocked.params], query);
      return { items: rows.map((r) => chatFromRow(r, now)), hasMore };
    },
  });

  route({
    method: 'POST',
    path: '/groups/:id/chat',
    auth: 'user',
    write: true,
    status: 201,
    params: IdParams,
    body: ChatMessageInputSchema,
    rateLimit: { max: app.config.rateLimits.chat, timeWindow: 60_000 },
    handler: ({ params, body, me, now }) => {
      const { group, role } = visibleGroup(app, me, params.id);
      if (!role) throw forbidden('Chat nur für Mitglieder');
      const id = newId();
      app.db.run('INSERT INTO chat_messages (id, group_id, author_id, body, created_at) VALUES (?, ?, ?, ?, ?)', id, group.id, me.id, body.body, now.toISOString());
      const recipients = app.db.all<{ user_id: string }>(
        'SELECT user_id FROM group_members WHERE group_id = ? AND user_id <> ? AND user_id NOT IN (SELECT blocker_id FROM blocks WHERE blocked_id = ?)',
        group.id,
        me.id,
        me.id,
      );
      for (const r of recipients) app.bus.publish(r.user_id, { type: 'chat', groupId: group.id, messageId: id });
      return chatFromRow(app.db.get<ChatRow & Row>(`${CHAT_SELECT} WHERE m.id = ?`, id)!, now);
    },
  });
}
