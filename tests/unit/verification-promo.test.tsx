// @vitest-environment jsdom
/**
 * Hinweise „Werte verifizieren lassen“: Ableitung des Stands, geteilter Abruf von `GET /verification/mine`,
 * Darstellung je Variante (Banner, Hinweiszeile, Kontomenü), „Später“ (14 Tage je Ort) und nichts ohne Verbindung,
 * ohne Anmeldung oder wenn der Server die Verifizierung nicht anbietet.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Me, UserSummary, VerificationSubmission } from '@/domain/online/contract';
import type { PhotoMeasurement } from '@/domain/verification/types';
import { clearServerInfo } from '@/components/community/useServerInfo';
import { startPhotoMeasure, VerificationPromo } from '@/components/verification/VerificationPromo';
import {
  clearVerificationMine,
  deriveVerificationStatus,
  isSubmitted,
  loadVerificationMine,
  SNOOZE_MS,
  snoozeKey,
  useVerificationMine,
  type MyVerifications,
} from '@/components/verification/useVerificationStatus';
import { getApi, useOnline } from '@/online/session';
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

function meOf(user: UserSummary): Me {
  return {
    user,
    bio: '',
    profileVisibility: 'members',
    createdAt: '2026-12-09T10:00:00.000Z',
    keys: { publicKey: { kty: 'EC', crv: 'P-256', x: 'eA', y: 'eQ' }, encryptedPrivateKey: { iv: 'aXY', ct: 'Y3Q' }, encSalt: 'c2FsdA' },
    entitlements: { premium: false, premiumUntil: null, limits: { cards: 3, ownedGroups: 1, groupMembers: 50 } },
    unread: { messages: 0, notifications: 0 },
    suspendedUntil: null,
    age: { verified: false, method: null, verifiedAt: null },
  } as Me;
}

function photo(kind: PhotoMeasurement['kind'] = 'bodyHeight', valueMm = 1812, capturedAt = '2026-12-10T09:00:00.000Z'): PhotoMeasurement {
  return {
    kind,
    valueMm,
    scale: { a: { x: 10, y: 100 }, b: { x: 10, y: 20 }, distanceMm: 80 },
    points: [
      { x: 50, y: 95 },
      { x: 50, y: 30 },
    ],
    image: { width: 200, height: 120 },
    liveCapture: true,
    capturedAt,
    warnings: [],
  };
}

function submission(kind: VerificationSubmission['kind'], status: VerificationSubmission['status'], valueMm = 1812, createdAt = '2026-12-10T09:05:00.000Z'): VerificationSubmission {
  return {
    id: `s-${kind}-${status}`,
    kind,
    valueMm,
    protocol: null,
    status,
    reason: null,
    createdAt,
    expiresAt: '2026-12-24T09:05:00.000Z',
    decidedAt: null,
    evidence: 'photo',
  };
}

const mineOf = (p: Partial<MyVerifications> = {}): MyVerifications => ({ enabled: true, submissions: [], verified: [], ...p });
const verifiedValue = (kind: MyVerifications['verified'][number]['kind'], valueMm = 1812) => ({ kind, evidence: 'verified' as const, valueMm, at: '2026-12-10T10:00:00.000Z', by: 'Moni' });

describe('Stand der Verifizierung (reine Ableitung)', () => {
  const base = { enabled: true, loggedIn: true, session: [] };

  it('ohne Verbindung/Verifizierung, ohne Anmeldung, beim Laden und bei Fehlern: keine Hinweise', () => {
    expect(deriveVerificationStatus({ ...base, enabled: false, mine: mineOf() }).stage).toBe('disabled');
    expect(deriveVerificationStatus({ ...base, loggedIn: false, mine: mineOf() }).stage).toBe('loggedOut');
    expect(deriveVerificationStatus({ ...base, mine: null }).stage).toBe('loading');
    expect(deriveVerificationStatus({ ...base, mine: null, failed: true }).stage).toBe('disabled');
    expect(deriveVerificationStatus({ ...base, mine: mineOf({ enabled: false }) }).stage).toBe('disabled');
  });

  it('nichts gemessen → none; Foto-Messung nicht eingereicht → measured', () => {
    expect(deriveVerificationStatus({ ...base, mine: mineOf() })).toMatchObject({ stage: 'none', unsubmitted: 0, kinds: { bodyHeight: 'none', penisLength: 'none', penisGirth: 'none' } });
    const s = deriveVerificationStatus({ ...base, mine: mineOf(), session: [{ measurement: photo() }] });
    expect(s).toMatchObject({ stage: 'measured', unsubmitted: 1, kinds: { bodyHeight: 'measured' } });
  });

  it('eingereichte Foto-Messung (gleiche Art, gleicher Wert, nach der Aufnahme) zählt nicht mehr als offen', () => {
    const m = photo();
    expect(isSubmitted(m, mineOf({ submissions: [submission('bodyHeight', 'pending')] }))).toBe(true);
    // Anderer Wert, andere Art, zurückgezogen oder deutlich vor der Aufnahme: noch offen
    expect(isSubmitted(m, mineOf({ submissions: [submission('bodyHeight', 'pending', 1700)] }))).toBe(false);
    expect(isSubmitted(m, mineOf({ submissions: [submission('penisLength', 'pending')] }))).toBe(false);
    expect(isSubmitted(m, mineOf({ submissions: [submission('bodyHeight', 'withdrawn')] }))).toBe(false);
    expect(isSubmitted(m, mineOf({ submissions: [submission('bodyHeight', 'approved', 1812, '2026-12-01T00:00:00.000Z')] }))).toBe(false);
    // Bestätigter Wert aus dieser Messung
    expect(isSubmitted(m, mineOf({ verified: [verifiedValue('bodyHeight')] }))).toBe(true);
  });

  it('Vorrang: offene Foto-Messung > in Prüfung > bestätigt; Stand je Art', () => {
    const pending = mineOf({ submissions: [submission('bodyHeight', 'pending')] });
    expect(deriveVerificationStatus({ ...base, mine: pending })).toMatchObject({ stage: 'pending', pending: ['bodyHeight'], kinds: { bodyHeight: 'pending' } });
    const verified = mineOf({ verified: [verifiedValue('bodyHeight')] });
    const v = deriveVerificationStatus({ ...base, mine: verified });
    expect(v).toMatchObject({ stage: 'verified', verified: ['bodyHeight'], allVerified: false, kinds: { bodyHeight: 'verified', penisLength: 'none' } });
    const mixed = deriveVerificationStatus({ ...base, mine: verified, session: [{ measurement: photo('penisLength', 140) }] });
    expect(mixed).toMatchObject({ stage: 'measured', kinds: { bodyHeight: 'verified', penisLength: 'measured' } });
    const all = mineOf({ verified: [verifiedValue('bodyHeight'), verifiedValue('penisLength', 140), verifiedValue('penisGirth', 120)] });
    expect(deriveVerificationStatus({ ...base, mine: all }).allVerified).toBe(true);
  });
});

type Handler = (method: string, path: string) => { status: number; body?: unknown } | undefined;
let handler: Handler = () => undefined;
const requests: { method: string; path: string }[] = [];

beforeAll(() => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }));
  Element.prototype.scrollIntoView = function scrollIntoView() {};
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const method = init?.method ?? 'GET';
      const path = url.pathname.replace(/^\/api\/v1/, '');
      requests.push({ method, path });
      const r = handler(method, path) ?? { status: 404, body: { error: 'not_found' } };
      return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
    }),
  );
});

const health = (verification = true) => ({ status: 200, body: { ok: true, ageVerification: 'self', ageGate: 'verification', verification } });
const mineRequests = () => requests.filter((r) => r.path === '/verification/mine').length;

/** Server mit Verifizierung; `mine` = Antwort von `GET /verification/mine`. */
function serve(mine: MyVerifications = mineOf(), verification = true) {
  handler = (_m, p) => {
    if (p === '/health') return health(verification);
    if (p === '/verification/mine') return { status: 200, body: mine };
    return undefined;
  };
}

