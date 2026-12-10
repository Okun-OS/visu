/**
 * Verifizierungsfotos (ADR-0019): Verschlüsselung für mehrere Moderationspersonen (Einmal-ECDH + HKDF + AES-GCM),
 * Bindung an Konto/Art/Wert, Abläufe des Clients (Einreichen mit einmaliger Wiederholung, Öffnen) und Voraussetzungen.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { VerificationEnvelopeSchema, type Me } from '@/domain/online/contract';
import type { PhotoMeasurement } from '@/domain/verification/types';
import { createApi } from '@/online/api';
import {
  CryptoFailure,
  decryptForModerator,
  encryptForModerators,
  generateKeyPair,
  importPrivateKey,
  isJpeg,
  type ModeratorEnvelope,
} from '@/online/crypto';
import {
  kindBlocked,
  openSubmission,
  prepareSilhouette,
  submitForVerification,
  submitSilhouetteForVerification,
  verificationBlockers,
  wipeOpened,
} from '@/online/verification';
import { encodeIndexedPng } from '@/domain/verification/png';
import { SILHOUETTE_COLORS } from '@/domain/verification/silhouette';
import { syntheticPhoto } from '../fixtures/syntheticPenisPhoto';
import { overlayGeometry } from '@/components/community/verificationOverlay';

async function moderator(id: string) {
  const k = await generateKeyPair();
  return { id, publicKey: k.publicJwk, privateKey: await importPrivateKey(k.privateJwk) };
}

function jpeg(n = 2048): Uint8Array<ArrayBuffer> {
  const b = globalThis.crypto.getRandomValues(new Uint8Array(new ArrayBuffer(n)));
  b.set([0xff, 0xd8, 0xff, 0xdb]);
  return b;
}

const binding = { ownerId: 'owner-1', kind: 'penisLength', valueMm: 152.5 };

function one(env: ModeratorEnvelope, id: string) {
  const key = env.keys.find((k) => k.moderatorId === id)!;
  return { iv: env.iv, ct: env.ct, key };
}

describe('Mehrere Empfänger', () => {
  it('jede Moderationsperson entschlüsselt mit dem eigenen Schlüssel; Hülle passt zum Vertrag', async () => {
    const [a, b, c] = await Promise.all([moderator('m-a'), moderator('m-b'), moderator('m-c')]);
    const data = jpeg(10_000);
    const env = await encryptForModerators(data, [a, b, c].map((m) => ({ moderatorId: m.id, publicKey: m.publicKey })), binding);
    expect(VerificationEnvelopeSchema.parse(env).keys).toHaveLength(3);
    // Je Empfänger eigener Einmal-Schlüssel
    expect(new Set(env.keys.map((k) => k.epk.x)).size).toBe(3);
    for (const m of [a, b, c]) {
      const plain = await decryptForModerator(m.privateKey, m.id, one(env, m.id), binding);
      expect(Array.from(plain)).toEqual(Array.from(data));
    }
  });

  it('falscher Schlüssel, fremde Verpackung, vertauschte Bindung oder Manipulation → decrypt_failed', async () => {
    const [a, b, x] = await Promise.all([moderator('m-a'), moderator('m-b'), moderator('m-x')]);
    const env = await encryptForModerators(jpeg(), [a, b].map((m) => ({ moderatorId: m.id, publicKey: m.publicKey })), binding);
    const fail = async (p: Promise<unknown>) => {
      const e = await p.then(
        () => null,
        (err: unknown) => err,
      );
      expect(e).toBeInstanceOf(CryptoFailure);
      expect((e as CryptoFailure).code).toBe('decrypt_failed');
    };
    await fail(decryptForModerator(x.privateKey, 'm-a', one(env, 'm-a'), binding)); // fremder privater Schlüssel
    await fail(decryptForModerator(b.privateKey, 'm-b', { ...one(env, 'm-a'), key: { ...one(env, 'm-a').key, moderatorId: 'm-b' } }, binding));
    await fail(decryptForModerator(a.privateKey, 'm-b', one(env, 'm-a'), binding)); // nicht für mich
    await fail(decryptForModerator(a.privateKey, 'm-a', one(env, 'm-a'), { ...binding, valueMm: 180 }));
    await fail(decryptForModerator(a.privateKey, 'm-a', one(env, 'm-a'), { ...binding, ownerId: 'owner-2' }));
    await fail(decryptForModerator(a.privateKey, 'm-a', one(env, 'm-a'), { ...binding, kind: 'penisGirth' }));
    const ct = env.ct.slice(0, 10) + (env.ct[10] === 'A' ? 'B' : 'A') + env.ct.slice(11);
    await fail(decryptForModerator(a.privateKey, 'm-a', { ...one(env, 'm-a'), ct }, binding));
  });

  it('ohne Empfänger oder Daten → invalid_input; JPEG-Erkennung', async () => {
    await expect(encryptForModerators(jpeg(), [], binding)).rejects.toThrow(CryptoFailure);
    const a = await moderator('m-a');
    await expect(encryptForModerators(new Uint8Array(0), [{ moderatorId: a.id, publicKey: a.publicKey }], binding)).rejects.toThrow(CryptoFailure);
    expect(isJpeg(jpeg())).toBe(true);
    expect(isJpeg(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe(false);
  });
});

const me = { user: { id: 'owner-1', pseudonym: 'Anna', role: 'user', premium: false }, age: { verified: true, method: 'mock', verifiedAt: '2027-01-01T00:00:00.000Z' } } as unknown as Me;

function measurement(): PhotoMeasurement {
  return {
    kind: 'penisLength',
    valueMm: 152.5,
    scale: { a: { x: 10, y: 100 }, b: { x: 10, y: 20 }, distanceMm: 80 },
    points: [
      { x: 50, y: 95 },
      { x: 50, y: 30 },
    ],
    image: { width: 200, height: 120 },
    liveCapture: true,
    capturedAt: '2027-01-15T09:00:00.000Z',
    warnings: [],
  };
}

describe('Abläufe des Clients', () => {
  it('Einreichen: Schlüssel holen, verschlüsseln, bei 409 genau einmal mit neuer Liste wiederholen', async () => {
    const [a, b] = await Promise.all([moderator('m-a'), moderator('m-b')]);
    const lists = [[a], [a, b]];
    const bodies: unknown[] = [];
    let keyCalls = 0;
    const api = createApi({
      serverUrl: 'https://community.example',
      fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const res = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
        if (url.includes('/verification/moderator-keys')) {
          const l = lists[Math.min(keyCalls++, 1)]!;
          return res(200, { items: l.map((m) => ({ moderatorId: m.id, publicKey: m.publicKey })) });
        }
        if (url.endsWith('/verification/submissions')) {
          bodies.push(JSON.parse(String(init?.body)));
          if (bodies.length === 1) return res(409, { error: 'conflict', message: 'Die Moderationsschlüssel haben sich geändert' });
          return res(201, { id: 's1', kind: 'penisLength', valueMm: 152.5, protocol: { state: 'erect', lengthReference: 'bonePressed' }, status: 'pending', reason: null, createdAt: '2027-01-15T10:00:00.000Z', expiresAt: '2027-01-29T10:00:00.000Z', decidedAt: null });
        }
        return res(404, { error: 'not_found' });
      }) as typeof fetch,
    });
    const image = new Blob([jpeg(3000)], { type: 'image/jpeg' });
    const sub = await submitForVerification(api, me, { measurement: measurement(), image }, { state: 'erect', lengthReference: 'bonePressed' });
    expect(sub.status).toBe('pending');
    expect(keyCalls).toBe(2);
    const last = bodies[1] as { envelope: ModeratorEnvelope; consent: boolean; protocol: unknown; measurement: PhotoMeasurement };
    expect(last.envelope.keys.map((k) => k.moderatorId)).toEqual(['m-a', 'm-b']);
    expect(last.consent).toBe(true);
    expect(last.protocol).toEqual({ state: 'erect', lengthReference: 'bonePressed' });
    // Kein Klartext im Body
    expect(JSON.stringify(bodies)).not.toContain('/9j/');
    // Moderation b öffnet die Einreichung
    const plain = await decryptForModerator(b.privateKey, 'm-b', one(last.envelope, 'm-b'), { ownerId: 'owner-1', kind: 'penisLength', valueMm: 152.5 });
    expect(isJpeg(plain)).toBe(true);
  });

  it('kein Nicht-JPEG, keine Einreichung ohne Moderation', async () => {
    const api = createApi({
      serverUrl: 'https://community.example',
      fetch: (async () => new Response(JSON.stringify({ items: [] }), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch,
    });
    await expect(submitForVerification(api, me, { measurement: measurement(), image: new Blob([new Uint8Array([1, 2, 3, 4])]) })).rejects.toBeInstanceOf(CryptoFailure);
    await expect(submitForVerification(api, me, { measurement: measurement(), image: new Blob([jpeg()]) })).rejects.toMatchObject({ code: 'conflict' });
  });

  it('Öffnen: lädt Chiffretext mit dem eigenen verpackten Schlüssel und entschlüsselt im Browser', async () => {
    const a = await moderator('m-a');
    const data = jpeg(5000);
    const env = await encryptForModerators(data, [{ moderatorId: a.id, publicKey: a.publicKey }], { ownerId: 'owner-1', kind: 'penisLength', valueMm: 152.5 });
    const detail = {
      id: 's1',
      owner: { id: 'owner-1', pseudonym: 'Anna', role: 'user', premium: false },
      kind: 'penisLength',
      valueMm: 152.5,
      protocol: { state: 'erect', lengthReference: 'bonePressed' },
      measurement: measurement(),
      createdAt: '2027-01-15T10:00:00.000Z',
      expiresAt: '2027-01-29T10:00:00.000Z',
      canDecrypt: true,
      envelope: { v: 1, iv: env.iv, ct: env.ct, key: env.keys[0] },
    };
    const api = createApi({
      serverUrl: 'https://community.example',
      fetch: (async () => new Response(JSON.stringify(detail), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch,
    });
    const opened = await openSubmission(api, a.privateKey, 'm-a', 's1');
    if (opened.evidence !== 'photo') throw new Error('Foto erwartet');
    expect(Array.from(opened.image)).toEqual(Array.from(data));
    // Moderation ohne echte Altersbestätigung: Penisfoto wird gar nicht erst entschlüsselt
    await expect(openSubmission(api, a.privateKey, 'm-a', 's1', { ageVerified: false })).rejects.toMatchObject({ code: 'age_verification_required' });
    // Server vertauscht den Wert → Fehler statt falsch zugeordnetem Foto
    const api2 = createApi({
      serverUrl: 'https://community.example',
      fetch: (async () => new Response(JSON.stringify({ ...detail, valueMm: 170 }), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch,
    });
    await expect(openSubmission(api2, a.privateKey, 'm-a', 's1')).rejects.toBeInstanceOf(CryptoFailure);
  });

  it('Voraussetzungen in fester Reihenfolge', () => {
    expect(verificationBlockers({ online: true, me, enabled: true, unlocked: true })).toEqual([]);
    expect(verificationBlockers({ online: false, me: null, enabled: false, unlocked: false })).toEqual(['offline', 'loggedOut', 'disabled', 'locked']);
    const unverified = { ...me, age: { verified: false, method: null, verifiedAt: null } } as Me;
    // Die echte Altersbestätigung gilt je Art: Körpergröße geht mit Selbstauskunft, Penismaße nicht
    expect(verificationBlockers({ online: true, me: unverified, enabled: true, unlocked: false })).toEqual(['locked']);
    expect(kindBlocked('bodyHeight', unverified)).toBe(false);
    expect(kindBlocked('penisLength', unverified)).toBe(true);
    expect(kindBlocked('penisGirth', unverified)).toBe(true);
    expect(kindBlocked('penisLength', me)).toBe(false);
  });
});

describe('Überlagerung für die Moderation', () => {
  it('skaliert Skalenmarken und Messpunkte auf die angezeigte Bildgröße', () => {
    const g = overlayGeometry(measurement(), 400, 240);
    expect(g.scale.a).toEqual({ x: 20, y: 200 });
    expect(g.scale.b).toEqual({ x: 20, y: 40 });
    expect(g.points).toEqual([
      { x: 100, y: 190 },
      { x: 100, y: 60 },
    ]);
    expect(g.mmPerPixel).toBeCloseTo(80 / 160, 6);
    expect(g.stroke).toBeGreaterThan(0);
  });
});

describe('Umriss-Prüfung: Abläufe des Clients (Ergänzung 0.17.0)', () => {
  const selfDeclared = { ...me, age: { verified: false, method: null, verifiedAt: null } } as Me;
  let photo: ReturnType<typeof syntheticPhoto>;
  let png: Uint8Array<ArrayBuffer>;
  beforeAll(async () => {
    photo = syntheticPhoto({ ppm: 3, width: 900, height: 520, skin: 'dark', background: 'white' });
    const r = await prepareSilhouette(photo.image, photo.measurement);
    if (!r.ok) throw new Error(`Umriss erwartet, erhalten ${r.reason}`);
    png = r.silhouette.png;
  });

  /** Server-Attrappe: Schlüsselliste, Einreichung und Einzelabruf (Detail wird aus der letzten Einreichung gebaut). */
  function fakeServer(mods: { id: string; publicKey: unknown }[]) {
    const urls: string[] = [];
    const bodies: { envelope: ModeratorEnvelope; evidence?: string; measurement: PhotoMeasurement; protocol?: unknown }[] = [];
    const api = createApi({
      serverUrl: 'https://community.example',
      fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        urls.push(url);
        const res = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
        if (url.includes('/verification/moderator-keys')) return res(200, { items: mods.map((m) => ({ moderatorId: m.id, publicKey: m.publicKey })) });
        if (url.endsWith('/verification/submissions')) {
          const b = JSON.parse(String(init?.body));
          bodies.push(b);
          return res(201, { id: 's1', kind: 'penisLength', valueMm: b.measurement.valueMm, protocol: b.protocol, status: 'pending', reason: null, createdAt: '2027-01-15T10:00:00.000Z', expiresAt: '2027-01-29T10:00:00.000Z', decidedAt: null, evidence: 'silhouette' });
        }
        if (url.includes('/mod/verification/')) {
          const b = bodies[bodies.length - 1]!;
          return res(200, {
            id: 's1',
            owner: { id: 'owner-1', pseudonym: 'Anna', role: 'user', premium: false },
            kind: 'penisLength',
            valueMm: b.measurement.valueMm,
            protocol: b.protocol,
            measurement: b.measurement,
            createdAt: '2027-01-15T10:00:00.000Z',
            expiresAt: '2027-01-29T10:00:00.000Z',
            canDecrypt: true,
            evidence: 'silhouette',
            envelope: { v: 1, iv: b.envelope.iv, ct: b.envelope.ct, key: b.envelope.keys[0] },
          });
        }
        return res(404, { error: 'not_found' });
      }) as typeof fetch,
    });
    return { api, urls, bodies };
  }

  it('Selbstauskunft: Penislänge als Umriss einreichbar, als Foto nicht', () => {
    expect(kindBlocked('penisLength', selfDeclared)).toBe(true);
    expect(kindBlocked('penisLength', selfDeclared, 'silhouette')).toBe(false);
    expect(kindBlocked('penisGirth', selfDeclared, 'photo')).toBe(true);
  });

  it('Einreichen: Schlüssel für Umrisse, Bindung „silhouette“, nur das PNG; Moderation öffnet und prüft vor der Anzeige', async () => {
    const a = await moderator('m-a');
    const srv = fakeServer([a]);
    const sub = await submitSilhouetteForVerification(srv.api, selfDeclared, { measurement: photo.measurement, png }, { state: 'erect', lengthReference: 'bonePressed' });
    expect(sub.evidence).toBe('silhouette');
    expect(srv.urls[0]).toContain('kind=penisLength');
    expect(srv.urls[0]).toContain('evidence=silhouette');
    const body = srv.bodies[0]!;
    expect(body.evidence).toBe('silhouette');
    expect(body.protocol).toEqual({ state: 'erect', lengthReference: 'bonePressed' });
    // Entschlüsselt nur mit der Bindung „silhouette“; Inhalt ist genau das PNG
    const binding = { ownerId: 'owner-1', kind: 'penisLength', valueMm: photo.measurement.valueMm };
    const plain = await decryptForModerator(a.privateKey, 'm-a', one(body.envelope, 'm-a'), { ...binding, evidence: 'silhouette' });
    expect(Array.from(plain)).toEqual(Array.from(png));
    await expect(decryptForModerator(a.privateKey, 'm-a', one(body.envelope, 'm-a'), binding)).rejects.toBeInstanceOf(CryptoFailure);
    // Moderation (auch ohne Altersbestätigung) öffnet den Umriss
    const opened = await openSubmission(srv.api, a.privateKey, 'm-a', 's1', { ageVerified: false });
    if (!('silhouette' in opened)) throw new Error('gültiger Umriss erwartet');
    expect(opened.silhouette.width).toBe(photo.measurement.image.width);
    expect(Math.abs(opened.info.endOffsetMm)).toBeLessThan(2);
    wipeOpened(opened);
    expect(opened.silhouette.indices.every((v) => v === 0)).toBe(true);
  });

  it('kein gültiges Umrissbild (z. B. Foto statt Umriss) → wird nicht gesendet bzw. bei der Moderation nicht angezeigt', async () => {
    const a = await moderator('m-a');
    const srv = fakeServer([a]);
    const fakeJpeg = jpeg(4000);
    await expect(submitSilhouetteForVerification(srv.api, selfDeclared, { measurement: photo.measurement, png: fakeJpeg })).rejects.toBeInstanceOf(CryptoFailure);
    expect(srv.urls).toHaveLength(0);
    // Manipulierter Client: verschlüsselt ein „Foto“ (JPEG) bzw. ein Bild mit fremden Pixeln als Umriss
    const { width: W, height: H } = photo.measurement.image;
    const noisy = await encodeIndexedPng(
      Uint8Array.from({ length: W * H }, (_, i) => (i * 2654435761) % 3),
      W,
      H,
      SILHOUETTE_COLORS,
    );
    for (const [payload, reason] of [
      [fakeJpeg, 'not-png'],
      [noisy, 'shape-outside'],
    ] as const) {
      const keys = [{ moderatorId: a.id, publicKey: a.publicKey }];
      const envelope = await encryptForModerators(payload, keys, { ownerId: 'owner-1', kind: 'penisLength', valueMm: photo.measurement.valueMm, evidence: 'silhouette' });
      srv.bodies.push({ envelope, evidence: 'silhouette', measurement: photo.measurement, protocol: { state: 'erect', lengthReference: 'bonePressed' } });
      const opened = await openSubmission(srv.api, a.privateKey, 'm-a', 's1');
      expect(opened).toMatchObject({ evidence: 'silhouette', invalid: reason });
      expect('silhouette' in opened).toBe(false);
    }
  });
});
