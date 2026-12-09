import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ChatPageSchema, GroupDetailSchema, GroupInviteSchema, GroupSchema, pageOf } from '@/domain/online/contract';
import type { ServerEvent } from '@/server/src/events/bus';
import { Client, DAY, makeApp, setRole, user, type TestEnv } from './helpers';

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

describe('Gruppen', () => {
  it('anlegen mit Grenze, öffentlich beitreten, Liste und Details', async () => {
    const g = await anna.post('/groups', { name: 'Messrunde', description: 'Austausch', visibility: 'public' });
    expect(g.status).toBe(201);
    expect(GroupSchema.parse(g.body)).toMatchObject({ myRole: 'owner', memberCount: 1 });
    const second = await anna.post('/groups', { name: 'Zweite', visibility: 'public' });
    expect(second.body.error).toBe('limit_reached');
    expect((await new Client(env.app).get('/groups')).status).toBe(401);
    const list = pageOf(GroupSchema).parse((await ben.get('/groups')).body);
    expect(list.items[0]).toMatchObject({ name: 'Messrunde', myRole: null });
    const preview = GroupDetailSchema.parse((await ben.get(`/groups/${g.body.id}`)).body);
    expect(preview.members).toBeNull();
    const join = await ben.post(`/groups/${g.body.id}/join`, {});
    expect(join.body).toMatchObject({ myRole: 'member', memberCount: 2 });
    const detail = GroupDetailSchema.parse((await ben.get(`/groups/${g.body.id}`)).body);
    expect(detail.members!.map((m) => [m.user.pseudonym, m.role])).toEqual([
      ['Anna', 'owner'],
      ['Ben', 'member'],
    ]);
    expect((await ben.get('/groups?mine=true')).body.total).toBe(1);
    expect((await ben.get('/groups?q=mess')).body.total).toBe(1);
    expect((await anna.get('/me')).body.unread.notifications).toBe(1);
  });

  it('private Gruppen: unsichtbar, Beitritt nur mit gültigem Code (einmalig/ablaufend)', async () => {
    const g = (await anna.post('/groups', { name: 'Geheim', visibility: 'private' })).body;
    expect((await ben.get('/groups')).body.total).toBe(0);
    expect((await ben.get(`/groups/${g.id}`)).status).toBe(404);
    expect((await ben.post(`/groups/${g.id}/join`, {})).status).toBe(403);
    expect((await ben.post(`/groups/${g.id}/invites`, {})).status).toBe(404);
    const inv = await anna.post(`/groups/${g.id}/invites`, {});
    expect(inv.status).toBe(201);
    const invite = GroupInviteSchema.parse(inv.body);
    expect(invite.maxUses).toBe(1);
    expect((await ben.post(`/groups/${g.id}/join`, { inviteCode: 'FALSCH1234' })).status).toBe(403);
    expect((await ben.post(`/groups/${g.id}/join`, { inviteCode: invite.code.toLowerCase() })).status).toBe(200);
    const cara = await user(env.app, 'Cara');
    const used = await cara.post(`/groups/${g.id}/join`, { inviteCode: invite.code });
    expect(used.status).toBe(403);
    const multi = (await anna.post(`/groups/${g.id}/invites`, { maxUses: 5, expiresInHours: 1 })).body;
    env.clock.advance(2 * 3_600_000);
    expect((await cara.post(`/groups/${g.id}/join`, { inviteCode: multi.code })).status).toBe(403);
    const fresh = (await anna.post(`/groups/${g.id}/invites`, { maxUses: 5 })).body;
    expect((await cara.post(`/groups/${g.id}/join`, { inviteCode: fresh.code })).status).toBe(200);
    expect((await cara.get(`/groups/${g.id}`)).body.memberCount).toBe(3);
  });

  it('Eigentümerin entfernt Mitglieder; Verlassen übergibt den Besitz an das älteste Mitglied', async () => {
    const g = (await anna.post('/groups', { name: 'Runde', visibility: 'public' })).body;
    const cara = await user(env.app, 'Cara');
    await ben.post(`/groups/${g.id}/join`, {});
    env.clock.advance(1000);
    await cara.post(`/groups/${g.id}/join`, {});
    expect((await ben.del(`/groups/${g.id}/members/${cara.id}`)).status).toBe(403);
    expect((await anna.del(`/groups/${g.id}/members/${cara.id}`)).status).toBe(200);
    expect((await cara.get(`/groups/${g.id}`)).body.myRole).toBeNull();
    await cara.post(`/groups/${g.id}/join`, {});
    expect((await anna.post(`/groups/${g.id}/leave`)).status).toBe(200);
    const after = (await ben.get(`/groups/${g.id}`)).body;
    expect(after.owner.pseudonym).toBe('Ben');
    expect(after.myRole).toBe('owner');
    await cara.post(`/groups/${g.id}/leave`);
    await ben.post(`/groups/${g.id}/leave`);
    expect((await ben.get(`/groups/${g.id}`)).status).toBe(404);
  });

  it('Blockierte können Gruppen der blockierenden Person nicht beitreten', async () => {
    const g = (await anna.post('/groups', { name: 'Runde', visibility: 'public' })).body;
    await anna.post(`/blocks/${ben.id}`);
    const r = await ben.post(`/groups/${g.id}/join`, {});
    expect(r.status).toBe(403);
    expect(r.body.error).toBe('blocked');
  });

  it('Mitgliedergrenze je nach Berechtigung der Eigentümerin', async () => {
    const g = (await anna.post('/groups', { name: 'Volle Runde', visibility: 'public' })).body;
    const db = env.app.visu.db;
    for (let i = 0; i < 49; i++) {
      db.run(
        `INSERT INTO users (id, pseudonym, pseudonym_key, auth_hash, auth_salt, enc_salt, public_key, sealed_key, age_verification, consents_at, created_at)
         VALUES (?, ?, ?, 'x', 'x', 'x', '{}', '{}', 'self', '2027-01-01T00:00:00.000Z', '2027-01-01T00:00:00.000Z')`,
        `u${i}`,
        `Füll${i}`,
        `füll${i}`,
      );
      db.run("INSERT INTO group_members (group_id, user_id, role, joined_at) VALUES (?, ?, 'member', '2027-01-01T00:00:00.000Z')", g.id, `u${i}`);
    }
    const full = await ben.post(`/groups/${g.id}/join`, {});
    expect(full.body.error).toBe('limit_reached');
    const admin = await user(env.app, 'Chefin');
    setRole(env.app, admin, 'admin');
    await admin.post(`/mod/users/${anna.id}`, { premiumUntil: new Date(env.clock.t + 10 * DAY).toISOString() });
    expect((await ben.post(`/groups/${g.id}/join`, {})).status).toBe(200);
  });
});

