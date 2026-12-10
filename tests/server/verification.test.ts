/**
 * Verifizierung von Messwerten (ADR-0019): Einreichen (nur Chiffretext), Prüfen durch altersbestätigte Moderation,
 * sofortiges Löschen, Fristen, Zugriffskontrolle, Kennzeichnung „verifiziert“ auf Karten/Ranglisten, Verdacht auf
 * Minderjährige.
 */
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  CardSchema,
  ModVerificationDetailSchema,
  ModVerificationItemSchema,
  MyVerificationsSchema,
  VERIFICATION_LIMITS,
  VerificationSubmissionSchema,
  pageOf,
} from '@/domain/online/contract';
import type { PhotoMeasurement } from '@/domain/verification/types';
import { decryptForModerator, encryptForModerators, generateKeyPair, importPrivateKey, type PublicKeyJwk } from '@/online/crypto';
import { sweep } from '@/server/src/app';
import { defaultConfig } from '@/server/src/config';
import { MIGRATIONS } from '@/server/src/db/migrations';
import { Client, DAY, cardInput, content, makeApp, setRole, user, verifyAge, type TestEnv } from './helpers';

/** Kleines „JPEG“ (Signatur + Zufall) – der Server sieht ohnehin nur Chiffretext. */
function fakeJpeg(size = 4096): Uint8Array<ArrayBuffer> {
  const b = new Uint8Array(randomBytes(size));
  b.set([0xff, 0xd8, 0xff, 0xe0], 0);
  return b;
}

function measurement(kind: PhotoMeasurement['kind'] = 'penisLength', valueMm = 152.5): PhotoMeasurement {
  return {
    kind,
    valueMm,
    scale: { a: { x: 100, y: 900 }, b: { x: 100, y: 100 }, distanceMm: 200 },
    points: [
      { x: 300, y: 880 },
      { x: 300, y: 270 },
    ],
    image: { width: 1200, height: 1600 },
    liveCapture: true,
    capturedAt: '2027-01-15T09:58:00.000Z',
    warnings: [],
  };
}

const ERECT_BONE = { state: 'erect' as const, lengthReference: 'bonePressed' as const };

interface Person {
  client: Client;
  privateKey: CryptoKey;
  publicJwk: PublicKeyJwk;
}

async function person(app: TestEnv['app'], name: string): Promise<Person> {
  const keys = await generateKeyPair();
  const client = await new Client(app).register(name, { publicKey: keys.publicJwk });
  return { client, privateKey: await importPrivateKey(keys.privateJwk), publicJwk: keys.publicJwk };
}

/** Wie die App: Schlüssel holen, verschlüsseln, einreichen. */
async function submit(c: Client, m = measurement(), image = fakeJpeg(), protocol: object | null = ERECT_BONE) {
  const keys = (await c.get(`/verification/moderator-keys?kind=${m.kind}`)).body.items as { moderatorId: string; publicKey: PublicKeyJwk }[];
  const envelope = await encryptForModerators(image, keys, { ownerId: c.id, kind: m.kind, valueMm: m.valueMm });
  return c.post('/verification/submissions', { measurement: m, ...(protocol ? { protocol } : {}), envelope, consent: true });
}

let env: TestEnv;
let anna: Person;
let mod: Person;
let mod2: Person;
beforeEach(async () => {
  env = await makeApp({ verificationEnabled: true });
  anna = await person(env.app, 'Anna');
  mod = await person(env.app, 'Moni');
  mod2 = await person(env.app, 'Mats');
  setRole(env.app, mod.client, 'moderator');
  setRole(env.app, mod2.client, 'admin');
  for (const p of [anna, mod, mod2]) verifyAge(env.app, p.client);
});
afterEach(async () => {
  await env.app.close();
});

const count = (sql: string, ...p: string[]) => env.app.visu.db.get<{ n: number }>(sql, ...p)!.n;

describe('Voraussetzungen', () => {
  it('ausgeschaltet → 403; ohne echte Altersbestätigung → age_verification_required', async () => {
    await env.app.close();
    env = await makeApp();
    const a = await user(env.app, 'Anna');
    verifyAge(env.app, a);
    expect((await a.get('/verification/moderator-keys')).body.error).toBe('forbidden');
    expect(MyVerificationsSchema.parse((await a.get('/verification/mine')).body).enabled).toBe(false);
    await env.app.close();
    env = await makeApp({ verificationEnabled: true });
    const b = await user(env.app, 'Ben');
    const keys = await b.get('/verification/moderator-keys');
    expect(keys.status).toBe(403);
    expect(keys.body.error).toBe('age_verification_required');
    expect((await b.post('/verification/submissions', {})).status).toBe(400);
    expect((await new Client(env.app).get('/verification/mine')).status).toBe(401);
  });

  it('Moderationsschlüssel: nur altersbestätigte, nicht gesperrte Moderation/Admin, ohne das eigene Konto', async () => {
    const plain = await person(env.app, 'Paul');
    setRole(env.app, plain.client, 'moderator'); // nicht altersbestätigt
    const ids = (await anna.client.get('/verification/moderator-keys')).body.items.map((k: { moderatorId: string }) => k.moderatorId);
    expect(ids.sort()).toEqual([mod.client.id, mod2.client.id].sort());
    const forMod = (await mod.client.get('/verification/moderator-keys')).body.items.map((k: { moderatorId: string }) => k.moderatorId);
    expect(forMod).toEqual([mod2.client.id]);
  });
});

