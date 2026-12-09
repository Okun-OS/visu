/**
 * API-Client der Online-Funktionen mit nachgebildetem `fetch`: Header, Cookies, Fehlerabbildung,
 * Antwortprüfung und „keine Messwerte in URLs“.
 */
import { describe, expect, it } from 'vitest';
import { defaultContent } from '@/domain/measurement/defaults';
import { API_PREFIX, type Card } from '@/domain/online/contract';
import { ApiError, createApi, endpointPath, QUERY_KEYS } from '@/online/api';
import { toCardContent } from '@/online/publish';

interface Call {
  url: string;
  init: RequestInit;
}

function json(status: number, body: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function mockApi(respond: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call = { url: String(input), init: init ?? {} };
    calls.push(call);
    return respond(call);
  }) as typeof fetch;
  return { api: createApi({ serverUrl: 'https://community.example', fetch: fetchImpl }), calls };
}

const header = (c: Call, name: string) => new Headers(c.init.headers).get(name);

const user = { id: 'u1', pseudonym: 'Testperson', role: 'user', premium: false } as const;

function card(over: Partial<Card> = {}): Card {
  return {
    id: 'c1',
    owner: user,
    title: 'Meine Karte',
    content: toCardContent(defaultContent(), { includeBody: false }),
    visibility: 'public',
    ranked: true,
    createdAt: '2026-12-09T10:00:00.000Z',
    updatedAt: '2026-12-09T10:00:00.000Z',
    verification: 'unverified',
    ...over,
  };
}

describe('Anfragen', () => {
  it('GET ohne Client-Header, mit Cookies (credentials: include), Pfad unter /api/v1', async () => {
    const { api, calls } = mockApi(() => json(200, { ageVerification: 'self', ok: true }));
    const h = await api.health();
    expect(h.ageVerification).toBe('self');
    expect(calls[0]!.url).toBe(`https://community.example${API_PREFIX}/health`);
    expect(calls[0]!.init.method).toBe('GET');
    expect(calls[0]!.init.credentials).toBe('include');
    expect(header(calls[0]!, 'x-visu-client')).toBeNull();
  });

  it('verändernde Anfragen tragen X-Visu-Client: 1 und einen JSON-Körper', async () => {
    const { api, calls } = mockApi(() => json(200, { authSalt: 'c2FsdA', encSalt: 'c2FsdDI', iterations: 310000 }));
    await api.prelogin('Testperson');
    const c = calls[0]!;
    expect(c.init.method).toBe('POST');
    expect(c.init.credentials).toBe('include');
    expect(header(c, 'x-visu-client')).toBe('1');
    expect(header(c, 'content-type')).toBe('application/json');
    expect(JSON.parse(String(c.init.body))).toEqual({ pseudonym: 'Testperson' });
  });

  it('DELETE und POST ohne Nutzdaten tragen ebenfalls den Header', async () => {
    const { api, calls } = mockApi(() => new Response(null, { status: 204 }));
    await api.deleteCard('c1');
    await api.logout();
    await api.withdraw('k1');
    expect(calls.map((c) => c.init.method)).toEqual(['DELETE', 'POST', 'DELETE']);
    for (const c of calls) expect(header(c, 'x-visu-client')).toBe('1');
    expect(calls[2]!.url).toBe(`https://community.example${API_PREFIX}/competitions/k1/entries/me`);
  });

  it('Pfadparameter werden kodiert', async () => {
    const { api, calls } = mockApi(() => json(200, { user, bio: '', cards: [] }));
    await api.user('Ä/../x');
    expect(calls[0]!.url).toBe(`https://community.example${API_PREFIX}/users/%C3%84%2F..%2Fx`);
    expect(() => endpointPath('card', {})).toThrow(ApiError);
  });

  it('Ereignisstrom-Adresse', () => {
    const { api } = mockApi(() => json(200, {}));
    expect(api.eventsUrl()).toBe(`https://community.example${API_PREFIX}/events`);
  });
});

