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
import { decodeToImageData } from '@/components/verification/image';
import type * as ImageModule from '@/components/verification/image';
import { inspectSilhouettePng, prepareSilhouette } from '@/online/verification';
import { syntheticPhoto } from '../fixtures/syntheticPenisPhoto';

// jsdom hat keine Bilddecodierung: Pixel des Fotos kommen aus dem synthetischen Testbild
vi.mock('@/components/verification/image', async (orig) => ({ ...(await orig<typeof ImageModule>()), decodeToImageData: vi.fn() }));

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
    // Penislänge ohne echte Altersbestätigung: kein Foto-Knopf, stattdessen „Als Umriss einreichen“ (gesperrt, solange
    // der Schlüssel fehlt) und ein Hinweis, dass nur der Umriss gesendet wird
    expect(screen.queryByTestId('verification-submit-pm1')).toBeNull();
    expect((screen.getByTestId('verification-silhouette-pm1') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId('verification-needs-age-pm1').textContent).toContain('als Umriss');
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

describe('Umriss-Prüfung (Ergänzung 0.17.0)', () => {
  const photo = syntheticPhoto({ ppm: 3, width: 900, height: 520, skin: 'light', background: 'green' });

  it('Selbstauskunft: „Als Umriss einreichen“ zeigt die Vorschau und sendet nur das geprüfte Umrissbild', async () => {
    vi.mocked(decodeToImageData).mockResolvedValue(photo.image as unknown as ImageData);
    const mk = await generateKeyPair();
    const modKey = await importPrivateKey(mk.privateJwk);
    const own = await generateKeyPair();
    let submitted: { envelope: ModeratorEnvelope; evidence?: string; consent: boolean } | null = null;
    handler = (m, p, body, url) => {
      if (p === '/me') return { status: 200, body: meOf(A, false) };
      if (p === '/health') return health({ ageVerification: 'self' });
      if (p === '/cards') return { status: 200, body: [] };
      if (p === '/verification/mine') return mineEmpty;
      if (p === '/verification/moderator-keys') {
        if (url.searchParams.get('evidence') !== 'silhouette') return { status: 403, body: { error: 'age_verification_required' } };
        return { status: 200, body: { items: [{ moderatorId: M.id, publicKey: mk.publicJwk }] } };
      }
      if (m === 'POST' && p === '/verification/submissions') {
        submitted = body as typeof submitted;
        return {
          status: 201,
          body: { id: 's1', kind: 'penisLength', valueMm: photo.measurement.valueMm, protocol: { state: 'erect', lengthReference: 'bonePressed' }, status: 'pending', reason: null, createdAt: '2026-12-09T10:00:00.000Z', expiresAt: '2026-12-23T10:00:00.000Z', decidedAt: null, evidence: 'silhouette' },
        };
      }
      return undefined;
    };
    usePhotoMeasurements.getState().add({ id: 'pm1', profileId: null, measurement: photo.measurement, image: new Blob([jpeg()], { type: 'image/jpeg' }) });
    at('?view=mycards');
    render(<CommunityPage />);
    await waitFor(() => expect(useOnline.getState().me?.user.id).toBe(A.id));
    useOnline.getState().setPrivateKey(await importPrivateKey(own.privateJwk));
    const button = await screen.findByTestId('verification-silhouette-pm1');
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(button);
    expect(await screen.findByTestId('silhouette-preview')).toBeTruthy();
    expect(screen.getByTestId('verification-dialog').textContent).toContain('nur der Umriss');
    const confirm = screen.getByTestId('verification-confirm') as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.click(screen.getByTestId('verification-consent'));
    fireEvent.click(confirm);
    await waitFor(() => expect(submitted).not.toBeNull());
    expect(submitted!.evidence).toBe('silhouette');
    const plain = await decryptForModerator(
      modKey,
      M.id,
      { iv: submitted!.envelope.iv, ct: submitted!.envelope.ct, key: submitted!.envelope.keys[0]! },
      { ownerId: A.id, kind: 'penisLength', valueMm: photo.measurement.valueMm, evidence: 'silhouette' },
    );
    // Gesendet wird ein gültiges Umrissbild – kein JPEG/Foto
    expect(plain[0]).toBe(0x89);
    expect((await inspectSilhouettePng(plain, photo.measurement)).ok).toBe(true);
    expect(requests.some((r) => r.path === '/verification/moderator-keys' && new URL(r.url).searchParams.get('evidence') !== 'silhouette')).toBe(false);
  });

  it('kein sauberer Umriss (hautfarbener Untergrund) → Hinweis zum Neu-Aufnehmen, nichts wird gesendet', async () => {
    const bad = syntheticPhoto({ ppm: 3, width: 900, height: 520, skin: 'medium', background: 'skintone' });
    vi.mocked(decodeToImageData).mockResolvedValue(bad.image as unknown as ImageData);
    handler = (_m, p) => {
      if (p === '/me') return { status: 200, body: meOf(A, false) };
      if (p === '/health') return health({ ageVerification: 'self' });
      if (p === '/cards') return { status: 200, body: [] };
      if (p === '/verification/mine') return mineEmpty;
      return undefined;
    };
    usePhotoMeasurements.getState().add({ id: 'pm1', profileId: null, measurement: bad.measurement, image: new Blob([jpeg()], { type: 'image/jpeg' }) });
    const own = await generateKeyPair();
    at('?view=mycards');
    render(<CommunityPage />);
    await waitFor(() => expect(useOnline.getState().me?.user.id).toBe(A.id));
    useOnline.getState().setPrivateKey(await importPrivateKey(own.privateJwk));
    const button = await screen.findByTestId('verification-silhouette-pm1');
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(button);
    const failed = await screen.findByTestId('silhouette-failed');
    expect(failed.textContent).toContain('Untergrund');
    fireEvent.click(screen.getByTestId('verification-consent'));
    expect((screen.getByTestId('verification-confirm') as HTMLButtonElement).disabled).toBe(true);
    expect(requests.some((r) => r.path === '/verification/submissions')).toBe(false);
  });

  it('Moderation ohne Altersbestätigung: Umriss erst nach drei Prüfpunkten bestätigbar; ungültiges Bild wird nicht angezeigt', async () => {
    const prepared = await prepareSilhouette(photo.image, photo.measurement);
    if (!prepared.ok) throw new Error(prepared.reason);
    const mk = await generateKeyPair();
    const modKey = await importPrivateKey(mk.privateJwk);
    const binding = { ownerId: A.id, kind: 'penisLength', valueMm: photo.measurement.valueMm, evidence: 'silhouette' as const };
    const good = await encryptForModerators(prepared.silhouette.png, [{ moderatorId: M.id, publicKey: mk.publicJwk }], binding);
    const forged = await encryptForModerators(jpeg(), [{ moderatorId: M.id, publicKey: mk.publicJwk }], binding);
    const item = (id: string) => ({
      id,
      owner: A,
      kind: 'penisLength',
      valueMm: photo.measurement.valueMm,
      protocol: { state: 'erect', lengthReference: 'bonePressed' },
      measurement: photo.measurement,
      createdAt: '2026-12-09T10:00:00.000Z',
      expiresAt: '2026-12-23T10:00:00.000Z',
      canDecrypt: true,
      evidence: 'silhouette',
    });
    const decisions: { id: string; body: unknown }[] = [];
    handler = (m, p, body) => {
      if (p === '/me') return { status: 200, body: meOf(M, false, mk.publicJwk) };
      if (p === '/health') return health({ ageVerification: 'self' });
      if (p === '/mod/reports') return { status: 200, body: [] };
      if (p === '/mod/verification') {
        const items = [item('s1'), item('s2')].filter((i) => !decisions.some((d) => d.id === i.id));
        return { status: 200, body: { items, page: 1, pageSize: 20, total: items.length } };
      }
      if (m === 'GET' && p === '/mod/verification/s1') return { status: 200, body: { ...item('s1'), envelope: { v: 1, iv: good.iv, ct: good.ct, key: good.keys[0] } } };
      if (m === 'GET' && p === '/mod/verification/s2') return { status: 200, body: { ...item('s2'), envelope: { v: 1, iv: forged.iv, ct: forged.ct, key: forged.keys[0] } } };
      if (m === 'POST' && p.startsWith('/mod/verification/')) {
        const id = p.split('/').pop()!;
        decisions.push({ id, body });
        return { status: 200, body: { id, status: (body as { decision: string }).decision === 'approve' ? 'approved' : 'rejected' } };
      }
      return undefined;
    };
    at('?view=moderation');
    render(<CommunityPage />);
    await waitFor(() => expect(useOnline.getState().me?.user.id).toBe(M.id));
    useOnline.getState().setPrivateKey(modKey);
    const tabs = await screen.findByTestId('mod-tabs');
    fireEvent.click(tabs.querySelector('input[value="verification"]') ?? screen.getByRole('radio', { name: 'Verifizierung' }));
    expect((await screen.findByTestId('mod-verification-evidence-s1')).textContent).toContain('Umriss');
    fireEvent.click(await screen.findByTestId('mod-verification-open-s1'));
    expect(await screen.findByTestId('mod-verification-silhouette')).toBeTruthy();
    expect(screen.queryByTestId('mod-verification-photo')).toBeNull();
    const approve = screen.getByTestId('mod-verification-approve') as HTMLButtonElement;
    for (const k of ['scale', 'tip', 'shape']) {
      expect(approve.disabled).toBe(true);
      fireEvent.click(screen.getByTestId(`mod-silhouette-check-${k}`));
    }
    expect(approve.disabled).toBe(false);
    fireEvent.click(approve);
    await waitFor(() => expect(decisions).toEqual([{ id: 's1', body: { decision: 'approve', reason: '' } }]));
    await waitFor(() => expect(screen.queryByTestId('mod-verification-review')).toBeNull());

    // Gefälschte Einreichung (JPEG statt Umriss): nicht angezeigt, nur Ablehnen (Begründung vorbelegt)
    fireEvent.click(await screen.findByTestId('mod-verification-open-s2'));
    const invalid = await screen.findByTestId('mod-verification-silhouette-invalid');
    expect(invalid.textContent).toContain('Kein gültiges Umrissbild – nicht angezeigt');
    expect(screen.queryByTestId('mod-verification-silhouette')).toBeNull();
    expect(screen.queryByTestId('mod-silhouette-checks')).toBeNull();
    expect((screen.getByTestId('mod-verification-approve') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('mod-verification-reject'));
    await waitFor(() => expect(decisions[1]).toEqual({ id: 's2', body: { decision: 'reject', reason: 'Kein gültiges Umrissbild' } }));
  });

  it('bestätigte Werte zeigen „per Umriss geprüft“; die Kennzeichnung bleibt „verifiziert“', async () => {
    const verified = [{ kind: 'penisLength', evidence: 'verified', valueMm: 152.5, at: '2026-12-09T10:00:00.000Z', by: 'Moni', protocol: { state: 'erect', lengthReference: 'bonePressed' }, basis: 'silhouette' }];
    handler = (_m, p) => {
      if (p === '/me') return { status: 200, body: meOf(A, false) };
      if (p === '/health') return health({ ageVerification: 'self' });
      if (p === '/cards') return { status: 200, body: [] };
      if (p === '/verification/mine') return { status: 200, body: { enabled: true, submissions: [], verified } };
      return undefined;
    };
    at('?view=mycards');
    render(<CommunityPage />);
    expect((await screen.findByTestId('verification-basis-penisLength')).textContent).toBe('per Umriss geprüft');
    expect(screen.getByTestId('verification-verified').textContent).toContain('15,3 cm');
  });
});
