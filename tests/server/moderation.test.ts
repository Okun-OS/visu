import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AuditEntrySchema, ModUserResultSchema, ReportSchema, pageOf } from '@/domain/online/contract';
import { Client, DAY, cardInput, makeApp, setRole, user, type TestEnv } from './helpers';

let env: TestEnv;
let anna: Client;
let ben: Client;
let mod: Client;
beforeEach(async () => {
  env = await makeApp();
  anna = await user(env.app, 'Anna');
  ben = await user(env.app, 'Ben');
  mod = await user(env.app, 'Moni');
  setRole(env.app, mod, 'moderator');
});
afterEach(async () => {
  await env.app.close();
});

describe('Melden', () => {
  it('Meldung ist idempotent je Person und Ziel; Ziel muss sichtbar sein', async () => {
    const t = (await ben.post('/forum/threads', { categoryId: 'cat-general', title: 'Grenzwertig', body: 'Inhalt' })).body;
    const r1 = await anna.post('/reports', { target: { type: 'thread', id: t.id }, reason: 'harassment', details: 'beleidigend' });
    expect(r1.status).toBe(201);
    expect(ReportSchema.parse(r1.body)).toMatchObject({ status: 'open', reporter: { pseudonym: 'Anna' } });
    const r2 = await anna.post('/reports', { target: { type: 'thread', id: t.id }, reason: 'spam' });
    expect(r2.status).toBe(200);
    expect(r2.body.id).toBe(r1.body.id);
    expect((await anna.post('/reports', { target: { type: 'thread', id: 'gibtsnicht' }, reason: 'spam' })).status).toBe(404);
    expect((await ben.post('/reports', { target: { type: 'thread', id: t.id }, reason: 'spam' })).status).toBe(400);
    expect((await anna.post('/reports', { target: { type: 'thread', id: t.id }, reason: 'spam', excerpt: 'nur bei DMs' })).status).toBe(400);
    const priv = (await ben.post('/groups', { name: 'Geheim', visibility: 'private' })).body;
    expect((await anna.post('/reports', { target: { type: 'group', id: priv.id }, reason: 'spam' })).status).toBe(404);
  });

  it('Direktnachrichten: nur Beteiligte melden, mit freiwilligem Klartext-Auszug', async () => {
    const dm = (await ben.post('/messages', { to: anna.id, iv: 'AAAAAAAAAAAAAAAA', ct: 'Q2hpZmZyZQ==' })).body;
    const cara = await user(env.app, 'Cara');
    expect((await cara.post('/reports', { target: { type: 'message', id: dm.id }, reason: 'harassment' })).status).toBe(404);
    const r = await anna.post('/reports', { target: { type: 'message', id: dm.id }, reason: 'harassment', excerpt: 'Klartext laut Meldender' });
    expect(r.body.excerpt).toBe('Klartext laut Meldender');
    const resolved = await mod.post(`/mod/reports/${r.body.id}`, { status: 'actioned', action: 'deleteContent', note: 'gelöscht' });
    expect(resolved.status).toBe(200);
    expect(env.app.visu.db.get('SELECT 1 AS x FROM direct_messages WHERE id = ?', dm.id)).toBeUndefined();
  });

  it('Meldungen sind ratenbegrenzt', async () => {
    await env.app.close();
    env = await makeApp({ rateLimits: { global: 1000, prelogin: 1000, login: 1000, register: 1000, reports: 2, messages: 1000, posts: 1000, chat: 1000, verifications: 1000, vault: 1000, recover: 1000 } });
    const a = await user(env.app, 'Anna');
    const b = await user(env.app, 'Ben');
    const cards = [];
    for (let i = 0; i < 3; i++) cards.push((await b.post('/cards', cardInput())).body.id);
    expect((await a.post('/reports', { target: { type: 'card', id: cards[0] }, reason: 'spam' })).status).toBe(201);
    expect((await a.post('/reports', { target: { type: 'card', id: cards[1] }, reason: 'spam' })).status).toBe(201);
    const limited = await a.post('/reports', { target: { type: 'card', id: cards[2] }, reason: 'spam' });
    expect(limited.status).toBe(429);
    expect(limited.body.error).toBe('rate_limited');
  });
});