describe('Fehlerabbildung', () => {
  it('Fehlercode aus dem Körper hat Vorrang', async () => {
    const { api } = mockApi(() => json(403, { error: 'blocked', message: 'blockiert' }));
    const e = await api.sendMessage({ to: 'u2', iv: 'aXY', ct: 'Y3Q' }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).code).toBe('blocked');
    expect((e as ApiError).status).toBe(403);
  });

  it('ohne lesbaren Körper: Code aus dem HTTP-Status', async () => {
    const cases: [number, string][] = [
      [401, 'unauthorized'],
      [404, 'not_found'],
      [409, 'conflict'],
      [413, 'payload_too_large'],
      [429, 'rate_limited'],
      [500, 'internal'],
      [503, 'internal'],
      [418, 'bad_request'],
    ];
    for (const [status, code] of cases) {
      const { api } = mockApi(() => new Response('nicht json', { status }));
      const e = (await api.me().catch((x: unknown) => x)) as ApiError;
      expect(e.code, String(status)).toBe(code);
      expect(e.status).toBe(status);
    }
  });

  it('unbekannter Fehlercode im Körper → Code aus dem Status', async () => {
    const { api } = mockApi(() => json(409, { error: 'irgendwas' }));
    expect(((await api.me().catch((x: unknown) => x)) as ApiError).code).toBe('conflict');
  });

  it('Netzwerkfehler → network', async () => {
    const { api } = mockApi(() => {
      throw new TypeError('Failed to fetch');
    });
    const e = (await api.health().catch((x: unknown) => x)) as ApiError;
    expect(e.code).toBe('network');
    expect(e.status).toBe(0);
  });
});