describe('Einreichen und prüfen', () => {
  it('Ende-zu-Ende: Server speichert nur Chiffretext; Moderation entschlüsselt im Client; Entscheidung löscht Foto und Schlüssel', async () => {
    // deutlich über der üblichen Body-Grenze (64 KB): eigener Grenzwert dieses Endpunkts
    const image = fakeJpeg(1_500_000);
    const r = await submit(anna.client, measurement(), image);
    expect(r.status).toBe(201);
    const sub = VerificationSubmissionSchema.parse(r.body);
    expect(sub).toMatchObject({ kind: 'penisLength', valueMm: 152.5, status: 'pending', protocol: ERECT_BONE });
    expect(Date.parse(sub.expiresAt) - Date.parse(sub.createdAt)).toBe(14 * DAY);
    // Kein Klartext auf dem Server
    const stored = env.app.visu.db.get<{ ct: Uint8Array; measurement: string }>('SELECT ct, measurement FROM verification_submissions WHERE id = ?', sub.id)!;
    expect(Buffer.from(stored.ct).includes(Buffer.from(image.subarray(0, 64)))).toBe(false);
    expect(Buffer.from(stored.ct).subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))).toBe(false);
    expect(JSON.parse(stored.measurement).points).toHaveLength(2);
    expect(count('SELECT COUNT(*) AS n FROM verification_keys WHERE submission_id = ?', sub.id)).toBe(2);

    // Normale Konten sehen die Warteschlange nicht; die Moderation nicht die eigene Einreichung
    expect((await anna.client.get('/mod/verification')).status).toBe(403);
    const queue = pageOf(ModVerificationItemSchema).parse((await mod.client.get('/mod/verification')).body);
    expect(queue.items).toHaveLength(1);
    expect(queue.items[0]).toMatchObject({ id: sub.id, owner: { pseudonym: 'Anna' }, canDecrypt: true });
    expect(JSON.stringify(queue)).not.toContain('"ct"');

    const detail = ModVerificationDetailSchema.parse((await mod.client.get(`/mod/verification/${sub.id}`)).body);
    expect(detail.envelope.key.moderatorId).toBe(mod.client.id);
    const plain = await decryptForModerator(mod.privateKey, mod.client.id, detail.envelope, { ownerId: detail.owner.id, kind: detail.kind, valueMm: detail.valueMm });
    expect(Buffer.from(plain).equals(Buffer.from(image))).toBe(true);
    // Fremder Schlüssel (mod2) passt nicht zu mods Verpackung
    await expect(decryptForModerator(mod2.privateKey, mod.client.id, detail.envelope, { ownerId: anna.client.id, kind: 'penisLength', valueMm: 152.5 })).rejects.toThrow();
    // Vertauschter Wert (Server-Manipulation) → Entschlüsselung scheitert
    await expect(decryptForModerator(mod.privateKey, mod.client.id, detail.envelope, { ownerId: anna.client.id, kind: 'penisLength', valueMm: 180 })).rejects.toThrow();

    const ok = await mod.client.post(`/mod/verification/${sub.id}`, { decision: 'approve' });
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ id: sub.id, status: 'approved' });
    const after = env.app.visu.db.get<Record<string, unknown>>('SELECT * FROM verification_submissions WHERE id = ?', sub.id)!;
    expect(after).toMatchObject({ status: 'approved', ct: null, iv: null, measurement: null, decided_by: mod.client.id });
    expect(count('SELECT COUNT(*) AS n FROM verification_keys')).toBe(0);
    expect((await mod2.client.get(`/mod/verification/${sub.id}`)).status).toBe(409);
    expect((await mod2.client.post(`/mod/verification/${sub.id}`, { decision: 'reject', reason: 'zu spät' })).status).toBe(409);

    const mine = MyVerificationsSchema.parse((await anna.client.get('/verification/mine')).body);
    expect(mine.submissions[0]).toMatchObject({ id: sub.id, status: 'approved' });
    expect(mine.verified).toEqual([{ kind: 'penisLength', evidence: 'verified', valueMm: 152.5, at: env.clock.now().toISOString(), by: 'Moni', protocol: ERECT_BONE, basis: 'photo' }]);
    expect(mine.submissions[0]!.evidence).toBe('photo');
    expect((await anna.client.get('/notifications')).body.items[0]).toMatchObject({ kind: 'moderation', ref: `verification:${sub.id}` });

    // Audit: wer geöffnet und entschieden hat – ohne Messwerte
    const audit = (await mod.client.get('/mod/audit')).body.items as { action: string; note: string; target: string }[];
    expect(audit.map((a) => a.action)).toEqual(['verification.approve', 'verification.view']);
    expect(JSON.stringify(audit)).not.toContain('152.5');
    expect(JSON.stringify(audit)).not.toContain('152,5');
  });

  it('Ablehnen nur mit Begründung; Rückzug nur durch Eigentümerin und nur offen', async () => {
    const a = (await submit(anna.client)).body;
    expect((await mod.client.post(`/mod/verification/${a.id}`, { decision: 'reject' })).status).toBe(400);
    expect((await mod.client.post(`/mod/verification/${a.id}`, { decision: 'reject', reason: 'Skala nicht lesbar' })).body.status).toBe('rejected');
    const mine = (await anna.client.get('/verification/mine')).body;
    expect(mine.submissions[0]).toMatchObject({ status: 'rejected', reason: 'Skala nicht lesbar' });
    expect(mine.verified).toEqual([]);

    const b = (await submit(anna.client)).body;
    expect((await mod.client.del(`/verification/submissions/${b.id}`)).status).toBe(404);
    const w = await anna.client.del(`/verification/submissions/${b.id}`);
    expect(w.body.status).toBe('withdrawn');
    expect(env.app.visu.db.get('SELECT ct FROM verification_submissions WHERE id = ?', b.id)).toEqual({ ct: null });
    expect((await anna.client.del(`/verification/submissions/${b.id}`)).status).toBe(409);
    expect((await mod.client.get(`/mod/verification/${b.id}`)).status).toBe(409);
  });

  it('Zugriffskontrolle der Moderation: nicht altersbestätigt, ohne eigenen Schlüssel, eigene Einreichung', async () => {
    const sub = (await submit(anna.client)).body;
    const late = await person(env.app, 'Lena');
    setRole(env.app, late.client, 'moderator');
    // ohne echte Altersbestätigung: nur Körpergrößen-Einreichungen, intime Einreichungen gesperrt
    const noAge = (await late.client.get('/mod/verification')).body;
    expect(noAge.items.map((i: { id: string }) => i.id)).not.toContain(sub.id);
    expect((await late.client.get(`/mod/verification/${sub.id}`)).body.error).toBe('age_verification_required');
    verifyAge(env.app, late.client);
    // erst nach der Einreichung Moderation: nicht für sie verschlüsselt
    expect((await late.client.get('/mod/verification')).body.items[0].canDecrypt).toBe(false);
    expect((await late.client.get(`/mod/verification/${sub.id}`)).status).toBe(403);
    expect((await late.client.post(`/mod/verification/${sub.id}`, { decision: 'approve' })).status).toBe(403);
    // Moderation reicht selbst ein: sieht die eigene Einreichung nicht in der Warteschlange
    const own = (await submit(mod.client, measurement('bodyHeight', 1812), fakeJpeg(), null)).body;
    expect((await mod.client.get('/mod/verification')).body.items.map((i: { id: string }) => i.id)).not.toContain(own.id);
    expect((await mod.client.get(`/mod/verification/${own.id}`)).status).toBe(404);
    expect((await mod2.client.get(`/mod/verification/${own.id}`)).status).toBe(200);
    // Rolle entzogen → verpackte Schlüssel weg
    await mod2.client.post(`/mod/users/${mod.client.id}`, { role: 'user' });
    expect(count('SELECT COUNT(*) AS n FROM verification_keys WHERE moderator_id = ?', mod.client.id)).toBe(0);
    expect((await mod.client.get('/mod/verification')).status).toBe(403);
  });

  it('Grenzen: Empfänger = alle prüfberechtigten Konten, Protokollpflicht, Größe, höchstens 3 offene', async () => {
    const m = measurement();
    const keys = (await anna.client.get('/verification/moderator-keys')).body.items;
    const one = await encryptForModerators(fakeJpeg(), keys.slice(0, 1), { ownerId: anna.client.id, kind: m.kind, valueMm: m.valueMm });
    const partial = await anna.client.post('/verification/submissions', { measurement: m, protocol: ERECT_BONE, envelope: one, consent: true });
    expect(partial.status).toBe(409);
    const stranger = await person(env.app, 'Sven');
    const wrong = await encryptForModerators(fakeJpeg(), [{ moderatorId: stranger.client.id, publicKey: stranger.publicJwk }, keys[0]], { ownerId: anna.client.id, kind: m.kind, valueMm: m.valueMm });
    expect((await anna.client.post('/verification/submissions', { measurement: m, protocol: ERECT_BONE, envelope: wrong, consent: true })).status).toBe(409);
    expect((await submit(anna.client, m, fakeJpeg(), null)).status).toBe(400); // Penismaß ohne Protokoll
    expect((await submit(anna.client, measurement('bodyHeight', 1800), fakeJpeg(), ERECT_BONE)).status).toBe(400);
    expect((await submit(anna.client, measurement('penisLength', 900))).status).toBe(400); // außerhalb des Bereichs
    const tooBig = await submit(anna.client, m, fakeJpeg(VERIFICATION_LIMITS.maxImageBytes + 1));
    expect([400, 413]).toContain(tooBig.status);
    const noConsent = await anna.client.post('/verification/submissions', { measurement: m, protocol: ERECT_BONE, envelope: one, consent: false });
    expect(noConsent.status).toBe(400);
    for (let i = 0; i < 3; i++) expect((await submit(anna.client)).status).toBe(201);
    const fourth = await submit(anna.client);
    expect(fourth.status).toBe(403);
    expect(fourth.body.error).toBe('limit_reached');
  });

  it('nach 14 Tagen abgelaufen: Foto gelöscht; Metadaten nach weiteren 90 Tagen weg', async () => {
    const sub = (await submit(anna.client)).body;
    env.clock.advance(14 * DAY + 1000);
    sweep(env.app.visu);
    expect(env.app.visu.db.get('SELECT status, ct, measurement FROM verification_submissions WHERE id = ?', sub.id)).toEqual({ status: 'expired', ct: null, measurement: null });
    expect(count('SELECT COUNT(*) AS n FROM verification_keys')).toBe(0);
    expect((await mod.client.get('/mod/verification')).body.total).toBe(0);
    env.clock.advance(91 * DAY);
    sweep(env.app.visu);
    expect(count('SELECT COUNT(*) AS n FROM verification_submissions')).toBe(0);
  });

  it('gesperrte Konten reichen nicht ein, können aber zurückziehen', async () => {
    const sub = (await submit(anna.client)).body;
    env.app.visu.db.run('UPDATE users SET suspended_until = ? WHERE id = ?', '2030-01-01T00:00:00.000Z', anna.client.id);
    expect((await submit(anna.client)).body.error).toBe('suspended');
    expect((await anna.client.del(`/verification/submissions/${sub.id}`)).body.status).toBe('withdrawn');
  });
});

