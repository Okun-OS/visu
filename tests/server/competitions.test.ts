import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { OnlineCompetitionDetailSchema, OnlineCompetitionSchema, OnlineEntrySchema, pageOf } from '@/domain/online/contract';
import { Client, DAY, makeApp, user, type TestEnv } from './helpers';

let env: TestEnv;
let anna: Client;
let ben: Client;
let cara: Client;
beforeEach(async () => {
  env = await makeApp();
  anna = await user(env.app, 'Anna');
  ben = await user(env.app, 'Ben');
  cara = await user(env.app, 'Cara');
});
afterEach(async () => {
  await env.app.close();
});

const protocol = { state: 'erect', lengthReference: 'bonePressed', lengthPath: 'straight', primaryCircumference: 'mid', measuredBy: 'self' } as const;

function competition(over: Record<string, unknown> = {}) {
  return {
    title: 'Längster Atem',
    metric: { kind: 'length' },
    direction: 'desc',
    protocol,
    visibility: 'public',
    startAt: new Date(env.clock.t - 1000).toISOString(),
    endAt: new Date(env.clock.t + 7 * DAY).toISOString(),
    ...over,
  };
}

const entry = (value: number, over: Record<string, unknown> = {}) => ({ value, protocol, consent: true, ...over });

describe('Online-Wettbewerbe', () => {
  it('anlegen, teilnehmen, Rangliste mit Gleichstand, zurückziehen, schließen', async () => {
    const c = await anna.post('/competitions', competition());
    expect(c.status).toBe(201);
    const created = OnlineCompetitionDetailSchema.parse(c.body);
    expect(created).toMatchObject({ phase: 'open', entryCount: 0, format: 'ranking', tiePolicy: 'shared', inviteCodes: null });
    const e1 = await ben.post(`/competitions/${created.id}/entries`, entry(150));
    expect(e1.status).toBe(201);
    expect(OnlineEntrySchema.parse(e1.body)).toMatchObject({ verification: 'unverified', user: { pseudonym: 'Ben' } });
    env.clock.advance(1000);
    await cara.post(`/competitions/${created.id}/entries`, entry(150));
    env.clock.advance(1000);
    await anna.post(`/competitions/${created.id}/entries`, entry(140));
    expect((await ben.post(`/competitions/${created.id}/entries`, entry(160))).status).toBe(409);
    const detail = OnlineCompetitionDetailSchema.parse((await new Client(env.app).get(`/competitions/${created.id}`)).body);
    expect(detail.ranking.map((r) => [r.rank, r.tied, r.entry.user.pseudonym, r.entry.value])).toEqual([
      [1, true, 'Ben', 150],
      [1, true, 'Cara', 150],
      [3, false, 'Anna', 140],
    ]);
    expect(detail.entryCount).toBe(3);
    expect(detail.myEntry).toBeNull();
    expect((await ben.get(`/competitions/${created.id}`)).body.myEntry.value).toBe(150);

    expect((await ben.del(`/competitions/${created.id}/entries/me`)).status).toBe(200);
    expect((await ben.del(`/competitions/${created.id}/entries/me`)).status).toBe(404);
    const after = (await ben.get(`/competitions/${created.id}`)).body;
    expect(after.ranking.map((r: { entry: { user: { pseudonym: string } } }) => r.entry.user.pseudonym)).toEqual(['Cara', 'Anna']);
    expect((await ben.post(`/competitions/${created.id}/entries`, entry(155))).status).toBe(201);

    expect((await ben.post(`/competitions/${created.id}/close`)).status).toBe(403);
    const closed = await anna.post(`/competitions/${created.id}/close`);
    expect(closed.body.phase).toBe('closed');
    expect(closed.body.ranking[0].entry.value).toBe(155);
    const late = await cara.post(`/competitions/${created.id}/entries`, entry(200));
    expect(late.status).toBe(409);
    expect((await anna.post(`/competitions/${created.id}/close`)).status).toBe(409);
    const list = pageOf(OnlineCompetitionSchema).parse((await new Client(env.app).get('/competitions')).body);
    expect(list.total).toBe(1);
  });

  it('prüft Definition und Werte mit der Domäne', async () => {
    expect((await anna.post('/competitions', competition({ endAt: new Date(env.clock.t - DAY).toISOString(), startAt: new Date(env.clock.t - 2 * DAY).toISOString() }))).status).toBe(400);
    expect((await anna.post('/competitions', competition({ format: 'guess' }))).status).toBe(400);
    expect((await anna.post('/competitions', competition({ metric: { kind: 'referenceDeviation', datasetId: 'gibtsnicht' }, direction: 'asc' }))).status).toBe(400);
    const id = (await anna.post('/competitions', competition())).body.id;
    expect((await ben.post(`/competitions/${id}/entries`, entry(5000))).status).toBe(400);
    expect((await ben.post(`/competitions/${id}/entries`, entry(-3))).status).toBe(400);
    expect((await ben.post(`/competitions/${id}/entries`, { ...entry(150), consent: false })).status).toBe(400);
    const mismatch = await ben.post(`/competitions/${id}/entries`, entry(150, { protocol: { ...protocol, lengthReference: 'skinSurface' } }));
    expect(mismatch.status).toBe(400);
    expect(mismatch.body.message).toMatch(/Längenbezug|Protokoll/);
    const scheduled = (await anna.post('/competitions', competition({ startAt: new Date(env.clock.t + DAY).toISOString() }))).body;
    expect(scheduled.phase).toBe('scheduled');
    expect((await ben.post(`/competitions/${scheduled.id}/entries`, entry(150))).status).toBe(409);
    const limited = (await anna.post('/competitions', competition({ participantLimit: 2 }))).body;
    await ben.post(`/competitions/${limited.id}/entries`, entry(150));
    await cara.post(`/competitions/${limited.id}/entries`, entry(150));
    expect((await anna.post(`/competitions/${limited.id}/entries`, entry(150))).body.error).toBe('limit_reached');
  });

  it('Einladungs-Wettbewerbe: nur mit Code sichtbar und betretbar; Codes sieht nur die Veranstalterin', async () => {
    const c = (await anna.post('/competitions', competition({ visibility: 'invite' }))).body;
    expect(c.inviteCodes).toHaveLength(1);
    const code = c.inviteCodes[0].code;
    expect((await ben.get(`/competitions/${c.id}`)).status).toBe(404);
    expect((await ben.get('/competitions')).body.total).toBe(0);
    const seen = await ben.get(`/competitions/${c.id}?inviteCode=${code}`);
    expect(seen.status).toBe(200);
    expect(seen.body.inviteCodes).toBeNull();
    expect((await ben.post(`/competitions/${c.id}/entries`, entry(150))).status).toBe(404);
    expect((await ben.post(`/competitions/${c.id}/entries`, entry(150, { inviteCode: code.toLowerCase() }))).status).toBe(201);
    expect((await ben.get(`/competitions/${c.id}`)).status).toBe(200);
    expect((await ben.get('/competitions?mine=true')).body.total).toBe(1);
    const extra = await anna.post(`/competitions/${c.id}/invites`);
    expect(extra.status).toBe(201);
    expect((await anna.get(`/competitions/${c.id}`)).body.inviteCodes).toHaveLength(2);
    expect((await ben.post(`/competitions/${c.id}/invites`)).status).toBe(403);
  });

  it('Gruppen-Wettbewerbe nur für Mitglieder', async () => {
    const g = (await anna.post('/groups', { name: 'Wettkampfgruppe', visibility: 'public' })).body;
    expect((await ben.post('/competitions', competition({ visibility: 'group', groupId: g.id }))).status).toBe(403);
    const c = (await anna.post('/competitions', competition({ visibility: 'group', groupId: g.id }))).body;
    expect((await ben.get(`/competitions/${c.id}`)).status).toBe(404);
    expect((await new Client(env.app).get('/competitions')).body.total).toBe(0);
    await ben.post(`/groups/${g.id}/join`, {});
    expect((await ben.get('/competitions')).body.total).toBe(1);
    expect((await ben.post(`/competitions/${c.id}/entries`, entry(150))).status).toBe(201);
  });

  it('K.-o.-Format liefert den Turnierbaum der Domänen-Engine', async () => {
    const c = (await anna.post('/competitions', competition({ format: 'knockout', metric: { kind: 'circumference', position: 'mid' } }))).body;
    const dana = await user(env.app, 'Dana');
    const values: [Client, number][] = [
      [anna, 120],
      [ben, 110],
      [cara, 130],
      [dana, 100],
    ];
    for (const [client, v] of values) {
      env.clock.advance(1000);
      expect((await client.post(`/competitions/${c.id}/entries`, entry(v))).status).toBe(201);
    }
    const d = OnlineCompetitionDetailSchema.parse((await anna.get(`/competitions/${c.id}`)).body);
    expect(d.bracket).not.toBeNull();
    expect(d.bracket!.size).toBe(4);
    expect(d.bracket!.rounds).toHaveLength(2);
    const winnerEntry = d.ranking.find((r) => r.entry.id === d.bracket!.winner)!;
    expect(winnerEntry.entry.user.pseudonym).toBe('Cara');
  });
});
