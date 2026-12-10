/** Öffentliche Profile, Schlüssel für Direktnachrichten, Blockieren, Benachrichtigungen. */
import { z } from 'zod';
import { PAGE_SIZE, PageQuerySchema, PseudonymSchema, ReadNotificationsSchema } from '@/domain/online/contract';
import type { AppContext } from '../context';
import { placeholders, type Row } from '../db/database';
import { badRequest, notFound } from '../http/errors';
import type { Router } from '../http/route';
import { pseudonymKey } from '../security/crypto';
import { visibleCardsSql } from '../services/cards';
import { hasBlocked, summary, summaryFrom, userById, userCols, type UserRow } from '../services/users';

const IdParams = z.object({ id: z.string().min(1).max(64) });
const UserIdParams = z.object({ userId: z.string().min(1).max(64) });

export function userRoutes(route: Router, app: AppContext): void {
  route({
    method: 'GET',
    path: '/users/:pseudonym',
    auth: 'public',
    params: z.object({ pseudonym: PseudonymSchema }),
    handler: ({ params, viewer, now }) => {
      const u = app.db.get<UserRow>('SELECT * FROM users WHERE pseudonym_key = ?', pseudonymKey(params.pseudonym));
      const self = !!viewer && viewer.id === u?.id;
      // Private Profile und „nur Mitglieder“ für Abgemeldete: wie nicht vorhanden (keine Bestätigung der Existenz).
      if (!u || (!self && (u.profile_visibility === 'private' || (u.profile_visibility === 'members' && !viewer)))) throw notFound('Profil nicht gefunden');
      if (viewer && !self && hasBlocked(app.db, u.id, viewer.id)) throw notFound('Profil nicht gefunden');
      const vis = visibleCardsSql(viewer);
      const cardCount = app.db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM cards c WHERE c.owner_id = ? AND ${vis.sql}`, u.id, ...vis.params)!.n;
      return { user: summary(u, now), bio: u.bio, createdAt: u.created_at, cardCount };
    },
  });

  route({
    method: 'GET',
    path: '/users/:id/key',
    auth: 'user',
    params: IdParams,
    handler: ({ params }) => {
      const u = userById(app.db, params.id);
      if (!u) throw notFound('Konto nicht gefunden');
      // Öffentliche Schlüssel sind nicht geheim: auch bei Blockierung lieferbar, damit der bisherige Verlauf lesbar bleibt.
      // Die Blockierung verhindert das Senden (POST /messages) – und wird erst dort offengelegt.
      return { userId: u.id, publicKey: JSON.parse(u.public_key) };
    },
  });

  route({
    method: 'GET',
    path: '/blocks',
    ageExempt: true,
    auth: 'user',
    handler: ({ me, now }) => ({
      items: app.db
        .all<Row>(`SELECT b.created_at, ${userCols('u', 'b_')} FROM blocks b JOIN users u ON u.id = b.blocked_id WHERE b.blocker_id = ? ORDER BY b.created_at DESC`, me.id)
        .map((r) => ({ user: summaryFrom(r, 'b_', now), createdAt: String(r.created_at) })),
    }),
  });

  route({
    method: 'POST',
    path: '/blocks/:userId',
    ageExempt: true,
    auth: 'user',
    status: 201,
    params: UserIdParams,
    handler: ({ params, me, now }) => {
      if (params.userId === me.id) throw badRequest('Das eigene Konto kann nicht blockiert werden');
      const u = userById(app.db, params.userId);
      if (!u) throw notFound('Konto nicht gefunden');
      app.db.run('INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', me.id, u.id, now.toISOString());
      const row = app.db.get<{ created_at: string }>('SELECT created_at FROM blocks WHERE blocker_id = ? AND blocked_id = ?', me.id, u.id)!;
      return { user: summary(u, now), createdAt: row.created_at };
    },
  });

  route({
    method: 'DELETE',
    path: '/blocks/:userId',
    ageExempt: true,
    auth: 'user',
    params: UserIdParams,
    handler: ({ params, me }) => {
      app.db.run('DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?', me.id, params.userId);
      return { ok: true };
    },
  });

  route({
    method: 'GET',
    path: '/notifications',
    ageExempt: true,
    auth: 'user',
    query: PageQuerySchema,
    handler: ({ me, query }) => {
      const total = app.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ?', me.id)!.n;
      const items = app.db
        .all<{ id: string; kind: 'reply' | 'report' | 'moderation' | 'group'; ref: string; created_at: string; read_at: string | null }>(
          'SELECT id, kind, ref, created_at, read_at FROM notifications WHERE user_id = ? ORDER BY seq DESC LIMIT ? OFFSET ?',
          me.id,
          PAGE_SIZE,
          (query.page - 1) * PAGE_SIZE,
        )
        .map((n) => ({ id: n.id, kind: n.kind, ref: n.ref, createdAt: n.created_at, readAt: n.read_at }));
      return { items, page: query.page, pageSize: PAGE_SIZE, total };
    },
  });

  route({
    method: 'POST',
    path: '/notifications/read',
    ageExempt: true,
    auth: 'user',
    body: ReadNotificationsSchema,
    handler: ({ me, body, now }) => {
      const at = now.toISOString();
      if (body.ids && body.ids.length > 0) {
        app.db.run(`UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL AND id IN (${placeholders(body.ids.length)})`, at, me.id, ...body.ids);
      } else {
        app.db.run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', at, me.id);
      }
      return { ok: true };
    },
  });
}