function login() {
  useOnline.getState().enable(SERVER);
  useOnline.getState().setMe(meOf(A));
}

beforeEach(() => {
  requests.length = 0;
  localStorage.clear();
  clearServerInfo();
  clearVerificationMine();
  usePhotoMeasurements.getState().clear();
  useSettings.getState().setLanguage('de');
  useSettings.getState().setStudioFilter('all');
  useOnline.getState().disable();
  serve();
});

afterEach(() => cleanup());

describe('Geteilter Abruf von GET /verification/mine', () => {
  it('gleichzeitige Aufrufe teilen sich eine Anfrage; frisches Ergebnis wird nicht erneut geladen', async () => {
    login();
    const api = getApi()!;
    let now = 1_000_000;
    const clock = { now: () => now };
    await Promise.all([loadVerificationMine(api, 'ua', clock), loadVerificationMine(api, 'ua', clock), loadVerificationMine(api, 'ua', clock)]);
    expect(mineRequests()).toBe(1);
    expect(useVerificationMine.getState()).toMatchObject({ key: `${SERVER}|ua`, status: 'ok' });
    await loadVerificationMine(api, 'ua', clock);
    expect(mineRequests()).toBe(1);
    now += 61_000;
    await loadVerificationMine(api, 'ua', clock);
    expect(mineRequests()).toBe(2);
  });

  it('Fehler: „failed“ (keine Hinweise), ebenfalls höchstens einmal pro Minute erneut', async () => {
    login();
    handler = () => ({ status: 500, body: { error: 'internal' } });
    const api = getApi()!;
    const clock = { now: () => 5_000 };
    await loadVerificationMine(api, 'ua', clock);
    await loadVerificationMine(api, 'ua', clock);
    expect(useVerificationMine.getState().status).toBe('failed');
    expect(mineRequests()).toBe(1);
  });

  it('mehrere Hinweise auf einer Seite: nur eine Anfrage', async () => {
    login();
    render(
      <>
        <VerificationPromo variant="inline" place="library" />
        <VerificationPromo variant="inline" place="compare" />
        <VerificationPromo variant="banner" place="mycards" />
        <VerificationPromo variant="chip" place="account" />
      </>,
    );
    await screen.findByTestId('verify-promo-library');
    expect(screen.getByTestId('verify-promo-compare')).toBeTruthy();
    expect(screen.getByTestId('verify-promo-mycards')).toBeTruthy();
    expect(screen.getByTestId('verify-promo-account')).toBeTruthy();
    expect(mineRequests()).toBe(1);
  });
});

