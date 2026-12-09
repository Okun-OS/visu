/**
 * Sitzungszustand, Server-Adresse, Ereignisstrom und Veröffentlichungsinhalt der Online-Funktionen.
 * Kernaussage: Der private Schlüssel und Kontodaten werden nie in localStorage geschrieben.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultContent } from '@/domain/measurement/defaults';
import { CardContentSchema, type Me } from '@/domain/online/contract';
import { generateKeyPair, importPrivateKey } from '@/online/crypto';
import { backoffDelay, BACKOFF_MAX_MS, createEventHub, type EventSourceLike, type ServerEvent } from '@/online/events';
import { cardToProfileContent, hasBodyData, importedAlias, toCardContent } from '@/online/publish';
import { normalizeServerUrl } from '@/online/url';
import type * as SessionTypes from '@/online/session';

class MemoryStorage {
  private m = new Map<string, string>();
  get length() {
    return this.m.size;
  }
  clear() {
    this.m.clear();
  }
  getItem(k: string) {
    return this.m.has(k) ? this.m.get(k)! : null;
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null;
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
  setItem(k: string, v: string) {
    this.m.set(k, String(v));
  }
  dump() {
    return [...this.m.values()].join('\n');
  }
}

const storage = new MemoryStorage();
type SessionModule = typeof SessionTypes;
let session: SessionModule;

beforeAll(async () => {
  vi.stubGlobal('localStorage', storage);
  session = await import('@/online/session');
});

const me = (): Me => ({
  user: { id: 'u1', pseudonym: 'Geheimpseudonym', role: 'user', premium: false },
  bio: 'Biotext',
  profileVisibility: 'members',
  createdAt: '2026-12-09T10:00:00.000Z',
  keys: { publicKey: { kty: 'EC', crv: 'P-256', x: 'eA', y: 'eQ' }, encryptedPrivateKey: { iv: 'aXY', ct: 'VERSIEGELT' }, encSalt: 'c2FsdA' },
  entitlements: { premium: false, premiumUntil: null, limits: { cards: 3, ownedGroups: 1, groupMembers: 50 } },
  unread: { messages: 2, notifications: 0 },
  suspendedUntil: null,
});

describe('Sitzungszustand', () => {
  beforeEach(() => {
    session.useOnline.getState().disable();
    storage.clear();
  });

  it('persistiert nur Einstellungen – nie privaten Schlüssel oder Kontodaten', async () => {
    const s = session.useOnline.getState();
    s.enable('https://community.example', new Date('2026-12-09T12:00:00.000Z'));
    s.setMe(me());
    const keys = await generateKeyPair();
    session.useOnline.getState().setPrivateKey(await importPrivateKey(keys.privateJwk));
    session.useOnline.getState().setBlocked([{ id: 'u9', pseudonym: 'Blockiert', role: 'user', premium: false }]);

    const raw = storage.getItem(session.ONLINE_STORAGE_KEY);
    expect(raw).not.toBeNull();
    const persisted = JSON.parse(raw!) as { state: Record<string, unknown> };
    expect(Object.keys(persisted.state).sort()).toEqual(['consentAt', 'enabled', 'serverUrl']);
    expect(persisted.state).toEqual({ enabled: true, serverUrl: 'https://community.example', consentAt: '2026-12-09T12:00:00.000Z' });
    const everything = storage.dump();
    for (const secret of ['Geheimpseudonym', 'VERSIEGELT', 'Biotext', 'Blockiert', String(keys.privateJwk.d), 'privateKey']) expect(everything).not.toContain(secret);
    // Im Arbeitsspeicher ist der Schlüssel vorhanden (nicht exportierbar)
    expect(session.useOnline.getState().privateKey?.extractable).toBe(false);
    expect(session.useOnline.getState().status).toBe('loggedIn');
  });

  it('Abmelden verwirft Kontodaten, Schlüssel und abgeleitete Unterhaltungsschlüssel', async () => {
    const s = session.useOnline.getState();
    s.enable('https://community.example');
    s.setMe(me());
    session.useOnline.getState().setPrivateKey(await importPrivateKey((await generateKeyPair()).privateJwk));
    session.conversationKeys.set('u2', session.useOnline.getState().privateKey!);
    session.useOnline.getState().clearSession();
    const after = session.useOnline.getState();
    expect(after.me).toBeNull();
    expect(after.privateKey).toBeNull();
    expect(after.status).toBe('loggedOut');
    expect(session.conversationKeys.size).toBe(0);
    expect(after.enabled).toBe(true);
  });

  it('Ausschalten entfernt die lokalen Online-Einstellungen', () => {
    session.useOnline.getState().enable('https://community.example');
    expect(session.getApi()).not.toBeNull();
    session.useOnline.getState().disable();
    const st = session.useOnline.getState();
    expect(st.enabled).toBe(false);
    expect(st.serverUrl).toBe('');
    expect(st.consentAt).toBeNull();
    expect(session.getApi()).toBeNull();
    expect(JSON.parse(storage.getItem(session.ONLINE_STORAGE_KEY)!).state).toEqual({ enabled: false, serverUrl: '', consentAt: null });
  });

  it('Rollen: Moderation nur für moderator/admin', () => {
    expect(session.isModerator(me())).toBe(false);
    expect(session.isModerator({ ...me(), user: { ...me().user, role: 'moderator' } })).toBe(true);
    expect(session.isModerator(null)).toBe(false);
  });
});

describe('Server-Adresse', () => {
  it('Produktion: https oder localhost', () => {
    expect(normalizeServerUrl(' https://community.example/ ', { production: true })).toEqual({ ok: true, url: 'https://community.example' });
    expect(normalizeServerUrl('https://example.org/visu/', { production: true })).toEqual({ ok: true, url: 'https://example.org/visu' });
    expect(normalizeServerUrl('http://localhost:8787', { production: true })).toEqual({ ok: true, url: 'http://localhost:8787' });
    expect(normalizeServerUrl('http://127.0.0.1:8787', { production: true })).toEqual({ ok: true, url: 'http://127.0.0.1:8787' });
    expect(normalizeServerUrl('http://community.example', { production: true })).toEqual({ ok: false, problem: 'insecure' });
    expect(normalizeServerUrl('http://community.example', { production: false })).toEqual({ ok: true, url: 'http://community.example' });
  });

  it('lehnt Leeres, Ungültiges, Zugangsdaten und Parameter ab', () => {
    expect(normalizeServerUrl('', { production: true })).toEqual({ ok: false, problem: 'empty' });
    expect(normalizeServerUrl('community.example', { production: true })).toEqual({ ok: false, problem: 'invalid' });
    expect(normalizeServerUrl('ftp://community.example', { production: true })).toEqual({ ok: false, problem: 'invalid' });
    expect(normalizeServerUrl('javascript:alert(1)', { production: true })).toEqual({ ok: false, problem: 'invalid' });
    expect(normalizeServerUrl('https://a:b@community.example', { production: true })).toEqual({ ok: false, problem: 'credentials' });
    expect(normalizeServerUrl('https://community.example/?x=1', { production: true })).toEqual({ ok: false, problem: 'query' });
    expect(normalizeServerUrl('https://community.example/#x', { production: true })).toEqual({ ok: false, problem: 'query' });
  });
});

class FakeSource implements EventSourceLike {
  static all: FakeSource[] = [];
  onopen: ((ev: Event) => unknown) | null = null;
  onerror: ((ev: Event) => unknown) | null = null;
  onmessage: ((ev: MessageEvent) => unknown) | null = null;
  named = new Map<string, (ev: MessageEvent) => void>();
  closed = false;
  constructor(readonly url: string) {
    FakeSource.all.push(this);
  }
  addEventListener(type: string, l: (ev: MessageEvent) => void) {
    this.named.set(type, l);
  }
  close() {
    this.closed = true;
  }
  emit(data: unknown, type?: string) {
    const ev = { data: typeof data === 'string' ? data : JSON.stringify(data) } as MessageEvent;
    if (type) this.named.get(type)?.(ev);
    else this.onmessage?.(ev);
  }
}

describe('Ereignisstrom', () => {
  it('verteilt nur gültige Ereignisse und baut nach Fehlern mit Backoff neu auf', () => {
    FakeSource.all = [];
    const timers: { fn: () => void; ms: number }[] = [];
    const hub = createEventHub((u) => new FakeSource(u), {
      set: ((fn: () => void, ms: number) => {
        timers.push({ fn, ms });
        return timers.length as unknown as ReturnType<typeof setTimeout>;
      }) as unknown as typeof setTimeout,
      clear: (() => {}) as typeof clearTimeout,
    });
    const got: ServerEvent[] = [];
    hub.subscribe((e) => got.push(e));
    hub.start('https://community.example/api/v1/events');
    const s1 = FakeSource.all[0]!;
    s1.onopen?.({} as Event);
    expect(hub.status).toBe('open');
    s1.emit({ type: 'message', from: 'u2', messageId: 'm1' });
    s1.emit({ type: 'chat', groupId: 'g1', messageId: 'c1' }, 'chat');
    s1.emit({ type: 'unbekannt' });
    s1.emit('{kaputt');
    expect(got.map((e) => e.type)).toEqual(['message', 'chat']);

    s1.onerror?.({} as Event);
    expect(s1.closed).toBe(true);
    expect(hub.status).toBe('retrying');
    expect(timers).toHaveLength(1);
    timers[0]!.fn();
    expect(FakeSource.all).toHaveLength(2);
    FakeSource.all[1]!.onerror?.({} as Event);
    expect(timers[1]!.ms).toBeGreaterThan(timers[0]!.ms * 1.2);
    hub.stop();
    expect(hub.status).toBe('idle');
  });

  it('Backoff wächst exponentiell bis höchstens 60 s (±25 %)', () => {
    expect(backoffDelay(0, () => 0.5)).toBe(1000);
    expect(backoffDelay(3, () => 0.5)).toBe(8000);
    expect(backoffDelay(20, () => 1)).toBeLessThanOrEqual(BACKOFF_MAX_MS * 1.25);
    expect(backoffDelay(20, () => 0)).toBeGreaterThanOrEqual(BACKOFF_MAX_MS * 0.75);
  });
});

describe('Veröffentlichungsinhalt', () => {
  it('ohne Zustimmung keine Körperdaten und keine Protokollnotizen', () => {
    const c = defaultContent();
    c.bodyParameters = { heightMm: 1800, weightKg: 80 };
    c.measurementProtocol.notes = 'private Notiz';
    const card = toCardContent(c, { includeBody: false });
    expect(card.bodyParameters).toEqual({});
    expect('notes' in card.measurementProtocol).toBe(false);
    expect(CardContentSchema.safeParse(card).success).toBe(true);
    expect(toCardContent(c, { includeBody: true }).bodyParameters).toEqual({ heightMm: 1800, weightKg: 80 });
    expect(hasBodyData(c)).toBe(true);
    expect(hasBodyData({ bodyParameters: {} })).toBe(false);
  });

  it('Übernahme in die Bibliothek: Alias mit „(Community)“, höchstens 60 Zeichen, Herkunft bleibt', () => {
    expect(importedAlias('Testkarte')).toBe('Testkarte (Community)');
    expect(importedAlias('x'.repeat(80))).toHaveLength(60);
    const content = toCardContent({ ...defaultContent(), provenance: 'synthetic' }, { includeBody: false });
    const p = cardToProfileContent({
      id: 'c1',
      owner: { id: 'u1', pseudonym: 'A', role: 'user', premium: false },
      title: 't',
      content,
      visibility: 'public',
      ranked: false,
      createdAt: '2026-12-09T10:00:00.000Z',
      updatedAt: '2026-12-09T10:00:00.000Z',
      verification: 'synthetic',
    });
    expect(p.provenance).toBe('synthetic');
    expect(p.measurements).toEqual(content.measurements);
  });
});