describe('Antwortprüfung', () => {
  it('gültige Karte wird angenommen, fehlerhafte abgelehnt', async () => {
    const ok = mockApi(() => json(200, card()));
    expect((await ok.api.card('c1')).title).toBe('Meine Karte');

    const { verification: _v, ...withoutVerification } = card();
    for (const bad of [withoutVerification, { ...card(), owner: { id: 'u1' } }, { ...card(), content: { measurements: { lengthMm: -5 } } }, 'kein objekt', null]) {
      const m = mockApi(() => json(200, bad));
      const e = (await m.api.card('c1').catch((x: unknown) => x)) as ApiError;
      expect(e).toBeInstanceOf(ApiError);
      expect(e.code).toBe('invalid_response');
    }
  });

  it('kaputtes JSON → invalid_response', async () => {
    const { api } = mockApi(() => new Response('{kaputt', { status: 200 }));
    expect(((await api.me().catch((x: unknown) => x)) as ApiError).code).toBe('invalid_response');
  });

  it('Listen als Array oder als { items, hasMore }', async () => {
    const a = mockApi(() => json(200, [card()]));
    const pa = await a.api.cards();
    expect(pa.items).toHaveLength(1);
    expect(pa.hasMore).toBe(false);
    const b = mockApi(() => json(200, { items: [card(), card({ id: 'c2' })], page: 2, hasMore: true }));
    const pb = await b.api.cards({ page: 2 });
    expect(pb.items.map((c) => c.id)).toEqual(['c1', 'c2']);
    expect(pb.page).toBe(2);
    expect(pb.hasMore).toBe(true);
    const c = mockApi(() => json(200, { items: [{ ...card(), verification: 'echt' }] }));
    expect(((await c.api.cards().catch((x: unknown) => x)) as ApiError).code).toBe('invalid_response');
  });

  it('Health ohne Modus der Altersverifikation wird abgelehnt', async () => {
    const { api } = mockApi(() => json(200, { ok: true }));
    expect(((await api.health().catch((x: unknown) => x)) as ApiError).code).toBe('invalid_response');
  });

  it('Seiten { items, page, pageSize, total }: „mehr“ aus der Gesamtzahl', async () => {
    const a = mockApi(() => json(200, { items: [card()], page: 1, pageSize: 20, total: 21 }));
    expect((await a.api.cards()).hasMore).toBe(true);
    const b = mockApi(() => json(200, { items: [card()], page: 2, pageSize: 20, total: 21 }));
    const pb = await b.api.cards({ page: 2 });
    expect(pb.hasMore).toBe(false);
    expect(pb.total).toBe(21);
  });

  it('Sperrliste { items: [{ user, createdAt }] } → Kontoangaben', async () => {
    const { api } = mockApi(() => json(200, { items: [{ user: { ...user, id: 'u9' }, createdAt: '2026-12-09T10:00:00.000Z' }] }));
    expect((await api.blocks()).items.map((u) => u.id)).toEqual(['u9']);
  });

  it('Gruppendetail flach mit Mitgliedern (null für Nicht-Mitglieder)', async () => {
    const group = { id: 'g1', name: 'Runde', description: '', visibility: 'public', owner: user, memberCount: 1, myRole: 'owner', createdAt: '2026-12-09T10:00:00.000Z' };
    const a = mockApi(() => json(200, { ...group, members: [{ user, role: 'owner', joinedAt: '2026-12-09T10:00:00.000Z' }] }));
    const da = await a.api.group('g1');
    expect(da.group.name).toBe('Runde');
    expect(da.members).toHaveLength(1);
    const b = mockApi(() => json(200, { ...group, myRole: null, members: null }));
    expect((await b.api.group('g1')).members).toBeUndefined();
  });

  it('Wettbewerb: flache Antwort mit Phase, eigenem Eintrag, Einladungscodes und Rangliste', async () => {
    const protocol = { state: 'erect', lengthReference: 'bonePressed', lengthPath: 'straight', primaryCircumference: 'mid', measuredBy: 'self' };
    const entry = { id: 'e1', competitionId: 'w1', user, value: 151, protocol, submittedAt: '2026-12-09T10:00:00.000Z', withdrawnAt: null, verification: 'unverified' };
    const { api, calls } = mockApi(() =>
      json(200, {
        id: 'w1',
        title: 'Runde',
        description: '',
        metric: { kind: 'length' },
        direction: 'desc',
        format: 'ranking',
        tiePolicy: 'shared',
        protocol,
        visibility: 'invite',
        groupId: null,
        participantLimit: 10,
        startAt: '2026-12-01T00:00:00.000Z',
        endAt: '2026-12-31T00:00:00.000Z',
        organizer: user,
        phase: 'closed',
        closedAt: '2026-12-09T10:00:00.000Z',
        entryCount: 1,
        myEntry: entry,
        inviteCodes: [
          { code: 'AKTIV', createdAt: '2026-12-01T00:00:00.000Z', revokedAt: null },
          { code: 'ALT', createdAt: '2026-12-01T00:00:00.000Z', revokedAt: '2026-12-02T00:00:00.000Z' },
        ],
        hidden: false,
        createdAt: '2026-12-01T00:00:00.000Z',
        ranking: [{ rank: 1, tied: false, entry }],
        bracket: null,
      }),
    );
    const d = await api.competition('w1', 'AKTIV');
    expect(d.competition.status).toBe('closed');
    expect(d.competition.joined).toBe(true);
    expect(d.competition.myValue).toBe(151);
    expect(d.competition.inviteCodes).toEqual(['AKTIV']);
    expect(d.ranking[0]).toMatchObject({ rank: 1, value: 151, verification: 'unverified' });
    expect(new URL(calls[0]!.url).searchParams.get('inviteCode')).toBe('AKTIV');
  });

  it('Chat und Nachrichten blättern per Cursor (before = Nachrichten-ID)', async () => {
    const { api, calls } = mockApi(() => json(200, { items: [], hasMore: false }));
    await api.chat('g1');
    await api.messages('u2', { before: 'm5' });
    expect(new URL(calls[0]!.url).search).toBe('');
    expect(new URL(calls[1]!.url).searchParams.get('before')).toBe('m5');
  });
});

