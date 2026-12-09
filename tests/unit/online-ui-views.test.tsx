// @vitest-environment jsdom
/**
 * Community-Ansichten mit nachgebildetem Server: Ende-zu-Ende-Nachrichten (echte Kryptografie),
 * Galerie, Gruppen, Ranglisten, Wettbewerbe, Moderation, Meine Modellkarten mit Veröffentlichungsdialog.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultContent } from '@/domain/measurement/defaults';
import type { Card, Me, UserSummary } from '@/domain/online/contract';
import { CommunityPage } from '@/components/community/CommunityPage';
import { useRoute } from '@/components/community/route';
import { decryptMessage, deriveConversationKey, encryptMessage, generateKeyPair, importPrivateKey, type PublicKeyJwk } from '@/online/crypto';
import { toCardContent } from '@/online/publish';
import { useOnline } from '@/online/session';
import { useSettings } from '@/state/settings';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const SERVER = 'http://localhost:8787';
const A: UserSummary = { id: 'ua', pseudonym: 'Alpha', role: 'user', premium: false };
const B: UserSummary = { id: 'ub', pseudonym: 'Bravo', role: 'user', premium: false };

function meOf(user: UserSummary, publicKey: PublicKeyJwk): Me {
  return {
    user,
    bio: '',
    profileVisibility: 'members',
    createdAt: '2026-12-09T10:00:00.000Z',
    keys: { publicKey, encryptedPrivateKey: { iv: 'aXY', ct: 'Y3Q' }, encSalt: 'c2FsdA' },
    entitlements: { premium: false, premiumUntil: null, limits: { cards: 3, ownedGroups: 1, groupMembers: 50 } },
    unread: { messages: 0, notifications: 0 },
    suspendedUntil: null,
  };
}

function card(id: string, owner: UserSummary, over: Partial<Card> = {}): Card {
  return {
    id,
    owner,
    title: `Karte ${id}`,
    content: toCardContent(defaultContent(), { includeBody: false }),
    visibility: 'public',
    ranked: true,
    createdAt: '2026-12-09T10:00:00.000Z',
    updatedAt: '2026-12-09T10:00:00.000Z',
    verification: 'unverified',
    ...over,
  };
}

type Handler = (method: string, path: string, body: unknown) => { status: number; body?: unknown } | undefined;
let handler: Handler = () => undefined;
const requests: { method: string; path: string; url: string; body: unknown }[] = [];

beforeAll(() => {
  const proto = HTMLDialogElement.prototype as unknown as { showModal?: () => void; close?: () => void };
  proto.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  proto.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
  // jsdom: kein WebGL → Viewer zeigt die Tabellenansicht
  HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const method = init?.method ?? 'GET';
      const path = url.pathname.replace(/^\/api\/v1/, '');
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
      requests.push({ method, path, url: url.href, body });
      const r = handler(method, path, body) ?? (path === '/blocks' ? { status: 200, body: [] } : { status: 404, body: { error: 'not_found' } });
      return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
    }),
  );
});

beforeEach(() => {
  requests.length = 0;
  localStorage.clear();
  useSettings.getState().setLanguage('de');
  useOnline.getState().disable();
  useOnline.getState().enable(SERVER);
  useRoute.setState({ view: 'overview', id: null, ref: null, ready: false });
});

afterEach(() => cleanup());

function at(search: string) {
  window.history.replaceState(null, '', `/community/${search}`);
}

describe('Direktnachrichten (Ende-zu-Ende)', () => {
  it('entschlüsselt eingehende Nachrichten und sendet nur Chiffretext', async () => {
    const ka = await generateKeyPair();
    const kb = await generateKeyPair();
    const privA = await importPrivateKey(ka.privateJwk);
    const privB = await importPrivateKey(kb.privateJwk);
    const kBA = await deriveConversationKey(privB, ka.publicJwk, B.id, A.id);
    const incoming = await encryptMessage(kBA, 'Hallo Alpha\nzweite Zeile', { from: B.id, to: A.id });
    const stored = [{ id: 'm1', from: B.id, to: A.id, ...incoming, createdAt: '2026-12-09T10:00:00.000Z', readAt: null }];
    handler = (m, p, body) => {
      if (p === '/me') return { status: 200, body: meOf(A, ka.publicJwk) };
      if (p === '/conversations') return { status: 200, body: [{ peer: B, lastAt: '2026-12-09T10:00:00.000Z', unread: 1 }] };
      if (p === `/users/${B.id}/key`) return { status: 200, body: { userId: B.id, publicKey: kb.publicJwk } };
      if (p === `/conversations/${B.id}/messages`) return { status: 200, body: { items: stored, hasMore: false } };
      if (p === `/conversations/${B.id}/read`) return { status: 204 };
      if (m === 'POST' && p === '/messages') {
        const b = body as { to: string; iv: string; ct: string };
        return { status: 200, body: { id: 'm2', from: A.id, to: b.to, iv: b.iv, ct: b.ct, createdAt: '2026-12-09T10:05:00.000Z', readAt: null } };
      }
      return undefined;
    };
    useOnline.getState().setPrivateKey(privA);
    at(`?view=conversation&id=${B.id}`);
    render(<CommunityPage />);
    // Sitzung prüfen setzt `me`; der Schlüssel bleibt im Arbeitsspeicher
    await waitFor(() => expect(useOnline.getState().me?.user.id).toBe(A.id));
    useOnline.getState().setPrivateKey(privA);

    expect(await screen.findByTestId('dm-e2e-banner')).toBeTruthy();
    const text = await screen.findByTestId('dm-text-m1');
    expect(text.textContent).toBe('Hallo Alpha\nzweite Zeile');
    await waitFor(() => expect(requests.some((r) => r.path === `/conversations/${B.id}/read` && r.method === 'POST')).toBe(true));

    fireEvent.change(screen.getByTestId('dm-input'), { target: { value: 'Antwort von Alpha' } });
    fireEvent.click(screen.getByTestId('dm-send'));
    await waitFor(() => expect(requests.some((r) => r.method === 'POST' && r.path === '/messages')).toBe(true));
    const sent = requests.find((r) => r.method === 'POST' && r.path === '/messages')!;
    expect(JSON.stringify(sent.body)).not.toContain('Antwort');
    const sb = sent.body as { to: string; iv: string; ct: string };
    expect(sb.to).toBe(B.id);
    // B kann entschlüsseln
    expect(await decryptMessage(kBA, sb, { from: A.id, to: B.id })).toBe('Antwort von Alpha');
    expect((await screen.findByTestId('dm-text-m2')).textContent).toBe('Antwort von Alpha');
  });

  it('manipulierte Nachricht wird als nicht entschlüsselbar angezeigt', async () => {
    const ka = await generateKeyPair();
    const kb = await generateKeyPair();
    const privA = await importPrivateKey(ka.privateJwk);
    const privB = await importPrivateKey(kb.privateJwk);
    const kBA = await deriveConversationKey(privB, ka.publicJwk, B.id, A.id);
    const incoming = await encryptMessage(kBA, 'echt', { from: B.id, to: A.id });
    // Server vertauscht die Richtung → Bindung schlägt fehl
    const stored = [{ id: 'm9', from: A.id, to: B.id, ...incoming, createdAt: '2026-12-09T10:00:00.000Z', readAt: null }];
    handler = (_m, p) => {
      if (p === '/me') return { status: 200, body: meOf(A, ka.publicJwk) };
      if (p === '/conversations') return { status: 200, body: [] };
      if (p === `/users/${B.id}/key`) return { status: 200, body: { userId: B.id, publicKey: kb.publicJwk } };
      if (p === `/conversations/${B.id}/messages`) return { status: 200, body: stored };
      return undefined;
    };
    at(`?view=conversation&id=${B.id}`);
    render(<CommunityPage />);
    await waitFor(() => expect(useOnline.getState().me).not.toBeNull());
    useOnline.getState().setPrivateKey(privA);
    expect(await screen.findByTestId('dm-undecryptable')).toBeTruthy();
  });
});

describe('Ansichten', () => {
  const pub = { kty: 'EC', crv: 'P-256', x: 'eA', y: 'eQ' } as PublicKeyJwk;

  it('Galerie und Kartendetail (ohne WebGL: Tabellenansicht), Übernahme in die Bibliothek', async () => {
    handler = (_m, p) => {
      if (p === '/me') return { status: 200, body: meOf(A, pub) };
      if (p === '/cards') return { status: 200, body: [card('k1', B), card('k2', B, { verification: 'synthetic' })] };
      if (p === '/cards/k1') return { status: 200, body: card('k1', B) };
      return undefined;
    };
    at('?view=gallery');
    render(<CommunityPage />);
    expect(await screen.findByTestId('gallery-card-k1')).toBeTruthy();
    expect(screen.getByTestId('gallery-card-k2').textContent).toContain('synthetisch');
    fireEvent.click(screen.getByText('Karte k1'));
    expect(await screen.findByTestId('card-detail')).toBeTruthy();
    const values = await screen.findAllByTestId('card-values');
    expect(values[0]!.textContent).toContain('cm');
    fireEvent.click(screen.getByTestId('card-import'));
    const { listProfiles } = await import('@/storage/profiles');
    await waitFor(async () => expect((await listProfiles()).some((p) => p.alias === 'Karte k1 (Community)' && p.tags.includes('community'))).toBe(true));
  });

  it('Ranglisten: Tabelle, Hinweis und Werte in gewählter Einheit', async () => {
    handler = (_m, p) => {
      if (p === '/me') return { status: 200, body: meOf(A, pub) };
      if (p === '/rankings') return { status: 200, body: [{ rank: 1, card: card('k1', B), value: 152.4 }] };
      return undefined;
    };
    useSettings.getState().setUnitSystem('imperial');
    at('?view=rankings');
    render(<CommunityPage />);
    const row = await screen.findByTestId('ranking-row-1');
    expect(row.textContent).toContain('6,00 in');
    expect(row.textContent).toContain('unverifiziert');
    expect(screen.getByTestId('ranking-note')).toBeTruthy();
    const q = new URL(requests.find((r) => r.path === '/rankings')!.url).searchParams;
    expect(q.get('metric')).toBe('length');
    useSettings.getState().setUnitSystem('metric');
  });

  it('Gruppe: Chat mit Hinweis „nicht Ende-zu-Ende verschlüsselt“, Einladung für Gründer/in', async () => {
    const group = { id: 'g1', name: 'Messrunde', description: 'Beschreibung', visibility: 'private', owner: A, memberCount: 2, myRole: 'owner', createdAt: '2026-12-09T10:00:00.000Z' };
    handler = (m, p) => {
      if (p === '/me') return { status: 200, body: meOf(A, pub) };
      if (p === '/groups/g1') return { status: 200, body: { ...group, members: [{ user: A, role: 'owner', joinedAt: '2026-12-09T10:00:00.000Z' }, { user: B, role: 'member', joinedAt: '2026-12-09T10:00:00.000Z' }] } };
      if (p === '/groups/g1/chat') return { status: 200, body: { items: [{ id: 'c1', groupId: 'g1', author: B, body: 'Hallo Gruppe', createdAt: '2026-12-09T10:00:00.000Z', hidden: false }], hasMore: false } };
      if (p === '/forum/threads') return { status: 200, body: [] };
      if (m === 'POST' && p === '/groups/g1/invites') return { status: 201, body: { groupId: 'g1', code: 'ABCD1234', maxUses: 1, uses: 0, expiresAt: '2026-12-16T10:00:00.000Z', createdAt: '2026-12-09T10:00:00.000Z' } };
      return undefined;
    };
    at('?view=group&id=g1');
    render(<CommunityPage />);
    expect(await screen.findByTestId('group-chat-notice')).toBeTruthy();
    expect((await screen.findByTestId('chat-msg-c1')).textContent).toContain('Hallo Gruppe');
    expect(screen.getByTestId(`group-remove-${B.id}`)).toBeTruthy();
    fireEvent.click(screen.getByTestId('group-invite-create'));
    expect((await screen.findByTestId('group-invite-code')).textContent).toBe('ABCD1234');
  });

  it('Online-Wettbewerb: Rangliste und Teilnahme mit Einwilligung', async () => {
    const comp = {
      id: 'w1',
      title: 'Längen-Runde',
      description: '',
      metric: { kind: 'length' },
      direction: 'desc',
      format: 'ranking',
      tiePolicy: 'shared',
      protocol: { state: 'erect', lengthReference: 'bonePressed', lengthPath: 'straight', primaryCircumference: 'mid', measuredBy: 'self' },
      visibility: 'public',
      participantLimit: 100,
      startAt: '2026-12-01T10:00:00.000Z',
      endAt: '2026-12-31T10:00:00.000Z',
      organizer: B,
      phase: 'open',
      closedAt: null,
      entryCount: 1,
      myEntry: null,
      inviteCodes: null,
      hidden: false,
      groupId: null,
      createdAt: '2026-12-01T10:00:00.000Z',
    };
    handler = (m, p) => {
      if (p === '/me') return { status: 200, body: meOf(A, pub) };
      if (p === '/competitions/w1') return { status: 200, body: { ...comp, ranking: [{ rank: 1, tied: false, entry: { id: 'e1', competitionId: 'w1', user: B, value: 150, protocol: comp.protocol, submittedAt: '2026-12-09T10:00:00.000Z', withdrawnAt: null, verification: 'unverified' } }], bracket: null } };
      if (m === 'POST' && p === '/competitions/w1/entries') return { status: 204 };
      return undefined;
    };
    at('?view=competition&id=w1');
    render(<CommunityPage />);
    expect((await screen.findByTestId('ocomp-row-1')).textContent).toContain('15,0 cm');
    fireEvent.change(screen.getByTestId('ocomp-value'), { target: { value: '14,2' } });
    const join = screen.getByTestId('ocomp-join') as HTMLButtonElement;
    expect(join.disabled).toBe(true);
    fireEvent.click(screen.getByTestId('ocomp-consent'));
    fireEvent.click(join);
    await waitFor(() => expect(requests.some((r) => r.method === 'POST' && r.path === '/competitions/w1/entries')).toBe(true));
    const entry = requests.find((r) => r.path === '/competitions/w1/entries')!;
    expect(entry.body).toMatchObject({ value: 142, consent: true });
    expect(entry.url).not.toContain('142');
  });

  it('Moderation: nur für Moderation; offengelegter Text gekennzeichnet', async () => {
    const mod = { ...A, role: 'moderator' as const };
    handler = (_m, p) => {
      if (p === '/me') return { status: 200, body: meOf(mod, pub) };
      if (p === '/mod/reports')
        return {
          status: 200,
          body: [
            { id: 'r1', target: { type: 'message', id: 'm1' }, reason: 'harassment', details: 'bitte prüfen', excerpt: 'offengelegt', reporter: B, status: 'open', createdAt: '2026-12-09T10:00:00.000Z', resolvedAt: null, note: null },
          ],
        };
      return undefined;
    };
    at('?view=moderation');
    render(<CommunityPage />);
    expect(await screen.findByTestId('community-tab-moderation')).toBeTruthy();
    const ex = await screen.findByTestId('mod-report-excerpt-r1');
    expect(ex.textContent).toContain('offengelegt');
    expect(ex.textContent).toContain('meldenden Person');
    expect(screen.getByTestId('mod-resolve-r1')).toBeTruthy();
  });

  it('Moderation ohne Rolle: kein Zugriff, kein Reiter', async () => {
    handler = (_m, p) => (p === '/me' ? { status: 200, body: meOf(A, pub) } : undefined);
    at('?view=moderation');
    render(<CommunityPage />);
    expect(await screen.findByTestId('mod-no-access')).toBeTruthy();
    expect(screen.queryByTestId('community-tab-moderation')).toBeNull();
  });

  it('Meine Modellkarten: Grenzen, Veröffentlichen nur mit Einwilligung, ohne Körperdaten', async () => {
    const created: unknown[] = [];
    handler = (m, p, body) => {
      if (p === '/me') return { status: 200, body: meOf(A, pub) };
      if (m === 'GET' && p === '/cards') return { status: 200, body: [card('k1', A)] };
      if (m === 'POST' && p === '/cards') {
        created.push(body);
        return { status: 200, body: card('k9', A) };
      }
      return undefined;
    };
    at('?view=mycards');
    render(<CommunityPage />);
    expect((await screen.findByTestId('mycards-limits')).textContent).toContain('1 von 3');
    fireEvent.click(screen.getByTestId('mycards-publish'));
    const submit = (await screen.findByTestId('publish-submit')) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByTestId('publish-title'), { target: { value: 'Meine erste Karte' } });
    fireEvent.click(screen.getByTestId('publish-consent'));
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    await waitFor(() => expect(created).toHaveLength(1));
    expect(created[0]).toMatchObject({ title: 'Meine erste Karte', publishConsent: true, content: { bodyParameters: {} } });
    expect(await screen.findByTestId('gallery-card-k9')).toBeTruthy();
  });
});
