/**
 * Direktnachrichten (Ende-zu-Ende verschlüsselt: der Server speichert nur IV und Chiffretext und entschlüsselt nie)
 * und Server-Sent Events (`GET /events`).
 */
import type { OutgoingHttpHeaders } from 'node:http';
import { z } from 'zod';
import { CursorQuerySchema, DirectMessageInputSchema } from '@/domain/online/contract';
import type { AppContext } from '../context';
import type { Row } from '../db/database';
import { ApiError, badRequest, notFound } from '../http/errors';
import type { Router } from '../http/route';
import { newId } from '../security/crypto';
import type { ServerEvent } from '../events/bus';
import { dmFromRow, pageBySeq, type DmRow } from '../services/messages';
import { blockedEitherWay, summaryFrom, userById, userCols } from '../services/users';

const PeerParams = z.object({ peerId: z.string().min(1).max(64) });

export function messageRoutes(route: Router, app: AppContext): void {
  route({
    method: 'GET',
    path: '/conversations',
    auth: 'user',
    handler: ({ me, now }) => {
      const rows = app.db.all<Row & { last_at: string; unread: number }>(
        `SELECT c.last_at, c.unread, ${userCols('u', 'p_')} FROM (
           SELECT CASE WHEN sender_id = ? THEN recipient_id ELSE sender_id END AS peer,
                  MAX(seq) AS last_seq, MAX(created_at) AS last_at,
                  SUM(CASE WHEN recipient_id = ? AND read_at IS NULL THEN 1 ELSE 0 END) AS unread
           FROM direct_messages WHERE sender_id = ? OR recipient_id = ? GROUP BY peer
         ) c JOIN users u ON u.id = c.peer ORDER BY c.last_seq DESC LIMIT 200`,
        me.id,
        me.id,
        me.id,
        me.id,
      );
      return { items: rows.map((r) => ({ peer: summaryFrom(r, 'p_', now), lastAt: r.last_at, unread: r.unread })) };
    },
  });

  route({
    method: 'GET',
    path: '/conversations/:peerId/messages',
    auth: 'user',
    params: PeerParams,
    query: CursorQuerySchema,
    handler: ({ params, query, me }) => {
      const where = '((d.sender_id = ? AND d.recipient_id = ?) OR (d.sender_id = ? AND d.recipient_id = ?))';
      const { rows, hasMore } = pageBySeq<DmRow>(app.db, 'SELECT d.* FROM direct_messages d', 'd', 'direct_messages', where, [me.id, params.peerId, params.peerId, me.id], query);
      return { items: rows.map(dmFromRow), hasMore };
    },
  });

  route({
    method: 'POST',
    path: '/messages',
    auth: 'user',
    write: true,
    status: 201,
    body: DirectMessageInputSchema,
    rateLimit: { max: app.config.rateLimits.messages, timeWindow: 60_000 },
    handler: ({ body, me, now }) => {
      if (body.to === me.id) throw badRequest('Nachrichten an sich selbst sind nicht möglich');
      const recipient = userById(app.db, body.to);
      if (!recipient) throw notFound('Konto nicht gefunden');
      if (blockedEitherWay(app.db, me.id, recipient.id)) throw new ApiError('blocked', 'Nachrichten sind wegen einer Blockierung nicht möglich');
      const id = newId();
      app.db.run('INSERT INTO direct_messages (id, sender_id, recipient_id, iv, ct, created_at) VALUES (?, ?, ?, ?, ?, ?)', id, me.id, recipient.id, body.iv, body.ct, now.toISOString());
      app.bus.publish(recipient.id, { type: 'message', from: me.id, messageId: id });
      return dmFromRow(app.db.get<DmRow>('SELECT * FROM direct_messages WHERE id = ?', id)!);
    },
  });

  route({
    method: 'POST',
    path: '/conversations/:peerId/read',
    auth: 'user',
    params: PeerParams,
    handler: ({ params, me, now }) => {
      app.db.run('UPDATE direct_messages SET read_at = ? WHERE sender_id = ? AND recipient_id = ? AND read_at IS NULL', now.toISOString(), params.peerId, me.id);
      return { ok: true };
    },
  });

  route({
    method: 'GET',
    path: '/events',
    auth: 'user',
    // Nur IDs/Benachrichtigungsarten – auch vor der Altersbestätigung (ADR-0019), damit die App den Status nachzieht
    ageExempt: true,
    handler: ({ me, reply }) => {
      if (app.bus.count(me.id) >= app.config.maxStreamsPerUser) throw new ApiError('rate_limited', 'Zu viele offene Ereignisverbindungen');
      const headers: OutgoingHttpHeaders = {
        ...(reply.getHeaders() as OutgoingHttpHeaders),
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-store',
        connection: 'keep-alive',
        'x-accel-buffering': 'no',
      };
      reply.hijack();
      const raw = reply.raw;
      raw.writeHead(200, headers);
      raw.write('retry: 5000\n\n');
      const send = (e: ServerEvent) => {
        raw.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
      };
      const unsubscribe = app.bus.subscribe(me.id, send);
      const timer = setInterval(() => send({ type: 'ping' }), app.config.pingIntervalMs);
      timer.unref();
      const close = () => {
        clearInterval(timer);
        unsubscribe();
        app.streams.delete(close);
        if (!raw.writableEnded) raw.end();
      };
      app.streams.add(close);
      raw.on('close', close);
      return reply;
    },
  });
}
