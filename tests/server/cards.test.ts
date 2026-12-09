import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CardSchema, RankingRowSchema, pageOf } from '@/domain/online/contract';
import { Client, DAY, cardInput, content, makeApp, setRole, user, type TestEnv } from './helpers';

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

describe('Modellkarten', () => {
  it('legt Karten mit Einwilligung an; Herkunft bestimmt die Kennzeichnung', async () => {
    const r = await anna.post('/cards', cardInput({ title: 'Meine Karte' }));
    expect(r.status).toBe(201);
    const card = CardSchema.parse(r.body);
    expect(card.verification).toBe('unverified');
    expect(card.owner.pseudonym).toBe('Anna');
    const synth = await anna.post('/cards', cardInput({ content: content((c) => (c.provenance = 'synthetic')) }));
    expect(synth.body.verification).toBe('synthetic');
    const noConsent = await anna.post('/cards', { ...cardInput(), publishConsent: false });
    expect(noConsent.status).toBe(400);
  });

  it('prüft den Inhalt mit validateProfile (Fehler → 400, Warnungen erlaubt)', async () => {
    const tooLong = await anna.post('/cards', cardInput({ content: content((c) => (c.measurements.lengthMm = 5000)) }));
    expect(tooLong.status).toBe(400);
    expect(tooLong.body.message).toContain('measurements.lengthMm');
    const noCirc = await anna.post('/cards', cardInput({ content: content((c) => delete c.measurements.circumferenceMidMm) }));
    expect(noCirc.status).toBe(400);
    const warning = await anna.post('/cards', cardInput({ content: content((c) => (c.measurements.lengthMm = 300)) }));
    expect(warning.status).toBe(201);
  });

  it('Sichtbarkeit: privat nur Eigentümer, Mitglieder nur angemeldet', async () => {
    const priv = (await anna.post('/cards', cardInput({ visibility: 'private', ranked: false }))).body;
    const members = (await anna.post('/cards', cardInput({ visibility: 'members' }))).body;
    const pub = (await anna.post('/cards', cardInput({ visibility: 'public' }))).body;
    const guest = new Client(env.app);
    expect((await guest.get(`/cards/${pub.id}`)).status).toBe(200);
    expect((await guest.get(`/cards/${members.id}`)).status).toBe(404);
    expect((await ben.get(`/cards/${members.id}`)).status).toBe(200);
    expect((await ben.get(`/cards/${priv.id}`)).status).toBe(404);
    expect((await anna.get(`/cards/${priv.id}`)).status).toBe(200);
    expect((await guest.get('/cards')).body.total).toBe(1);
    expect((await ben.get('/cards')).body.total).toBe(2);
    const own = await anna.get('/cards?owner=anna');
    expect(own.body.total).toBe(3);
    pageOf(CardSchema).parse(own.body);
    const priv2 = await anna.post('/cards', cardInput({ visibility: 'private', ranked: true }));
    expect(priv2.status).toBe(400);
  });

  it('nur die Eigentümerin ändert und löscht; Änderung erfordert erneute Einwilligung', async () => {
    const card = (await anna.post('/cards', cardInput())).body;
    expect((await ben.patch(`/cards/${card.id}`, { title: 'gekapert', publishConsent: true })).status).toBe(403);
    expect((await ben.del(`/cards/${card.id}`)).status).toBe(403);
    expect((await anna.patch(`/cards/${card.id}`, { title: 'Neu' })).status).toBe(400);
    const upd = await anna.patch(`/cards/${card.id}`, { title: 'Neu', content: content((c) => (c.measurements.lengthMm = 150)), publishConsent: true });
    expect(upd.status).toBe(200);
    expect(upd.body.title).toBe('Neu');
    expect(upd.body.content.measurements.lengthMm).toBe(150);
    expect(upd.body.updatedAt >= card.updatedAt).toBe(true);
    expect((await anna.patch(`/cards/${card.id}`, { visibility: 'private', publishConsent: true })).status).toBe(400);
    expect((await anna.del(`/cards/${card.id}`)).status).toBe(200);
    expect((await anna.get(`/cards/${card.id}`)).status).toBe(404);
  });

  it('Grenzen: 3 Karten frei, mehr mit Premium (vom Admin vergeben)', async () => {
    for (let i = 0; i < 3; i++) expect((await anna.post('/cards', cardInput())).status).toBe(201);
    const fourth = await anna.post('/cards', cardInput());
    expect(fourth.status).toBe(403);
    expect(fourth.body.error).toBe('limit_reached');
    const admin = await user(env.app, 'Chefin');
    setRole(env.app, admin, 'admin');
    const until = new Date(env.clock.t + 30 * DAY).toISOString();
    const grant = await admin.post(`/mod/users/${anna.id}`, { premiumUntil: until, note: 'Test' });
    expect(grant.status).toBe(200);
    expect(grant.body.user.premium).toBe(true);
    const me = await anna.get('/me');
    expect(me.body.entitlements).toMatchObject({ premium: true, limits: { cards: 20, ownedGroups: 10, groupMembers: 500 } });
    expect((await anna.post('/cards', cardInput())).status).toBe(201);
    env.clock.advance(20 * DAY);
    expect((await anna.get('/me')).body.entitlements.premium).toBe(true);
    env.clock.advance(11 * DAY);
    expect((await anna.get('/me')).body.entitlements.premium).toBe(false);
    expect((await anna.post('/cards', cardInput())).body.error).toBe('limit_reached');
  });
});

