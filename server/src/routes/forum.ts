/** Forum: Kategorien, Themen (Kategorie oder Gruppe), Beiträge, Suche. Nicht Ende-zu-Ende verschlüsselt (Moderation). */
import { z } from 'zod';
import { PAGE_SIZE, PageQuerySchema, PostInputSchema, ThreadInputSchema, ThreadListQuerySchema } from '@/domain/online/contract';
import type { AppContext, Viewer } from '../context';
import { likePattern, type Param, type Row } from '../db/database';
import { ApiError, badRequest, forbidden, notFound } from '../http/errors';
import { isModerator, type Router } from '../http/route';
import { newId } from '../security/crypto';
import { loadCard } from '../services/cards';
import { DELETED_BODY, POST_SELECT, postFromRow, readableThread, THREAD_SELECT, threadFromRow, loadThread, type PostRow, type ThreadRow } from '../services/forum';
import { canSeeGroup, loadGroup, membership } from '../services/groups';
import { notify } from '../services/notify';
import { hasBlocked, notBlockedBy } from '../services/users';

const IdParams = z.object({ id: z.string().min(1).max(64) });

/** Angehängte Karte: nur eigene, nicht private und nicht ausgeblendete Karten. */
function checkAttachableCard(app: AppContext, me: Viewer, cardId: string | undefined): string | null {
  if (!cardId) return null;
  const c = loadCard(app, cardId);
  if (!c || c.owner_id !== me.id || c.visibility === 'private' || c.hidden === 1) {
    throw badRequest('Nur eigene, veröffentlichte Modellkarten können angehängt werden');
  }
  return c.id;
}

function loadPost(app: AppContext, viewer: Viewer, id: string): PostRow & Row {
  const post = app.db.get<PostRow & Row>(`${POST_SELECT} WHERE p.id = ?`, id);
  if (!post || (post.hidden === 1 && !isModerator(viewer))) throw notFound('Beitrag nicht gefunden');
  readableThread(app, viewer, post.thread_id);
  return post;
}