describe('Hinweise: wann nichts erscheint', () => {
  it('offline (Online-Funktionen aus): nichts und keine Anfrage', async () => {
    const { container } = render(<VerificationPromo variant="banner" place="overview" />);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(container.innerHTML).toBe('');
    expect(requests).toHaveLength(0);
  });

  it('Server ohne Verifizierung: nichts, und der eigene Stand wird gar nicht abgefragt', async () => {
    serve(mineOf(), false);
    login();
    const { container } = render(<VerificationPromo variant="inline" place="library" />);
    await waitFor(() => expect(requests.some((r) => r.path === '/health')).toBe(true));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(container.innerHTML).toBe('');
    expect(mineRequests()).toBe(0);
  });

  it('nicht angemeldet: nichts', async () => {
    useOnline.getState().enable(SERVER);
    useOnline.getState().setMe(null);
    const { container } = render(<VerificationPromo variant="chip" place="account" />);
    await waitFor(() => expect(requests.some((r) => r.path === '/health')).toBe(true));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(container.innerHTML).toBe('');
    expect(mineRequests()).toBe(0);
  });

  it('Hinweiszeilen verschwinden, sobald etwas in Prüfung oder bestätigt ist; Übersicht zeigt „in Prüfung“, nicht „bestätigt“', async () => {
    serve(mineOf({ verified: [verifiedValue('bodyHeight')] }));
    login();
    const { container, unmount } = render(
      <>
        <VerificationPromo variant="inline" place="library" />
        <VerificationPromo variant="banner" place="overview" level={3} />
      </>,
    );
    await waitFor(() => expect(useVerificationMine.getState().status).toBe('ok'));
    expect(container.innerHTML).toBe('');
    unmount();
    clearVerificationMine();
    serve(mineOf({ submissions: [submission('bodyHeight', 'pending')] }));
    render(
      <>
        <VerificationPromo variant="inline" place="library" />
        <VerificationPromo variant="banner" place="overview" level={3} />
      </>,
    );
    const banner = await screen.findByTestId('verify-promo-overview');
    expect(banner.dataset.stage).toBe('pending');
    expect(banner.textContent).toContain('Deine Einreichung wird geprüft');
    expect(banner.textContent).toContain('In Prüfung: Körpergröße');
    expect(screen.queryByTestId('verify-promo-library')).toBeNull();
  });
});