describe('Kennzeichnung „verifiziert“', () => {
  it('Karte zeigt bestätigte Werte nur bei exakt gleichem Wert und Protokoll; Ranglistenfilter „nur verifizierte“', async () => {
    for (const [m, proto] of [
      [measurement('penisLength', 152.5), ERECT_BONE],
      [measurement('bodyHeight', 1812), null],
    ] as const) {
      const sub = (await submit(anna.client, m, fakeJpeg(), proto)).body;
      await mod.client.post(`/mod/verification/${sub.id}`, { decision: 'approve' });
    }
    const ben = await user(env.app, 'Ben');
    const match = (
      await anna.client.post(
        '/cards',
        cardInput({
          title: 'Passt',
          content: content((c) => {
            c.measurements.lengthMm = 152.5;
            c.bodyParameters.heightMm = 1812;
          }),
        }),
      )
    ).body;
    const other = (await anna.client.post('/cards', cardInput({ title: 'Anderer Wert', content: content((c) => (c.measurements.lengthMm = 160)) }))).body;
    const skin = (
      await anna.client.post(
        '/cards',
        cardInput({
          title: 'Anderes Protokoll',
          content: content((c) => {
            c.measurements.lengthMm = 152.5;
            c.measurementProtocol.lengthReference = 'skinSurface';
            c.bodyParameters.heightMm = 1812;
          }),
        }),
      )
    ).body;
    await ben.post('/cards', cardInput({ title: 'Ben', content: content((c) => (c.measurements.lengthMm = 170)) }));

    const card = CardSchema.parse((await ben.get(`/cards/${match.id}`)).body);
    expect(card.verifiedValues?.map((v) => v.kind).sort()).toEqual(['bodyHeight', 'penisLength']);
    expect(card.verifiedValues?.find((v) => v.kind === 'penisLength')).toMatchObject({ evidence: 'verified', valueMm: 152.5, by: 'Moni' });
    expect(match.verifiedValues).toHaveLength(2);
    expect((await ben.get(`/cards/${other.id}`)).body.verifiedValues).toBeUndefined();
    expect((await ben.get(`/cards/${skin.id}`)).body.verifiedValues?.map((v: { kind: string }) => v.kind)).toEqual(['bodyHeight']);
    const gallery = (await new Client(env.app).get('/cards')).body.items as { id: string; verifiedValues?: unknown[] }[];
    expect(gallery.find((c) => c.id === match.id)?.verifiedValues).toHaveLength(2);

    const all = (await ben.get('/rankings?metric=length')).body;
    expect(all.total).toBe(3); // bonePressed: Passt, Anderer Wert, Ben
    const verified = (await ben.get('/rankings?metric=length&verified=true')).body;
    expect(verified.total).toBe(1);
    expect(verified.items[0]).toMatchObject({ rank: 1, card: { id: match.id } });
    expect((await ben.get('/rankings?metric=heightRatio&verified=1')).body.items.map((r: { card: { id: string } }) => r.card.id)).toEqual([match.id]);
    expect((await ben.get('/rankings?metric=circumferenceMid&verified=true')).body.total).toBe(0);

    // Wert geändert → Kennzeichnung entfällt
    await anna.client.patch(`/cards/${match.id}`, { content: content((c) => (c.measurements.lengthMm = 150)), publishConsent: true });
    expect((await ben.get(`/cards/${match.id}`)).body.verifiedValues).toBeUndefined();
  });
});