describe('Gruppenchat', () => {
  it('nur Mitglieder lesen und schreiben; Blättern mit before/after; SSE-Ereignis an Mitglieder', async () => {
    const g = (await anna.post('/groups', { name: 'Chatrunde', visibility: 'public' })).body;
    expect((await ben.get(`/groups/${g.id}/chat`)).status).toBe(403);
    expect((await ben.post(`/groups/${g.id}/chat`, { body: 'Hallo?' })).status).toBe(403);
    await ben.post(`/groups/${g.id}/join`, {});
    const events: ServerEvent[] = [];
    const unsubscribe = env.app.visu.bus.subscribe(ben.id, (e) => events.push(e));
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push((await anna.post(`/groups/${g.id}/chat`, { body: `Nachricht ${i}` })).body.id);
    unsubscribe();
    expect(events).toEqual(ids.map((messageId) => ({ type: 'chat', groupId: g.id, messageId })));
    const latest = ChatPageSchema.parse((await ben.get(`/groups/${g.id}/chat?limit=2`)).body);
    expect(latest.items.map((m) => m.body)).toEqual(['Nachricht 3', 'Nachricht 4']);
    expect(latest.hasMore).toBe(true);
    const older = (await ben.get(`/groups/${g.id}/chat?limit=2&before=${ids[3]}`)).body;
    expect(older.items.map((m: { body: string }) => m.body)).toEqual(['Nachricht 1', 'Nachricht 2']);
    const newer = (await ben.get(`/groups/${g.id}/chat?after=${ids[2]}`)).body;
    expect(newer.items.map((m: { body: string }) => m.body)).toEqual(['Nachricht 3', 'Nachricht 4']);
    expect(newer.hasMore).toBe(false);
    expect((await ben.get(`/groups/${g.id}/chat?before=${ids[1]}&after=${ids[2]}`)).status).toBe(400);
  });

  it('privater Chat ist für Nichtmitglieder nicht lesbar; Blockierte werden ausgeblendet', async () => {
    const g = (await anna.post('/groups', { name: 'Privatchat', visibility: 'private' })).body;
    await anna.post(`/groups/${g.id}/chat`, { body: 'vertraulich' });
    expect((await ben.get(`/groups/${g.id}/chat`)).status).toBe(404);
    const code = (await anna.post(`/groups/${g.id}/invites`, {})).body.code;
    await ben.post(`/groups/${g.id}/join`, { inviteCode: code });
    await ben.post(`/groups/${g.id}/chat`, { body: 'von Ben' });
    expect((await ben.get(`/groups/${g.id}/chat`)).body.items).toHaveLength(2);
    await anna.post(`/blocks/${ben.id}`);
    const filtered = (await anna.get(`/groups/${g.id}/chat`)).body.items;
    expect(filtered.map((m: { body: string }) => m.body)).toEqual(['vertraulich']);
    const events: ServerEvent[] = [];
    const off = env.app.visu.bus.subscribe(anna.id, (e) => events.push(e));
    await ben.post(`/groups/${g.id}/chat`, { body: 'nochmal' });
    off();
    expect(events).toEqual([]);
  });
});
