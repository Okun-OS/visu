// @vitest-environment jsdom
/**
 * Oberfläche der Altersbestätigung und Verifizierung (ADR-0019) mit nachgebildetem Server: Konto-Knopf,
 * Voraussetzungen, Einreichen (echte Verschlüsselung für die Moderation), Ranglistenfilter, Prüfwarteschlange.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultContent } from '@/domain/measurement/defaults';
import type { Card, Me, UserSummary } from '@/domain/online/contract';
import type { PhotoMeasurement } from '@/domain/verification/types';
import { CommunityPage } from '@/components/community/CommunityPage';
import { useRoute } from '@/components/community/route';
import { clearServerInfo } from '@/components/community/useServerInfo';
import { decryptForModerator, encryptForModerators, generateKeyPair, importPrivateKey, type ModeratorEnvelope, type PublicKeyJwk } from '@/online/crypto';
import { toCardContent } from '@/online/publish';
import { useOnline } from '@/online/session';
import { usePhotoMeasurements } from '@/state/photoMeasurements';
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
const M: UserSummary = { id: 'um', pseudonym: 'Moni', role: 'moderator', premium: false };
const pub = { kty: 'EC', crv: 'P-256', x: 'eA', y: 'eQ' } as PublicKeyJwk;

function meOf(user: UserSummary, verified: boolean, publicKey: PublicKeyJwk = pub): Me {
  return {
    user,
    bio: '',
    profileVisibility: 'members',
    createdAt: '2026-12-09T10:00:00.000Z',
    keys: { publicKey, encryptedPrivateKey: { iv: 'aXY', ct: 'Y3Q' }, encSalt: 'c2FsdA' },
    entitlements: { premium: false, premiumUntil: null, limits: { cards: 3, ownedGroups: 1, groupMembers: 50 } },
    unread: { messages: 0, notifications: 0 },
    suspendedUntil: null,
    age: verified ? { verified: true, method: 'mock', verifiedAt: '2026-12-09T09:00:00.000Z' } : { verified: false, method: null, verifiedAt: null },
  };
}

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
    capturedAt: '2026-12-09T09:30:00.000Z',
    warnings: ['Zollstock leicht schräg'],
  };
}

function jpeg(): Uint8Array<ArrayBuffer> {
  const b = new Uint8Array(new ArrayBuffer(600));
  globalThis.crypto.getRandomValues(b);
  b.set([0xff, 0xd8, 0xff, 0xe0]);
  return b;
}

type Handler = (method: string, path: string, body: unknown, url: URL) => { status: number; body?: unknown } | undefined;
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
      const r = handler(method, path, body, url) ?? (path === '/blocks' ? { status: 200, body: [] } : { status: 404, body: { error: 'not_found' } });
      return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
    }),
  );
});

beforeEach(() => {
  requests.length = 0;
  localStorage.clear();
  clearServerInfo();
  usePhotoMeasurements.getState().clear();
  useSettings.getState().setLanguage('de');
  useOnline.getState().disable();
  useOnline.getState().enable(SERVER);
  useRoute.setState({ view: 'overview', id: null, ref: null, ready: false });
});

afterEach(() => cleanup());

function at(search: string) {
  window.history.replaceState(null, '', `/community/${search}`);
}

const health = (extra: object = {}) => ({ status: 200, body: { ok: true, ageVerification: 'mock', ageGate: 'all', verification: true, ...extra } });
const mineEmpty = { status: 200, body: { enabled: true, submissions: [], verified: [] } };

describe('Altersbestätigung', () => {
  it('Konto: ein klarer Knopf, Start beim Dienst; Hinweis oben, solange die Bestätigung fehlt', async () => {
    handler = (m, p) => {
      if (p === '/me') return { status: 200, body: meOf(A, false) };
      if (p === '/health') return health();
      if (m === 'POST' && p === '/age/start') return { status: 200, body: { url: 'javascript:alert(1)' } };
      return undefined;
    };
    at('?view=account');
    render(<CommunityPage />);
    const button = await screen.findByTestId('age-start');
    expect(button.textContent).toContain('Alter bestätigen (dauert ca. 1 Minute)');
    expect(screen.getByTestId('age-explain').textContent).toMatch(/Selfie-Altersschätzung/);
    expect(document.body.textContent).not.toMatch(/video/i);
    expect(await screen.findByTestId('community-age-required')).toBeTruthy();
    fireEvent.click(button);
    await waitFor(() => expect(requests.some((r) => r.method === 'POST' && r.path === '/age/start')).toBe(true));
  });

  it('bestätigtes Konto zeigt Datum und Dienst; Rücksprung „?age=ok“ wird gemeldet und aus der Adresse entfernt', async () => {
    handler = (_m, p) => {
      if (p === '/me') return { status: 200, body: meOf(A, true) };
      if (p === '/health') return health();
      return undefined;
    };
    at('?view=account&age=ok');
    render(<CommunityPage />);
    const status = await screen.findByTestId('age-status');
    await waitFor(() => expect(screen.getByTestId('age-status').dataset.verified).toBe('true'));
    expect(status.textContent).toContain('mock');
    expect(window.location.search).toBe('?view=account');
    expect(screen.queryByTestId('community-age-required')).toBeNull();
  });
});

describe('Verifizierung einreichen', () => {
  it('zeigt fehlende Voraussetzungen (Alter, Schlüssel) und sperrt das Einreichen', async () => {
    handler = (_m, p) => {
      if (p === '/me') return { status: 200, body: meOf(A, false) };
      if (p === '/health') return health();
      if (p === '/cards') return { status: 200, body: [] };
      if (p === '/verification/mine') return mineEmpty;
      return undefined;
    };
    usePhotoMeasurements.getState().add({ id: 'pm1', profileId: null, measurement: measurement(), image: new Blob([jpeg()], { type: 'image/jpeg' }) });
    at('?view=mycards');
    render(<CommunityPage />);
    const blockers = await screen.findByTestId('verification-blockers');
    await waitFor(() => expect(blockers.dataset.blockers).toBe('locked'));
    expect((screen.getByTestId('verification-submit-pm1') as HTMLButtonElement).disabled).toBe(true);
    // Penismaß ohne echte Altersbestätigung: eigener Hinweis am Eintrag (Körpergröße ginge mit Selbstauskunft)
    expect(screen.getByTestId('verification-needs-age-pm1').textContent).toContain('echter Altersbestätigung');
    expect(screen.getByTestId('verification-item-pm1').textContent).toContain('Zollstock leicht schräg');
  });

  it('verschlüsselt im Browser für die Moderation und reicht ein (kein Klartext im Body)', async () => {
    const mk = await generateKeyPair();
    const modKey = await importPrivateKey(mk.privateJwk);
    const own = await generateKeyPair();
    let submitted: { envelope: ModeratorEnvelope; protocol: unknown; consent: boolean } | null = null;
    handler = (m, p, body) => {
      if (p === '/me') return { status: 200, body: meOf(A, true) };
      if (p === '/health') return health();
      if (p === '/cards') return { status: 200, body: [] };
      if (p === '/verification/mine') return mineEmpty;
      if (p === '/verification/moderator-keys') return { status: 200, body: { items: [{ moderatorId: M.id, publicKey: mk.publicJwk }] } };
      if (m === 'POST' && p === '/verification/submissions') {
        submitted = body as typeof submitted;
        return { status: 201, body: { id: 's1', kind: 'penisLength', valueMm: 152.5, protocol: { state: 'erect', lengthReference: 'bonePressed' }, status: 'pending', reason: null, createdAt: '2026-12-09T10:00:00.000Z', expiresAt: '2026-12-23T10:00:00.000Z', decidedAt: null } };
      }
      return undefined;
    };
    const image = jpeg();
    usePhotoMeasurements.getState().add({ id: 'pm1', profileId: null, measurement: measurement(), image: new Blob([image], { type: 'image/jpeg' }) });
    useOnline.getState().setPrivateKey(await importPrivateKey(own.privateJwk));
    at('?view=mycards');
    render(<CommunityPage />);
    await waitFor(() => expect(useOnline.getState().me?.user.id).toBe(A.id));
    useOnline.getState().setPrivateKey(await importPrivateKey(own.privateJwk));
    const submit = await screen.findByTestId('verification-submit-pm1');
    await waitFor(() => expect((submit as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(submit);
    const confirm = await screen.findByTestId('verification-confirm');
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('verification-consent'));
    fireEvent.click(confirm);
    await waitFor(() => expect(submitted).not.toBeNull());
    expect(submitted!.consent).toBe(true);
    expect(submitted!.protocol).toEqual({ state: 'erect', lengthReference: 'bonePressed' });
    const plain = await decryptForModerator(modKey, M.id, { iv: submitted!.envelope.iv, ct: submitted!.envelope.ct, key: submitted!.envelope.keys[0]! }, { ownerId: A.id, kind: 'penisLength', valueMm: 152.5 });
    expect(Array.from(plain)).toEqual(Array.from(image));
    await waitFor(() => expect(screen.getByTestId('verification-item-pm1').textContent).toContain('eingereicht'));
  });
});

describe('Ranglisten und Karten', () => {
  function card(over: Partial<Card> = {}): Card {
    return {
      id: 'k1',
      owner: A,
      title: 'Karte k1',
      content: toCardContent(defaultContent(), { includeBody: false }),
      visibility: 'public',
      ranked: true,
      createdAt: '2026-12-09T10:00:00.000Z',
      updatedAt: '2026-12-09T10:00:00.000Z',
      verification: 'unverified',
      ...over,
    };
  }

  it('Filter „nur verifizierte“ fragt verified=true an; „verifiziert“ nur, wenn der Ranglistenwert gedeckt ist', async () => {
    const verifiedValues = [{ kind: 'penisLength' as const, evidence: 'verified' as const, valueMm: 131.2, at: '2026-12-09T10:00:00.000Z', by: 'Moni' }];
    handler = (_m, p) => {
      if (p === '/me') return { status: 200, body: meOf(A, true) };
      if (p === '/health') return health();
      if (p === '/rankings') return { status: 200, body: [{ rank: 1, card: card({ verifiedValues }), value: 131.2 }] };
      return undefined;
    };
    at('?view=rankings');
    render(<CommunityPage />);
    expect(await screen.findByTestId('badge-verified')).toBeTruthy();
    fireEvent.click(screen.getByTestId('ranking-only-verified').querySelector('input')!);
    await waitFor(() => expect(requests.some((r) => r.path === '/rankings' && new URL(r.url).searchParams.get('verified') === 'true')).toBe(true));
    // Umfang ist nicht bestätigt → „unverifiziert“
    fireEvent.change(screen.getByTestId('ranking-metric'), { target: { value: 'circumferenceMid' } });
    await waitFor(() => expect(screen.queryByTestId('badge-verified')).toBeNull());
    expect(screen.getByTestId('badge-unverified')).toBeTruthy();
  });
});

describe('Prüfwarteschlange', () => {
  it('entschlüsselt erst auf Klick im Browser, zeigt Angaben und sendet die Entscheidung', async () => {
    const mk = await generateKeyPair();
    const modKey = await importPrivateKey(mk.privateJwk);
    const image = jpeg();
    const env = await encryptForModerators(image, [{ moderatorId: M.id, publicKey: mk.publicJwk }], { ownerId: A.id, kind: 'penisLength', valueMm: 152.5 });
    const item = {
      id: 's1',
      owner: A,
      kind: 'penisLength',
      valueMm: 152.5,
      protocol: { state: 'erect', lengthReference: 'bonePressed' },
      measurement: measurement(),
      createdAt: '2026-12-09T10:00:00.000Z',
      expiresAt: '2026-12-23T10:00:00.000Z',
      canDecrypt: true,
    };
    let decision: unknown = null;
    handler = (m, p, body) => {
      if (p === '/me') return { status: 200, body: meOf(M, true, mk.publicJwk) };
      if (p === '/health') return health();
      if (p === '/mod/reports') return { status: 200, body: [] };
      if (p === '/mod/verification') return { status: 200, body: { items: decision ? [] : [item], page: 1, pageSize: 20, total: decision ? 0 : 1 } };
      if (m === 'GET' && p === '/mod/verification/s1') return { status: 200, body: { ...item, envelope: { v: 1, iv: env.iv, ct: env.ct, key: env.keys[0] } } };
      if (m === 'POST' && p === '/mod/verification/s1') {
        decision = body;
        return { status: 200, body: { id: 's1', status: 'approved' } };
      }
      return undefined;
    };
    at('?view=moderation');
    render(<CommunityPage />);
    await waitFor(() => expect(useOnline.getState().me?.user.id).toBe(M.id));
    useOnline.getState().setPrivateKey(modKey);
    const tabs = await screen.findByTestId('mod-tabs');
    fireEvent.click(tabs.querySelector('input[value="verification"]') ?? screen.getByRole('radio', { name: 'Verifizierung' }));
    const open = await screen.findByTestId('mod-verification-open-s1');
    expect(requests.some((r) => r.path === '/mod/verification/s1')).toBe(false);
    fireEvent.click(open);
    expect(await screen.findByTestId('mod-verification-review')).toBeTruthy();
    expect(screen.getByTestId('mod-verification-claimed').textContent).toContain('15,3 cm');
    expect(screen.getByTestId('mod-verification-photo')).toBeTruthy();
    expect(screen.queryByText(/herunterladen/i, { selector: 'button' })).toBeNull();
    expect((screen.getByTestId('mod-verification-reject') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('mod-verification-approve'));
    await waitFor(() => expect(decision).toEqual({ decision: 'approve', reason: '' }));
    await waitFor(() => expect(screen.queryByTestId('mod-verification-review')).toBeNull());
  });
});