describe('Hinweise: Darstellung je Variante', () => {
  it('Hinweiszeile: Einladung mit Link ins Studio; nach der Foto-Messung „jetzt einreichen“ mit Link zu „Meine Modellkarten“', async () => {
    login();
    render(<VerificationPromo variant="inline" place="compare" />);
    const promo = await screen.findByTestId('verify-promo-compare');
    expect(promo.dataset.stage).toBe('none');
    expect(promo.textContent).toContain('Werte verifizieren lassen.');
    expect(promo.textContent).toContain('Abzeichen „verifiziert“');
    expect(screen.getByTestId('verify-promo-compare-cta').getAttribute('href')).toBe('/#verify');
    act(() => usePhotoMeasurements.getState().add({ id: 'p1', profileId: null, measurement: photo(), image: new Blob() }));
    await waitFor(() => expect(screen.getByTestId('verify-promo-compare').dataset.stage).toBe('measured'));
    expect(screen.getByTestId('verify-promo-compare').textContent).toContain('Foto-Messung fertig – jetzt zur Verifizierung einreichen');
    expect(screen.getByTestId('verify-promo-compare-cta').getAttribute('href')).toBe('/community/?view=mycards');
  });

  it('Studio: Knopf startet die vorhandene Foto-Messung der Art (Filter wird geöffnet)', async () => {
    login();
    useSettings.getState().setStudioFilter('penis');
    const clicked = vi.fn();
    render(
      <>
        <VerificationPromo variant="inline" place="studio" startKind="bodyHeight" />
        <button type="button" data-testid="photo-measure-bodyHeight" onClick={clicked}>
          Mit Foto messen
        </button>
      </>,
    );
    const cta = await screen.findByTestId('verify-promo-studio-cta');
    expect(cta.textContent).toContain('Körpergröße per Foto messen');
    fireEvent.click(cta);
    expect(useSettings.getState().studioFilter).toBe('all');
    expect(clicked).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(screen.getByTestId('photo-measure-bodyHeight'));
  });

  it('startPhotoMeasure wartet, bis der Knopf erscheint, und klappt den Abschnitt auf', async () => {
    const clicked = vi.fn();
    startPhotoMeasure('penisLength');
    const details = document.createElement('details');
    const btn = document.createElement('button');
    btn.dataset.testid = 'photo-measure-penisLength';
    btn.addEventListener('click', clicked);
    details.append(btn);
    document.body.append(details);
    await waitFor(() => expect(clicked).toHaveBeenCalledTimes(1));
    expect(details.open).toBe(true);
    details.remove();
  });

  it('Banner: Titel, Vorteile, drei Schritte und Handlungsknopf; „Meine Modellkarten“ ohne „Später“', async () => {
    login();
    render(<VerificationPromo variant="banner" place="mycards" level={2} />);
    const banner = await screen.findByTestId('verify-promo-mycards');
    expect(screen.getByRole('heading', { level: 2, name: 'Lass deine Werte verifizieren' })).toBeTruthy();
    const steps = banner.querySelectorAll('.vpromo-steps li');
    expect([...steps].map((li) => li.textContent)).toEqual([
      expect.stringContaining('Mit Foto und Zollstock messen'),
      expect.stringContaining('Einreichen'),
      expect.stringContaining('Abzeichen „verifiziert“'),
    ]);
    expect([...steps].map((li) => (li as HTMLElement).dataset.state)).toEqual(['current', 'todo', 'todo']);
    expect(banner.textContent).toContain('Sichtbar in Ranglisten mit „nur verifizierte“');
    expect(banner.textContent).toContain('Körpergröße und Penismaße verifizieren lassen');
    expect(banner.textContent).toContain('Ende-zu-Ende verschlüsselt');
    expect(screen.getByTestId('verify-promo-mycards-cta').getAttribute('href')).toBe('/#verify');
    expect(screen.queryByTestId('verify-promo-mycards-dismiss')).toBeNull();
  });

  it('Banner „Meine Modellkarten“ nach der Bestätigung: „Verifiziert: …“, alle Schritte erledigt, „Weitere Werte verifizieren“', async () => {
    serve(mineOf({ verified: [verifiedValue('bodyHeight')] }));
    login();
    render(<VerificationPromo variant="banner" place="mycards" />);
    const banner = await screen.findByTestId('verify-promo-mycards');
    expect(banner.dataset.stage).toBe('verified');
    expect(banner.textContent).toContain('Verifiziert: Körpergröße');
    expect([...banner.querySelectorAll('.vpromo-steps li')].map((li) => (li as HTMLElement).dataset.state)).toEqual(['done', 'done', 'done']);
    expect(screen.getByTestId('verify-promo-mycards-cta').textContent).toContain('Weitere Werte verifizieren');
  });

  it('Kontomenü: Stand je Art („Körpergröße ✓ · Penis –“) und „Verifizieren“; schließt das Menü beim Klick', async () => {
    serve(mineOf({ verified: [verifiedValue('bodyHeight')], submissions: [submission('penisGirth', 'pending', 120)] }));
    login();
    const onNavigate = vi.fn();
    render(<VerificationPromo variant="chip" place="account" onNavigate={onNavigate} />);
    const chip = await screen.findByTestId('verify-promo-account');
    expect(screen.getByTestId('verify-promo-account-body').dataset.state).toBe('verified');
    expect(screen.getByTestId('verify-promo-account-body').textContent).toContain('Körpergröße: verifiziert');
    expect(screen.getByTestId('verify-promo-account-penis').dataset.state).toBe('pending');
    expect(chip.querySelector('.vpromo-chip-kinds')?.getAttribute('title')).toBe('Körpergröße: verifiziert · Penislänge: noch nicht verifiziert · Penisumfang: in Prüfung');
    const link = screen.getByTestId('verify-promo-account-link');
    expect(link.textContent).toBe('Verifizieren');
    expect(link.getAttribute('href')).toBe('/community/?view=mycards');
    fireEvent.click(link);
    expect(onNavigate).toHaveBeenCalled();
  });

  it('Englisch und Französisch', async () => {
    login();
    useSettings.getState().setLanguage('en');
    const { unmount } = render(<VerificationPromo variant="banner" place="overview" />);
    expect((await screen.findByTestId('verify-promo-overview')).textContent).toContain('Get your measurements verified');
    unmount();
    useSettings.getState().setLanguage('fr');
    render(<VerificationPromo variant="inline" place="rankings" />);
    expect((await screen.findByTestId('verify-promo-rankings')).textContent).toContain('vérifiées uniquement');
  });
});