describe('Verdacht auf Minderjährige', () => {
  it('sperrt das Konto dauerhaft, beendet Sitzungen, löscht Inhalte und protokolliert ohne Inhalte', async () => {
    await anna.client.post('/cards', cardInput());
    // Verschlüsselter Datentresor (ADR-0020) wird ebenfalls gelöscht
    const slot = { v: 1, kid: 'kennung-123', epk: anna.client.me!.keys.publicKey, iv: 'AAAAAAAAAAAAAAAA', wrapped: 'A'.repeat(64) };
    const vault = await anna.client.req('PUT', '/vault', { keys: { account: slot }, blob: { v: 1, iv: 'AAAAAAAAAAAAAAAA', ct: 'A'.repeat(5500) } }, { 'if-match': '"0"' });
    expect(vault.status).toBe(200);
    const first = (await submit(anna.client, measurement('bodyHeight', 1700), fakeJpeg(), null)).body;
    await mod.client.post(`/mod/verification/${first.id}`, { decision: 'approve' });
    const sub = (await submit(anna.client)).body;
    const r = await mod.client.post(`/mod/verification/${sub.id}`, { decision: 'minor', reason: 'wirkt sehr jung' });
    expect(r.status).toBe(200);
    expect(count('SELECT COUNT(*) AS n FROM vaults WHERE user_id = ?', anna.client.id)).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM verification_submissions WHERE owner_id = ?', anna.client.id)).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM verification_keys')).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM value_verifications WHERE user_id = ?', anna.client.id)).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM cards WHERE owner_id = ?', anna.client.id)).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?', anna.client.id)).toBe(0);
    const u = env.app.visu.db.get<Record<string, unknown>>('SELECT suspended_until, age_verified_at FROM users WHERE id = ?', anna.client.id)!;
    expect(u).toEqual({ suspended_until: '9999-12-31T23:59:59.999Z', age_verified_at: null });
    expect((await anna.client.get('/me')).status).toBe(401);
    const audit = (await mod.client.get('/mod/audit')).body.items[0];
    expect(audit).toMatchObject({ action: 'verification.minorSuspicion', target: `user:${anna.client.id}` });
    expect(audit.note).toContain('wirkt sehr jung');
    // Moderation kann Moderationskonten nicht so sperren (nur Admin)
    const modSub = (await submit(mod.client, measurement('bodyHeight', 1800), fakeJpeg(), null)).body;
    const third = await person(env.app, 'Toni');
    setRole(env.app, third.client, 'moderator');
    verifyAge(env.app, third.client);
    expect((await third.client.post(`/mod/verification/${modSub.id}`, { decision: 'minor' })).status).toBe(403);
  });

  it('Konto löschen entfernt Einreichungen, Schlüssel und bestätigte Werte; Export enthält kein Foto', async () => {
    const sub = (await submit(anna.client)).body;
    const exp = (await anna.client.get('/me/export')).body;
    expect(exp.verification.submissions.map((s: { id: string }) => s.id)).toEqual([sub.id]);
    expect(JSON.stringify(exp.verification)).not.toContain('"ct"');
    await anna.client.del('/me', { authSecret: anna.client.authSecret });
    expect(count('SELECT COUNT(*) AS n FROM verification_submissions')).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM verification_keys')).toBe(0);
  });
});