describe('Moderation', () => {
  it('Meldung → Ausblenden: Inhalt für Normalnutzer unsichtbar, Audit-Eintrag, Benachrichtigungen', async () => {
    const t = (await ben.post('/forum/threads', { categoryId: 'cat-general', title: 'Thema', body: 'Start' })).body;
    const post = (await ben.post(`/forum/threads/${t.id}/posts`, { body: 'unangemessen' })).body;
    const report = (await anna.post('/reports', { target: { type: 'post', id: post.id }, reason: 'hate', details: 'Hetze' })).body;
    expect((await anna.get('/mod/reports')).status).toBe(403);
    const open = pageOf(ReportSchema).parse((await mod.get('/mod/reports?status=open')).body);
    expect(open.items.map((r) => r.id)).toEqual([report.id]);
    const res = await mod.post(`/mod/reports/${report.id}`, { status: 'actioned', action: 'hide', note: 'Regel 3' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'actioned', note: 'Regel 3' });
    expect(res.body.resolvedAt).not.toBeNull();
    expect((await mod.post(`/mod/reports/${report.id}`, { status: 'dismissed' })).status).toBe(409);

    const forAnna = (await anna.get(`/forum/threads/${t.id}`)).body;
    expect(forAnna.posts.map((p: { id: string }) => p.id)).not.toContain(post.id);
    const forMod = (await mod.get(`/forum/threads/${t.id}`)).body;
    expect(forMod.posts.find((p: { id: string }) => p.id === post.id)).toMatchObject({ hidden: true });
    expect((await ben.patch(`/forum/posts/${post.id}`, { body: 'neu' })).status).toBe(404);

    const audit = pageOf(AuditEntrySchema).parse((await mod.get('/mod/audit')).body);
    expect(audit.items.map((e) => e.action)).toEqual(['report.actioned', 'post.hide']);
    expect(audit.items[1]).toMatchObject({ actor: { pseudonym: 'Moni' }, target: `post:${post.id}`, note: 'Regel 3' });
    expect((await anna.get('/mod/audit')).status).toBe(403);
    const annaNotes = (await anna.get('/notifications')).body.items;
    expect(annaNotes[0]).toMatchObject({ kind: 'report', ref: `report:${report.id}` });
    const benNotes = (await ben.get('/notifications')).body.items;
    expect(benNotes.some((n: { kind: string; ref: string }) => n.kind === 'moderation' && n.ref === `post:${post.id}`)).toBe(true);
    expect((await mod.get('/mod/reports?status=open')).body.total).toBe(0);
  });

  it('ausgeblendete Themen und Karten nur für Moderation (Karte zusätzlich für Eigentümer)', async () => {
    const t = (await ben.post('/forum/threads', { categoryId: 'cat-general', title: 'Weg damit', body: 'x' })).body;
    await mod.post(`/mod/threads/${t.id}`, { hidden: true });
    expect((await anna.get(`/forum/threads/${t.id}`)).status).toBe(404);
    expect((await anna.get('/forum/threads')).body.total).toBe(0);
    expect((await mod.get('/forum/threads')).body.items[0]).toMatchObject({ id: t.id, hidden: true });
    const card = (await ben.post('/cards', cardInput())).body;
    const hidden = await mod.post(`/mod/cards/${card.id}`, { hidden: true });
    expect(hidden.body.hidden).toBe(true);
    expect((await anna.get(`/cards/${card.id}`)).status).toBe(404);
    expect((await new Client(env.app).get('/rankings?metric=length')).body.total).toBe(0);
    expect((await ben.get(`/cards/${card.id}`)).body.hidden).toBe(true);
    expect((await mod.post(`/mod/cards/${card.id}`, { pinned: true })).status).toBe(400);
    const g = (await ben.post('/groups', { name: 'Runde', visibility: 'public' })).body;
    await anna.post(`/groups/${g.id}/join`, {});
    const msg = (await ben.post(`/groups/${g.id}/chat`, { body: 'unpassend' })).body;
    expect((await mod.post(`/mod/chat/${msg.id}`, { hidden: true })).body.hidden).toBe(true);
    expect((await anna.get(`/groups/${g.id}/chat`)).body.items).toEqual([]);
    expect((await mod.get(`/groups/${g.id}/chat`)).body.items).toHaveLength(1);
  });

  it('Sperre per Meldung: gesperrte Konten lesen, schreiben aber nicht', async () => {
    const card = (await ben.post('/cards', cardInput())).body;
    const report = (await anna.post('/reports', { target: { type: 'card', id: card.id }, reason: 'impersonation' })).body;
    await mod.post(`/mod/reports/${report.id}`, { status: 'actioned', action: 'suspendUser', suspendDays: 3, note: 'Identitätstäuschung' });
    const me = (await ben.get('/me')).body;
    expect(me.suspendedUntil).not.toBeNull();
    expect((await ben.get('/cards')).status).toBe(200);
    const write = await ben.post('/forum/threads', { categoryId: 'cat-general', title: 'Hallo', body: 'x' });
    expect(write.status).toBe(403);
    expect(write.body.error).toBe('suspended');
    expect((await ben.post('/messages', { to: anna.id, iv: 'AAAAAAAAAAAAAAAA', ct: 'Q2hp' })).body.error).toBe('suspended');
    expect((await ben.post(`/blocks/${anna.id}`)).status).toBe(201); // Schutzfunktionen bleiben nutzbar
    const audit = (await mod.get('/mod/audit')).body.items.map((e: { action: string }) => e.action);
    expect(audit).toContain('user.suspend');
    env.clock.advance(4 * DAY);
    expect((await ben.post('/forum/threads', { categoryId: 'cat-general', title: 'Wieder da', body: 'x' })).status).toBe(201);
  });

  it('Rollen und Premium nur durch Admins; Moderation sperrt keine Moderations-/Admin-Konten', async () => {
    const admin = await user(env.app, 'Chefin');
    setRole(env.app, admin, 'admin');
    expect((await mod.post(`/mod/users/${ben.id}`, { role: 'moderator' })).status).toBe(403);
    expect((await mod.post(`/mod/users/${ben.id}`, { premiumUntil: '2030-01-01T00:00:00.000Z' })).status).toBe(403);
    expect((await mod.post(`/mod/users/${admin.id}`, { suspendedUntil: '2030-01-01T00:00:00.000Z' })).status).toBe(403);
    expect((await mod.post(`/mod/users/${mod.id}`, { suspendedUntil: '2030-01-01T00:00:00.000Z' })).status).toBe(403);
    expect((await anna.post(`/mod/users/${ben.id}`, { suspendedUntil: '2030-01-01T00:00:00.000Z' })).status).toBe(403);
    const s = await mod.post(`/mod/users/${ben.id}`, { suspendedUntil: '2027-02-01T00:00:00.000Z', note: 'Spam' });
    expect(ModUserResultSchema.parse(s.body).suspendedUntil).toBe('2027-02-01T00:00:00.000Z');
    const lift = await mod.post(`/mod/users/${ben.id}`, { suspendedUntil: null });
    expect(lift.body.suspendedUntil).toBeNull();
    const promote = await admin.post(`/mod/users/${ben.id}`, { role: 'moderator', note: 'Team' });
    expect(promote.body.user.role).toBe('moderator');
    expect((await admin.post(`/mod/users/${admin.id}`, { role: 'user' })).status).toBe(403);
    expect((await admin.post(`/mod/users/${ben.id}`, { suspendedUntil: 'kein Datum!' })).status).toBe(400);
    const actions = (await admin.get('/mod/audit')).body.items.map((e: { action: string }) => e.action);
    expect(actions).toEqual(['user.role', 'user.unsuspend', 'user.suspend']);
  });
});