export function forumRoutes(route: Router, app: AppContext): void {
  const postLimit = { max: app.config.rateLimits.posts, timeWindow: 60_000 };

  route({
    method: 'GET',
    path: '/forum/categories',
    auth: 'public',
    handler: () => ({ items: app.db.all<{ id: string; slug: string; position: number }>('SELECT id, slug, position FROM forum_categories ORDER BY position') }),
  });

  route({
    method: 'GET',
    path: '/forum/threads',
    auth: 'public',
    query: ThreadListQuerySchema,
    handler: ({ query, viewer, now }) => {
      const where: string[] = [];
      const params: Param[] = [];
      if (query.groupId) {
        const g = loadGroup(app.db, query.groupId);
        if (!g || !canSeeGroup(viewer, g, membership(app.db, g.id, viewer?.id))) throw notFound('Gruppe nicht gefunden');
        where.push('t.group_id = ?');
        params.push(g.id);
      } else if (query.categoryId) {
        where.push('t.category_id = ?');
        params.push(query.categoryId);
      } else {
        where.push('t.category_id IS NOT NULL');
      }
      if (!isModerator(viewer)) where.push('t.hidden = 0');
      const blocked = notBlockedBy('t.author_id', viewer);
      where.push(blocked.sql);
      params.push(...blocked.params);
      if (query.q) {
        const pattern = likePattern(query.q);
        where.push(
          `(t.title LIKE ? ESCAPE '\\' OR EXISTS (SELECT 1 FROM posts p WHERE p.thread_id = t.id AND p.hidden = 0 AND p.deleted = 0 AND p.body LIKE ? ESCAPE '\\'))`,
        );
        params.push(pattern, pattern);
      }
      const cond = where.join(' AND ');
      const total = app.db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM threads t WHERE ${cond}`, ...params)!.n;
      const rows = app.db.all<ThreadRow & Row>(
        `${THREAD_SELECT} WHERE ${cond} ORDER BY t.pinned DESC, t.last_post_at DESC, t.id LIMIT ? OFFSET ?`,
        ...params,
        PAGE_SIZE,
        (query.page - 1) * PAGE_SIZE,
      );
      return { items: rows.map((r) => threadFromRow(r, now)), page: query.page, pageSize: PAGE_SIZE, total };
    },
  });

  route({
    method: 'POST',
    path: '/forum/threads',
    auth: 'user',
    write: true,
    status: 201,
    body: ThreadInputSchema,
    rateLimit: postLimit,
    handler: ({ body, me, now }) => {
      if (body.categoryId && !app.db.get('SELECT 1 AS x FROM forum_categories WHERE id = ?', body.categoryId)) throw notFound('Kategorie nicht gefunden');
      if (body.groupId) {
        const g = loadGroup(app.db, body.groupId);
        const role = membership(app.db, body.groupId, me.id);
        if (!g || !canSeeGroup(me, g, role)) throw notFound('Gruppe nicht gefunden');
        if (!role) throw forbidden('Nur Mitglieder können in der Gruppe schreiben');
      }
      const cardId = checkAttachableCard(app, me, body.cardId);
      const id = newId();
      const at = now.toISOString();
      app.db.tx(() => {
        app.db.run(
          'INSERT INTO threads (id, category_id, group_id, title, author_id, created_at, last_post_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          id,
          body.categoryId ?? null,
          body.groupId ?? null,
          body.title,
          me.id,
          at,
          at,
        );
        app.db.run('INSERT INTO posts (id, thread_id, author_id, body, card_id, created_at) VALUES (?, ?, ?, ?, ?, ?)', newId(), id, me.id, body.body, cardId, at);
      });
      return threadFromRow(loadThread(app, id)!, now);
    },
  });

  route({
    method: 'GET',
    path: '/forum/threads/:id',
    auth: 'public',
    params: IdParams,
    query: PageQuerySchema,
    handler: ({ params, query, viewer, now }) => {
      const { thread } = readableThread(app, viewer, params.id);
      const blocked = notBlockedBy('p.author_id', viewer);
      const cond = `p.thread_id = ?${isModerator(viewer) ? '' : ' AND p.hidden = 0'} AND ${blocked.sql}`;
      const total = app.db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM posts p WHERE ${cond}`, thread.id, ...blocked.params)!.n;
      const rows = app.db.all<PostRow & Row>(`${POST_SELECT} WHERE ${cond} ORDER BY p.seq LIMIT ? OFFSET ?`, thread.id, ...blocked.params, PAGE_SIZE, (query.page - 1) * PAGE_SIZE);
      return { thread: threadFromRow(thread, now), posts: rows.map((r) => postFromRow(app, viewer, r)), page: query.page, pageSize: PAGE_SIZE, total };
    },
  });

  route({
    method: 'POST',
    path: '/forum/threads/:id/posts',
    auth: 'user',
    write: true,
    status: 201,
    params: IdParams,
    body: PostInputSchema,
    rateLimit: postLimit,
    handler: ({ params, body, me, now }) => {
      const { thread, groupRole } = readableThread(app, me, params.id);
      if (thread.group_id && !groupRole) throw forbidden('Nur Mitglieder können in der Gruppe schreiben');
      if (thread.locked === 1 && !isModerator(me)) throw new ApiError('locked', 'Thema ist gesperrt');
      const cardId = checkAttachableCard(app, me, body.cardId);
      const id = newId();
      const at = now.toISOString();
      app.db.tx(() => {
        app.db.run('INSERT INTO posts (id, thread_id, author_id, body, card_id, created_at) VALUES (?, ?, ?, ?, ?, ?)', id, thread.id, me.id, body.body, cardId, at);
        app.db.run('UPDATE threads SET last_post_at = ? WHERE id = ?', at, thread.id);
      });
      if (thread.author_id && thread.author_id !== me.id && !hasBlocked(app.db, thread.author_id, me.id)) notify(app, thread.author_id, 'reply', `thread:${thread.id}`);
      return postFromRow(app, me, app.db.get<PostRow & Row>(`${POST_SELECT} WHERE p.id = ?`, id)!);
    },
  });

  route({
    method: 'PATCH',
    path: '/forum/posts/:id',
    auth: 'user',
    write: true,
    params: IdParams,
    body: PostInputSchema,
    rateLimit: postLimit,
    handler: ({ params, body, me, now }) => {
      const post = loadPost(app, me, params.id);
      if (post.author_id !== me.id) throw forbidden('Nur eigene Beiträge können bearbeitet werden');
      if (post.deleted === 1) throw badRequest('Gelöschte Beiträge können nicht bearbeitet werden');
      const thread = loadThread(app, post.thread_id)!;
      if (thread.locked === 1 && !isModerator(me)) throw new ApiError('locked', 'Thema ist gesperrt');
      // Bearbeiten ersetzt Text und angehängte Karte (ohne cardId: Karte entfernen).
      const cardId = checkAttachableCard(app, me, body.cardId);
      app.db.run('UPDATE posts SET body = ?, card_id = ?, edited_at = ? WHERE id = ?', body.body, cardId, now.toISOString(), post.id);
      return postFromRow(app, me, app.db.get<PostRow & Row>(`${POST_SELECT} WHERE p.id = ?`, post.id)!);
    },
  });

  route({
    method: 'DELETE',
    path: '/forum/posts/:id',
    auth: 'user',
    write: true,
    params: IdParams,
    handler: ({ params, me, now }) => {
      const post = loadPost(app, me, params.id);
      if (post.author_id !== me.id) throw forbidden('Nur eigene Beiträge können gelöscht werden');
      app.db.run('UPDATE posts SET body = ?, card_id = NULL, deleted = 1, edited_at = ? WHERE id = ?', DELETED_BODY, now.toISOString(), post.id);
      return { ok: true };
    },
  });
}