describe('Ratenbegrenzung', () => {
  it('Einreichungen je Stunde begrenzt', async () => {
    await env.app.close();
    const { rateLimits } = defaultConfig();
    expect(rateLimits.verifications).toBe(VERIFICATION_LIMITS.submissionsPerHour);
    env = await makeApp({ verificationEnabled: true, rateLimits: { ...rateLimits, global: 1000, register: 1000, verifications: 2 } });
    const a = await person(env.app, 'Anna');
    const m1 = await person(env.app, 'Moni');
    setRole(env.app, m1.client, 'moderator');
    verifyAge(env.app, a.client);
    verifyAge(env.app, m1.client);
    const statuses: number[] = [];
    for (let i = 0; i < 3; i++) {
      const r = await submit(a.client);
      if (r.status === 201) await a.client.del(`/verification/submissions/${r.body.id}`);
      statuses.push(r.status);
    }
    expect(statuses).toEqual([201, 201, 429]);
    env.clock.advance(61 * 60_000);
  });
});

describe('Körpergröße mit Selbstauskunft, Penismaße nur mit echter Altersbestätigung', () => {
  it('Selbstauskunft: Körpergröße einreichbar und von nicht altersbestätigter Moderation prüfbar; Penismaße gesperrt', async () => {
    const tom = await person(env.app, 'Tom'); // nur Selbstauskunft (kein verifyAge)
    const plain = await person(env.app, 'Pia');
    setRole(env.app, plain.client, 'moderator'); // Moderation ohne echte Altersbestätigung
    // Penismaße: weder Schlüssel noch Einreichung
    expect((await tom.client.get('/verification/moderator-keys?kind=penisLength')).body.error).toBe('age_verification_required');
    expect((await tom.client.get('/verification/moderator-keys')).body.error).toBe('age_verification_required');
    // Auch mit den Schlüsseln für Körpergröße lässt sich kein Penismaß einreichen
    const heightKeys = (await tom.client.get('/verification/moderator-keys?kind=bodyHeight')).body.items;
    const m = measurement();
    const env1 = await encryptForModerators(fakeJpeg(), heightKeys, { ownerId: tom.client.id, kind: m.kind, valueMm: m.valueMm });
    expect((await tom.client.post('/verification/submissions', { measurement: m, protocol: ERECT_BONE, envelope: env1, consent: true })).body.error).toBe('age_verification_required');
    // Körpergröße: Schlüssel aller Moderationskonten (auch ohne Altersbestätigung)
    const keys = (await tom.client.get('/verification/moderator-keys?kind=bodyHeight')).body.items.map((k: { moderatorId: string }) => k.moderatorId);
    expect(keys).toContain(plain.client.id);
    expect(keys).toContain(mod.client.id);
    const sub = await submit(tom.client, measurement('bodyHeight', 1812), fakeJpeg(), null);
    expect(sub.status).toBe(201);
    // Moderation ohne Altersbestätigung sieht und entscheidet Körpergröße …
    const queue = (await plain.client.get('/mod/verification')).body.items.map((i: { id: string }) => i.id);
    expect(queue).toContain(sub.body.id);
    expect((await plain.client.get(`/mod/verification/${sub.body.id}`)).status).toBe(200);
    expect((await plain.client.post(`/mod/verification/${sub.body.id}`, { decision: 'approve' })).status).toBe(200);
    const mine = (await tom.client.get('/verification/mine')).body;
    expect(mine.verified.map((v: { kind: string }) => v.kind)).toEqual(['bodyHeight']);
    // … aber keine Penismaße (die Warteschlange enthält sie nicht, Öffnen ist gesperrt)
    const intimate = (await submit(anna.client)).body;
    expect((await plain.client.get('/mod/verification')).body.items.map((i: { id: string }) => i.id)).not.toContain(intimate.id);
    expect((await plain.client.get(`/mod/verification/${intimate.id}`)).body.error).toBe('age_verification_required');
    expect((await plain.client.post(`/mod/verification/${intimate.id}`, { decision: 'approve' })).body.error).toBe('age_verification_required');
  });
});