describe('Ranglisten', () => {
  const withLength = (lengthMm: number, patch: Parameters<typeof content>[0] = () => {}) =>
    cardInput({
      content: content((c) => {
        c.measurements.lengthMm = lengthMm;
        patch(c);
      }),
    });

  it('trennt Protokolle, sortiert nach Ziel und vergibt bei Gleichstand gleiche Ränge', async () => {
    const cara = await user(env.app, 'Cara');
    const dana = await user(env.app, 'Dana');
    await anna.post('/cards', withLength(150));
    await ben.post('/cards', withLength(140));
    await cara.post('/cards', withLength(140));
    await dana.post('/cards', withLength(130));
    // anderes Protokoll: Hautoberfläche – eigene Liste
    await dana.post('/cards', withLength(200, (c) => (c.measurementProtocol.lengthReference = 'skinSurface')));
    // nicht für Ranglisten freigegeben
    await anna.post('/cards', { ...withLength(300), ranked: false });

    const r = await anna.get('/rankings?metric=length&state=erect&lengthReference=bonePressed');
    expect(r.status).toBe(200);
    const page = pageOf(RankingRowSchema).parse(r.body);
    expect(page.items.map((x) => [x.rank, x.value])).toEqual([
      [1, 150],
      [2, 140],
      [2, 140],
      [4, 130],
    ]);
    const skin = await anna.get('/rankings?metric=length&lengthReference=skinSurface');
    expect(skin.body.items.map((x: { value: number }) => x.value)).toEqual([200]);
    const asc = await anna.get('/rankings?metric=length&direction=asc');
    expect(asc.body.items[0].value).toBe(130);
    const flaccid = await anna.get('/rankings?metric=length&state=flaccid');
    expect(flaccid.body.total).toBe(0);
  });

  it('berechnet Kennzahlen mit der Domäne (Umfang, Volumen, Verhältnis zur Körpergröße)', async () => {
    await anna.post('/cards', withLength(150, (c) => (c.bodyParameters.heightMm = 1800)));
    await ben.post('/cards', withLength(120));
    const circ = await anna.get('/rankings?metric=circumferenceMid');
    expect(circ.body.items[0].value).toBeCloseTo(116.6, 1);
    const vol = await anna.get('/rankings?metric=volume');
    expect(vol.body.items[0].card.owner.pseudonym).toBe('Anna');
    expect(vol.body.items[0].value).toBeGreaterThan(vol.body.items[1].value);
    const ratio = await anna.get('/rankings?metric=heightRatio');
    expect(ratio.body.total).toBe(1); // nur mit Körpergröße
    expect(ratio.body.items[0].value).toBeCloseTo(150 / 1800, 6);
    expect((await anna.get('/rankings?metric=unbekannt')).status).toBe(400);
  });

  it('Mitglieder-Karten nur für Angemeldete; blockierte Konten ausgeblendet', async () => {
    await anna.post('/cards', { ...withLength(150), visibility: 'members' });
    await ben.post('/cards', withLength(140));
    expect((await new Client(env.app).get('/rankings?metric=length')).body.total).toBe(1);
    expect((await ben.get('/rankings?metric=length')).body.total).toBe(2);
    await ben.post(`/blocks/${anna.id}`);
    expect((await ben.get('/rankings?metric=length')).body.total).toBe(1);
  });
});