describe('Eingaben und URLs', () => {
  it('Karte veröffentlichen: Messwerte nur im Körper, nie in der URL', async () => {
    const content = toCardContent({ ...defaultContent(), measurements: { lengthMm: 147.3, circumferenceMidMm: 121.9 } }, { includeBody: false });
    const { api, calls } = mockApi((c) => (c.init.method === 'GET' && !/\/cards\/c1$/.test(c.url) ? json(200, []) : json(200, card({ content }))));
    await api.createCard({ title: 'Karte', content, visibility: 'members', ranked: true, publishConsent: true });
    await api.updateCard('c1', { visibility: 'private', ranked: false, publishConsent: true });
    await api.cards({ sort: 'length', page: 3, owner: 'Testperson' });
    await api.card('c1');
    expect(calls[0]!.url).toBe(`https://community.example${API_PREFIX}/cards`);
    expect(String(calls[0]!.init.body)).toContain('147.3');
    expect(calls[1]!.init.method).toBe('PATCH');
    for (const c of calls) {
      expect(c.url).not.toMatch(/147|121|lengthMm|circumference(Mid|Base)/);
      const u = new URL(c.url);
      for (const k of u.searchParams.keys()) expect(QUERY_KEYS as readonly string[]).toContain(k);
    }
    expect(new URL(calls[2]!.url).searchParams.get('sort')).toBe('length');
  });

  it('Ranglisten: nur Aufzählungen und Seite als Abfrageparameter', async () => {
    const { api, calls } = mockApi(() => json(200, { items: [{ rank: 1, card: card(), value: 150 }] }));
    const r = await api.rankings({ metric: 'length', state: 'erect', lengthReference: 'bonePressed', direction: 'desc', page: 1 });
    expect(r.items[0]!.value).toBe(150);
    const u = new URL(calls[0]!.url);
    expect(u.pathname).toBe(`${API_PREFIX}/rankings`);
    expect(Object.fromEntries(u.searchParams)).toEqual({ metric: 'length', state: 'erect', lengthReference: 'bonePressed', direction: 'desc', page: '1' });
    // Unzulässige Werte erreichen den Server gar nicht
    const before = calls.length;
    const e = (await api.rankings({ metric: 'length; drop' as never }).catch((x: unknown) => x)) as ApiError;
    expect(e.code).toBe('invalid_request');
    expect(calls.length).toBe(before);
  });

  it('Wettbewerbseintrag: Wert nur im Körper', async () => {
    const { api, calls } = mockApi(() => new Response(null, { status: 204 }));
    await api.enter('k1', { value: 151.25, protocol: { state: 'erect', lengthReference: 'bonePressed', lengthPath: 'straight', primaryCircumference: 'mid', measuredBy: 'self' }, consent: true });
    expect(calls[0]!.url).toBe(`https://community.example${API_PREFIX}/competitions/k1/entries`);
    expect(calls[0]!.url).not.toContain('151');
    expect(JSON.parse(String(calls[0]!.init.body)).value).toBe(151.25);
  });

  it('ungültige Eingaben werden vor dem Senden abgelehnt (z. B. fehlende Einwilligung)', async () => {
    const { api, calls } = mockApi(() => json(200, card()));
    const content = toCardContent(defaultContent(), { includeBody: false });
    const e = (await api.createCard({ title: 'x', content, visibility: 'public', ranked: true, publishConsent: false as never }).catch((x: unknown) => x)) as ApiError;
    expect(e.code).toBe('invalid_request');
    const e2 = (await api.prelogin('1abc').catch((x: unknown) => x)) as ApiError;
    expect(e2.code).toBe('invalid_request');
    expect(calls).toHaveLength(0);
  });

  it('Login liefert Kontodaten, falls vorhanden, sonst null', async () => {
    const a = mockApi(() => json(200, { ok: true }));
    expect(await a.api.login({ pseudonym: 'Testperson', authSecret: 'YWJj' })).toBeNull();
  });
});