describe('„Später“: 14 Tage je Ort', () => {
  it('blendet nur diesen Ort aus, bleibt nach dem Neuladen aus und kommt nach 14 Tagen wieder', async () => {
    login();
    const { unmount } = render(
      <>
        <VerificationPromo variant="inline" place="library" />
        <VerificationPromo variant="inline" place="statistics" />
      </>,
    );
    await screen.findByTestId('verify-promo-library');
    const before = Date.now();
    fireEvent.click(screen.getByTestId('verify-promo-library-dismiss'));
    await waitFor(() => expect(screen.queryByTestId('verify-promo-library')).toBeNull());
    expect(screen.getByTestId('verify-promo-statistics')).toBeTruthy();
    const until = Number(localStorage.getItem(snoozeKey('library')));
    expect(snoozeKey('library')).toBe('visu-promo-verify-library');
    expect(until).toBeGreaterThanOrEqual(before + SNOOZE_MS);
    expect(until).toBeLessThan(before + SNOOZE_MS + 60_000);
    unmount();

    // „Neu laden“: weiterhin ausgeblendet
    const second = render(<VerificationPromo variant="inline" place="library" />);
    await waitFor(() => expect(useVerificationMine.getState().status).toBe('ok'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.queryByTestId('verify-promo-library')).toBeNull();
    second.unmount();

    // 14 Tage später
    localStorage.setItem(snoozeKey('library'), String(Date.now() - 1));
    render(<VerificationPromo variant="inline" place="library" />);
    expect(await screen.findByTestId('verify-promo-library')).toBeTruthy();
  });

  it('Studio über „/#verify“ angesprungen: Hinweis erscheint trotz „Später“, Knopf hat den Fokus, Marke verschwindet', async () => {
    login();
    localStorage.setItem(snoozeKey('studio'), String(Date.now() + SNOOZE_MS));
    window.history.replaceState(null, '', '/#verify');
    render(<VerificationPromo variant="inline" place="studio" startKind="penisLength" />);
    const cta = await screen.findByTestId('verify-promo-studio-cta');
    expect(cta.textContent).toContain('Penislänge per Foto messen');
    await waitFor(() => expect(document.activeElement).toBe(cta));
    expect(window.location.hash).toBe('');
    expect(screen.queryByTestId('verify-promo-studio-dismiss')).toBeNull();
  });

  it('Kontomenü und „Meine Modellkarten“ lassen sich nicht ausblenden (zeigen immer den Stand)', async () => {
    login();
    localStorage.setItem(snoozeKey('mycards'), String(Date.now() + SNOOZE_MS));
    localStorage.setItem(snoozeKey('account'), String(Date.now() + SNOOZE_MS));
    render(
      <>
        <VerificationPromo variant="banner" place="mycards" />
        <VerificationPromo variant="chip" place="account" />
      </>,
    );
    expect(await screen.findByTestId('verify-promo-mycards')).toBeTruthy();
    expect(screen.getByTestId('verify-promo-account')).toBeTruthy();
  });
});