/** Kleines „PNG“ (Signatur + Zufall) – der Server sieht nur Chiffretext; geprüft wird im Browser der Moderation. */
function fakePng(size = 2048): Uint8Array<ArrayBuffer> {
  const b = new Uint8Array(randomBytes(size));
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  return b;
}

/** Wie die App: Schlüssel für Umrisse holen, mit Bindung „silhouette“ verschlüsseln, einreichen. */
async function submitSilhouette(c: Client, m = measurement(), protocol: object | null = ERECT_BONE) {
  const keys = (await c.get(`/verification/moderator-keys?kind=${m.kind}&evidence=silhouette`)).body.items as { moderatorId: string; publicKey: PublicKeyJwk }[];
  const envelope = await encryptForModerators(fakePng(), keys, { ownerId: c.id, kind: m.kind, valueMm: m.valueMm, evidence: 'silhouette' });
  return c.post('/verification/submissions', { measurement: m, ...(protocol ? { protocol } : {}), envelope, consent: true, evidence: 'silhouette' });
}

describe('Umriss-Prüfung der Penislänge (Ergänzung 0.17.0)', () => {
  it('Selbstauskunft: Umriss einreichbar, Foto weiterhin gesperrt; Empfänger = alle Moderationskonten', async () => {
    const tom = await person(env.app, 'Tom'); // nur Selbstauskunft
    const pia = await person(env.app, 'Pia');
    setRole(env.app, pia.client, 'moderator'); // Moderation ohne echte Altersbestätigung
    // Foto: weiterhin weder Schlüssel noch Einreichung
    expect((await tom.client.get('/verification/moderator-keys?kind=penisLength&evidence=photo')).body.error).toBe('age_verification_required');
    // Auch mit der Umriss-Empfängerliste lässt sich kein Foto einreichen
    const silKeys = (await tom.client.get('/verification/moderator-keys?kind=penisLength&evidence=silhouette')).body.items;
    const pm = measurement();
    const asPhoto = await encryptForModerators(fakeJpeg(), silKeys, { ownerId: tom.client.id, kind: pm.kind, valueMm: pm.valueMm });
    expect((await tom.client.post('/verification/submissions', { measurement: pm, protocol: ERECT_BONE, envelope: asPhoto, consent: true })).body.error).toBe('age_verification_required');
    expect((await tom.client.post('/verification/submissions', { measurement: pm, protocol: ERECT_BONE, envelope: asPhoto, consent: true, evidence: 'photo' })).body.error).toBe('age_verification_required');
    // Umriss: Schlüssel aller nicht gesperrten Moderationskonten, auch ohne Altersbestätigung
    const ids = (await tom.client.get('/verification/moderator-keys?kind=penisLength&evidence=silhouette')).body.items.map((k: { moderatorId: string }) => k.moderatorId);
    expect(ids.sort()).toEqual([mod.client.id, mod2.client.id, pia.client.id].sort());
    // Gesperrte Moderation ist kein Empfänger
    env.app.visu.db.run('UPDATE users SET suspended_until = ? WHERE id = ?', '2030-01-01T00:00:00.000Z', pia.client.id);
    expect((await tom.client.get('/verification/moderator-keys?kind=penisLength&evidence=silhouette')).body.items).toHaveLength(2);
    env.app.visu.db.run('UPDATE users SET suspended_until = NULL WHERE id = ?', pia.client.id);
    // Umriss mit der (kürzeren) Foto-Empfängerliste → 409 (Liste muss vollständig sein)
    const photoKeysRes = await anna.client.get('/verification/moderator-keys?kind=penisLength');
    expect(photoKeysRes.status, JSON.stringify(photoKeysRes.body)).toBe(200);
    const photoKeys = photoKeysRes.body.items;
    const m = measurement();
    const partial = await encryptForModerators(fakePng(), photoKeys, { ownerId: tom.client.id, kind: m.kind, valueMm: m.valueMm, evidence: 'silhouette' });
    expect((await tom.client.post('/verification/submissions', { measurement: m, protocol: ERECT_BONE, envelope: partial, consent: true, evidence: 'silhouette' })).status).toBe(409);
    const r = await submitSilhouette(tom.client);
    expect(r.status).toBe(201);
    expect(VerificationSubmissionSchema.parse(r.body)).toMatchObject({ kind: 'penisLength', status: 'pending', evidence: 'silhouette' });
    expect(env.app.visu.db.get('SELECT evidence FROM verification_submissions WHERE id = ?', r.body.id)).toEqual({ evidence: 'silhouette' });
    expect(count('SELECT COUNT(*) AS n FROM verification_keys WHERE submission_id = ?', r.body.id)).toBe(3);
  });

  it('nur Penislänge: Umfang und Körpergröße als Umriss → 400', async () => {
    const tom = await person(env.app, 'Tom');
    expect((await tom.client.get('/verification/moderator-keys?kind=penisGirth&evidence=silhouette')).status).toBe(400);
    expect((await tom.client.get('/verification/moderator-keys?kind=bodyHeight&evidence=silhouette')).status).toBe(400);
    const keys = (await tom.client.get('/verification/moderator-keys?kind=bodyHeight')).body.items;
    const m = measurement('penisGirth', 120);
    const envelope = await encryptForModerators(fakePng(), keys, { ownerId: tom.client.id, kind: m.kind, valueMm: m.valueMm, evidence: 'silhouette' });
    expect((await tom.client.post('/verification/submissions', { measurement: m, protocol: ERECT_BONE, envelope, consent: true, evidence: 'silhouette' })).status).toBe(400);
    expect((await tom.client.post('/verification/submissions', { measurement: m, protocol: ERECT_BONE, envelope, consent: true, evidence: 'other' })).status).toBe(400);
  });

  it('Moderation ohne Altersbestätigung: sieht und entscheidet Umrisse, aber keine Penisfotos; Nachweis wird gespeichert und angezeigt', async () => {
    const tom = await person(env.app, 'Tom');
    const pia = await person(env.app, 'Pia');
    setRole(env.app, pia.client, 'moderator');
    const sil = (await submitSilhouette(tom.client)).body;
    const photo = (await submit(anna.client)).body;
    const queue = pageOf(ModVerificationItemSchema).parse((await pia.client.get('/mod/verification')).body);
    expect(queue.items.map((i) => i.id)).toEqual([sil.id]);
    expect(queue.total).toBe(1);
    expect(queue.items[0]).toMatchObject({ evidence: 'silhouette', canDecrypt: true, kind: 'penisLength' });
    // Altersbestätigte Moderation sieht beide, mit Nachweis
    const full = pageOf(ModVerificationItemSchema).parse((await mod.client.get('/mod/verification')).body);
    expect(Object.fromEntries(full.items.map((i) => [i.id, i.evidence]))).toEqual({ [sil.id]: 'silhouette', [photo.id]: 'photo' });
    expect((await pia.client.get(`/mod/verification/${photo.id}`)).body.error).toBe('age_verification_required');

    const detail = ModVerificationDetailSchema.parse((await pia.client.get(`/mod/verification/${sil.id}`)).body);
    expect(detail.evidence).toBe('silhouette');
    const binding = { ownerId: tom.client.id, kind: 'penisLength', valueMm: 152.5 };
    const plain = await decryptForModerator(pia.privateKey, pia.client.id, detail.envelope, { ...binding, evidence: 'silhouette' });
    expect(Array.from(plain.subarray(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47]);
    // Server gibt einen Umriss als Foto aus → Entschlüsselung scheitert (Nachweis ist mit gebunden)
    await expect(decryptForModerator(pia.privateKey, pia.client.id, detail.envelope, binding)).rejects.toThrow();
    const audit = (await mod2.client.get('/mod/audit')).body.items as { action: string; note: string }[];
    expect(audit[0]).toMatchObject({ action: 'verification.view', note: 'Umriss' });

    expect((await pia.client.post(`/mod/verification/${sil.id}`, { decision: 'approve' })).body).toEqual({ id: sil.id, status: 'approved' });
    expect(env.app.visu.db.get('SELECT ct, iv, measurement, evidence FROM verification_submissions WHERE id = ?', sil.id)).toEqual({ ct: null, iv: null, measurement: null, evidence: 'silhouette' });
    expect(count('SELECT COUNT(*) AS n FROM verification_keys WHERE submission_id = ?', sil.id)).toBe(0);
    expect(env.app.visu.db.get('SELECT evidence FROM value_verifications WHERE user_id = ?', tom.client.id)).toEqual({ evidence: 'silhouette' });
    const mine = MyVerificationsSchema.parse((await tom.client.get('/verification/mine')).body);
    expect(mine.submissions[0]).toMatchObject({ id: sil.id, status: 'approved', evidence: 'silhouette' });
    expect(mine.verified).toEqual([{ kind: 'penisLength', evidence: 'verified', valueMm: 152.5, at: env.clock.now().toISOString(), by: 'Pia', protocol: ERECT_BONE, basis: 'silhouette' }]);
    // Karte trägt „verifiziert“ mit Grundlage „Umriss“; Export enthält den Nachweis
    const card = (
      await tom.client.post(
        '/cards',
        cardInput({
          content: content((c) => {
            c.measurements.lengthMm = 152.5;
          }),
        }),
      )
    ).body;
    expect(CardSchema.parse((await anna.client.get(`/cards/${card.id}`)).body).verifiedValues).toEqual([expect.objectContaining({ kind: 'penisLength', basis: 'silhouette' })]);
    const exp = (await tom.client.get('/me/export')).body;
    expect(exp.verification.verified[0].basis).toBe('silhouette');
    expect(exp.verification.submissions[0].evidence).toBe('silhouette');
  });

  it('späteres Foto ersetzt den Umriss-Nachweis derselben Art; Verdacht auf Minderjährige gilt auch für Umrisse', async () => {
    const sil = (await submitSilhouette(anna.client)).body;
    await mod.client.post(`/mod/verification/${sil.id}`, { decision: 'approve' });
    expect((await anna.client.get('/verification/mine')).body.verified[0].basis).toBe('silhouette');
    const photo = (await submit(anna.client)).body;
    await mod.client.post(`/mod/verification/${photo.id}`, { decision: 'approve' });
    expect((await anna.client.get('/verification/mine')).body.verified[0].basis).toBe('photo');

    const tom = await person(env.app, 'Tom');
    const s2 = (await submitSilhouette(tom.client)).body;
    expect((await mod.client.post(`/mod/verification/${s2.id}`, { decision: 'minor', reason: 'Form wirkt kindlich' })).status).toBe(200);
    expect(count('SELECT COUNT(*) AS n FROM verification_submissions WHERE owner_id = ?', tom.client.id)).toBe(0);
    expect(env.app.visu.db.get<{ suspended_until: string }>('SELECT suspended_until FROM users WHERE id = ?', tom.client.id)!.suspended_until).toBe('9999-12-31T23:59:59.999Z');
  });

  it('Ablauf nach 14 Tagen löscht auch Umrisse', async () => {
    const tom = await person(env.app, 'Tom');
    const sub = (await submitSilhouette(tom.client)).body;
    env.clock.advance(14 * DAY + 1000);
    sweep(env.app.visu);
    expect(env.app.visu.db.get('SELECT status, ct, measurement FROM verification_submissions WHERE id = ?', sub.id)).toEqual({ status: 'expired', ct: null, measurement: null });
  });
});

describe('Migration 6', () => {
  it('ergänzt den Nachweis: bestehende Einreichungen und Werte gelten als Foto, nur photo/silhouette erlaubt', () => {
    // „Migration 6“ (Nummerierung der Kommentare) ist die letzte; der Datenbankstand (user_version) ist danach 6
    const last = MIGRATIONS[MIGRATIONS.length - 1]!;
    expect(last).toContain('ADD COLUMN evidence');
    expect(MIGRATIONS).toHaveLength(6);
    const db = new DatabaseSync(':memory:');
    for (const sql of MIGRATIONS.slice(0, -1)) db.exec(sql);
    db.exec("INSERT INTO users (id, pseudonym, pseudonym_key, auth_hash, auth_salt, enc_salt, public_key, sealed_key, age_verification, created_at, consents_at) VALUES ('u1', 'Alt', 'alt', 'h', 's', 'e', '{}', '{}', 'self', '2026-01-01', '2026-01-01')");
    db.exec("INSERT INTO verification_submissions (id, owner_id, kind, value_mm, status, created_at, expires_at, decided_at) VALUES ('s1', 'u1', 'penisLength', 150, 'approved', '2026-01-01', '2026-01-15', '2026-01-02')");
    db.exec("INSERT INTO value_verifications (user_id, kind, value_mm, verified_by_pseudonym, verified_at) VALUES ('u1', 'penisLength', 150, 'Moni', '2026-01-02')");
    db.exec(last);
    expect(db.prepare('SELECT evidence FROM verification_submissions').get()).toEqual({ evidence: 'photo' });
    expect(db.prepare('SELECT evidence FROM value_verifications').get()).toEqual({ evidence: 'photo' });
    expect(() => db.exec("UPDATE verification_submissions SET evidence = 'video'")).toThrow();
    expect(() => db.exec("UPDATE value_verifications SET evidence = 'silhouette'")).not.toThrow();
    db.close();
  });
});

