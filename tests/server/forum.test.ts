import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ThreadDetailSchema, ThreadSchema, pageOf } from '@/domain/online/contract';
import { Client, cardInput, makeApp, setRole, user, type TestEnv } from './helpers';

let env: TestEnv;
let anna: Client;
let ben: Client;
beforeEach(async () => {
  env = await makeApp();
  anna = await user(env.app, 'Anna');
  ben = await user(env.app, 'Ben');
});
afterEach(async () => {
  await env.app.close();
});

const thread = (title: string, body = 'Erster Beitrag', extra: Record<string, unknown> = {}) => ({ categoryId: 'cat-general', title, body, ...extra });

describe('Forum', () => {
  it('liefert die vorgegebenen Kategorien (Slugs übersetzt die App)', async () => {
    const r = await new Client(env.app).get('/forum/categories');
    expect(r.body.items.map((c: { slug: string }) => c.slug)).toEqual(['general', 'measuring', 'comparisons', 'competitions', 'app', 'feedback']);
  });

  it('Thema anlegen, antworten, lesen (Seiten zu 20), Antwort benachrichtigt', async () => {
    const t = await anna.post('/forum/threads', thread('Hallo zusammen'));
    expect(t.status).toBe(201);
    ThreadSchema.parse(t.body);
    expect(t.body.postCount).toBe(1);
    for (let i = 0; i < 21; i++) expect((await ben.post(`/forum/threads/${t.body.id}/posts`, { body: `Antwort ${i}` })).status).toBe(201);
    const p1 = await new Client(env.app).get(`/forum/threads/${t.body.id}`);
    const detail = ThreadDetailSchema.parse(p1.body);
    expect(detail.total).toBe(22);
    expect(detail.posts).toHaveLength(20);
    expect(detail.posts[0]!.body).toBe('Erster Beitrag');
    const p2 = await anna.get(`/forum/threads/${t.body.id}?page=2`);
    expect(p2.body.posts).toHaveLength(2);
    const me = await anna.get('/me');
    expect(me.body.unread.notifications).toBe(21);
    const n = await anna.get('/notifications');
    expect(n.body.items[0]).toMatchObject({ kind: 'reply', ref: `thread:${t.body.id}` });
    await anna.post('/notifications/read', {});
    expect((await anna.get('/me')).body.unread.notifications).toBe(0);
    expect((await anna.post('/forum/threads', { title: 'Ohne Ziel', body: 'x' })).status).toBe(400);
  });

  it('nur eigene Beiträge bearbeiten (editedAt) und löschen (weich, „[gelöscht]“)', async () => {
    const t = (await anna.post('/forum/threads', thread('Thema'))).body;
    const post = (await ben.post(`/forum/threads/${t.id}/posts`, { body: 'Mein Beitrag' })).body;
    expect((await anna.patch(`/forum/posts/${post.id}`, { body: 'gefälscht' })).status).toBe(403);
    expect((await anna.del(`/forum/posts/${post.id}`)).status).toBe(403);
    const edited = await ben.patch(`/forum/posts/${post.id}`, { body: 'Korrigiert' });
    expect(edited.status).toBe(200);
    expect(edited.body.body).toBe('Korrigiert');
    expect(edited.body.editedAt).not.toBeNull();
    expect((await ben.del(`/forum/posts/${post.id}`)).status).toBe(200);
    const d = await anna.get(`/forum/threads/${t.id}`);
    const deleted = d.body.posts.find((p: { id: string }) => p.id === post.id);
    expect(deleted).toMatchObject({ body: '[gelöscht]', deleted: true });
    expect((await ben.patch(`/forum/posts/${post.id}`, { body: 'wieder da' })).status).toBe(400);
  });

  it('gesperrte Themen lehnen Antworten ab (außer Moderation); angeheftete zuerst', async () => {
    const mod = await user(env.app, 'Moni');
    setRole(env.app, mod, 'moderator');
    const a = (await anna.post('/forum/threads', thread('Älteres Thema'))).body;
    env.clock.advance(1000);
    const b = (await anna.post('/forum/threads', thread('Neueres Thema'))).body;
    expect((await ben.post(`/mod/threads/${a.id}`, { locked: true })).status).toBe(403);
    const locked = await mod.post(`/mod/threads/${a.id}`, { locked: true, pinned: true });
    expect(locked.body).toMatchObject({ locked: true, pinned: true });
    const reply = await ben.post(`/forum/threads/${a.id}/posts`, { body: 'Noch was' });
    expect(reply.status).toBe(403);
    expect(reply.body.error).toBe('locked');
    expect((await mod.post(`/forum/threads/${a.id}/posts`, { body: 'Hinweis der Moderation' })).status).toBe(201);
    const list = pageOf(ThreadSchema).parse((await ben.get('/forum/threads?categoryId=cat-general')).body);
    expect(list.items.map((t) => t.id)).toEqual([a.id, b.id]);
    const audit = await mod.get('/mod/audit');
    expect(audit.body.items.map((e: { action: string }) => e.action).sort()).toEqual(['thread.lock', 'thread.pin']);
  });

  it('Suche maskiert LIKE-Platzhalter', async () => {
    await anna.post('/forum/threads', thread('100% Baumwolle'));
    await anna.post('/forum/threads', thread('1000 Dinge'));
    await anna.post('/forum/threads', thread('snake_case Fragen'));
    await anna.post('/forum/threads', thread('snakeXcase', 'Inhalt mit Stichwort Messband'));
    const pct = await ben.get(`/forum/threads?q=${encodeURIComponent('100%')}`);
    expect(pct.body.items.map((t: { title: string }) => t.title)).toEqual(['100% Baumwolle']);
    const under = await ben.get(`/forum/threads?q=${encodeURIComponent('snake_case')}`);
    expect(under.body.items.map((t: { title: string }) => t.title)).toEqual(['snake_case Fragen']);
    const body = await ben.get('/forum/threads?q=messband');
    expect(body.body.items.map((t: { title: string }) => t.title)).toEqual(['snakeXcase']);
    expect((await ben.get(`/forum/threads?q=${'x'.repeat(81)}`)).status).toBe(400);
  });

  it('angehängte Karten: nur eigene und veröffentlichte', async () => {
    const own = (await anna.post('/cards', cardInput())).body;
    const priv = (await anna.post('/cards', cardInput({ visibility: 'private', ranked: false }))).body;
    const foreign = (await ben.post('/cards', cardInput())).body;
    expect((await anna.post('/forum/threads', thread('Fremd', 'x', { cardId: foreign.id }))).status).toBe(400);
    expect((await anna.post('/forum/threads', thread('Privat', 'x', { cardId: priv.id }))).status).toBe(400);
    const ok = await anna.post('/forum/threads', thread('Meine Karte', 'Was meint ihr?', { cardId: own.id }));
    expect(ok.status).toBe(201);
    const d = await new Client(env.app).get(`/forum/threads/${ok.body.id}`);
    expect(d.body.posts[0].card.id).toBe(own.id);
    // Wird die Karte später privat, verschwindet sie aus dem Beitrag
    await anna.patch(`/cards/${own.id}`, { visibility: 'private', ranked: false, publishConsent: true });
    expect((await ben.get(`/forum/threads/${ok.body.id}`)).body.posts[0].card).toBeNull();
  });

  it('Blockieren blendet Themen und Beiträge der blockierten Person aus', async () => {
    const t = (await anna.post('/forum/threads', thread('Von Anna'))).body;
    const cara = await user(env.app, 'Cara');
    await cara.post(`/forum/threads/${t.id}/posts`, { body: 'Von Cara' });
    const bt = (await cara.post('/forum/threads', thread('Von Cara'))).body;
    await anna.post(`/blocks/${cara.id}`);
    const list = await anna.get('/forum/threads');
    expect(list.body.items.map((x: { id: string }) => x.id)).toEqual([t.id]);
    const detail = await anna.get(`/forum/threads/${t.id}`);
    expect(detail.body.posts.map((p: { body: string }) => p.body)).toEqual(['Erster Beitrag']);
    expect((await ben.get('/forum/threads')).body.total).toBe(2);
    expect((await anna.get('/blocks')).body.items[0].user.pseudonym).toBe('Cara');
    await anna.del(`/blocks/${cara.id}`);
    expect((await anna.get('/forum/threads')).body.total).toBe(2);
    expect(bt.id).toBeTruthy();
  });

  it('Gruppenthemen privater Gruppen nur für Mitglieder', async () => {
    const g = (await anna.post('/groups', { name: 'Geheimrunde', visibility: 'private' })).body;
    const t = await anna.post('/forum/threads', { groupId: g.id, title: 'Intern', body: 'Nur für uns' });
    expect(t.status).toBe(201);
    expect((await ben.get(`/forum/threads/${t.body.id}`)).status).toBe(404);
    expect((await new Client(env.app).get(`/forum/threads/${t.body.id}`)).status).toBe(404);
    expect((await ben.get(`/forum/threads?groupId=${g.id}`)).status).toBe(404);
    expect((await ben.post(`/forum/threads/${t.body.id}/posts`, { body: 'rein' })).status).toBe(404);
    expect((await ben.post('/forum/threads', { groupId: g.id, title: 'Eindringen', body: 'x' })).status).toBe(404);
    // nicht in der allgemeinen Liste
    expect((await anna.get('/forum/threads')).body.total).toBe(0);
    expect((await anna.get(`/forum/threads?groupId=${g.id}`)).body.total).toBe(1);
    // öffentliche Gruppe: lesen ja, schreiben nur Mitglieder
    const pg = (await ben.post('/groups', { name: 'Offene Runde', visibility: 'public' })).body;
    const pt = (await ben.post('/forum/threads', { groupId: pg.id, title: 'Offen', body: 'Hallo' })).body;
    expect((await anna.get(`/forum/threads/${pt.id}`)).status).toBe(200);
    expect((await anna.post(`/forum/threads/${pt.id}/posts`, { body: 'Ich auch' })).status).toBe(403);
  });
});
