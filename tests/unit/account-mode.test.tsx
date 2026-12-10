// @vitest-environment jsdom
/**
 * Kontomodus in der App: Sperr-Entscheidung, Sprache vor der Registrierung, Navigation, Entwurf von „Modell bauen“,
 * Ablauf Wiederherstellungsschlüssel → „Mein Modell übernehmen“ und die Oberfläche der Sperre bzw. der Formulare.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountDialogs } from '@/components/account/AccountDialogs';
import { AuthGate } from '@/components/account/AuthGate';
import { AuthPanel } from '@/components/account/AuthPanel';
import { useAuthUi } from '@/components/account/authUi';
import { gatedPageFor, navItems } from '@/components/shell/nav';
import { effectiveLocale } from '@/i18n';
import { computeAccess, type AccessInput } from '@/online/serverInfo';
import { useOnline } from '@/online/session';
import { BUILDER_STORAGE_KEY, useBuilder } from '@/state/builder';
import { useSettings } from '@/state/settings';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }), usePathname: () => '/' }));

beforeAll(() => {
  const proto = HTMLDialogElement.prototype as unknown as { showModal?: () => void; close?: () => void };
  proto.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  proto.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
  // jsdom: kein Scrollen
  Element.prototype.scrollIntoView ??= function () {};
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 500 })));
});

beforeEach(() => {
  localStorage.clear();
  useSettings.getState().setLanguage('de');
  useOnline.getState().disable();
  useBuilder.getState().reset();
  useAuthUi.setState({ dialog: null, recovery: null, offerTakeover: false });
});
afterEach(() => cleanup());

const base: AccessInput = {
  hosted: false,
  enabled: true,
  serverUrl: 'https://visu.example',
  info: { serverUrl: 'https://visu.example', accountRequired: true, status: 'ok' },
  session: 'loggedOut',
};

describe('Sperr-Entscheidung (computeAccess)', () => {
  it('lokal ohne Server: nie gesperrt', () => {
    expect(computeAccess({ ...base, enabled: false })).toEqual({ accountMode: false, access: 'open' });
  });

  it('Server ohne Kontomodus: offen, auch abgemeldet', () => {
    expect(computeAccess({ ...base, info: { ...base.info, accountRequired: false } })).toEqual({ accountMode: false, access: 'open' });
  });

  it('Kontomodus: abgemeldet gesperrt, angemeldet offen, Prüfung läuft → warten', () => {
    expect(computeAccess(base)).toEqual({ accountMode: true, access: 'locked' });
    expect(computeAccess({ ...base, session: 'loggedIn' }).access).toBe('open');
    expect(computeAccess({ ...base, session: 'checking' }).access).toBe('loading');
    expect(computeAccess({ ...base, session: 'idle' }).access).toBe('loading');
    // Server nicht erreichbar: zuletzt gemeldeter Kontomodus gilt
    expect(computeAccess({ ...base, session: 'unreachable', info: { ...base.info, status: 'failed' } }).access).toBe('locked');
  });

  it('Angaben einer anderen Adresse zählen nicht', () => {
    expect(computeAccess({ ...base, info: { ...base.info, serverUrl: 'https://anders.example' } }).accountMode).toBe(false);
  });

  it('gehostet: Kontomodus wird angenommen, bis der Server etwas anderes meldet', () => {
    const hosted = { ...base, hosted: true, enabled: false, serverUrl: '', info: { serverUrl: null, accountRequired: null, status: 'idle' as const } };
    expect(computeAccess(hosted)).toEqual({ accountMode: true, access: 'loading' });
    expect(computeAccess({ ...hosted, info: { ...hosted.info, status: 'failed' } })).toEqual({ accountMode: true, access: 'locked' });
    expect(computeAccess({ ...base, hosted: true, info: { ...base.info, accountRequired: false } }).access).toBe('open');
  });
});

describe('Sprache vor der Registrierung', () => {
  it('im Kontomodus Englisch, solange keine Sprache gewählt wurde; sonst die gespeicherte', () => {
    expect(effectiveLocale('de', false, true)).toBe('en');
    expect(effectiveLocale('fr', true, true)).toBe('fr');
    expect(effectiveLocale('de', false, false)).toBe('de');
  });

  it('die Sprachauswahl merkt sich, dass gewählt wurde; Zurücksetzen behält das', () => {
    useSettings.setState({ languageChosen: false });
    useSettings.getState().setLanguage('fr');
    expect(useSettings.getState().languageChosen).toBe(true);
    useSettings.getState().resetAll();
    expect(useSettings.getState()).toMatchObject({ language: 'fr', languageChosen: true });
  });
});

describe('Navigation', () => {
  it('gesperrt: „Modell bauen“ zuerst, übrige Seiten mit Schloss (Einstellungen teilweise offen)', () => {
    const locked = navItems(true);
    expect(locked[0]).toMatchObject({ key: 'builder', href: '/modell/' });
    expect(locked.filter((n) => n.locked).map((n) => n.key)).toEqual(['studio', 'compare', 'statistics', 'competitions', 'library', 'community']);
    expect(navItems(false).map((n) => n.key)).not.toContain('builder');
  });

  it('Seiten der Sperre', () => {
    expect(gatedPageFor('/')).toBe('studio');
    expect(gatedPageFor('/body/')).toBe('studio');
    expect(gatedPageFor('/compare')).toBe('compare');
    expect(gatedPageFor('/community/')).toBe('community');
    expect(gatedPageFor('/modell/')).toBe('free');
    expect(gatedPageFor('/settings/')).toBe('free');
    expect(gatedPageFor('/gibt-es-nicht/')).toBe('free');
  });
});

describe('Entwurf von „Modell bauen“', () => {
  it('eigener lokaler Speicher, Änderungen merken, Rückgängig, Zurücksetzen', () => {
    const b = useBuilder.getState();
    expect(b.changed).toBe(false);
    b.update((c) => void (c.measurements.lengthMm = 151), 'measurements.lengthMm');
    expect(useBuilder.getState()).toMatchObject({ changed: true });
    expect(useBuilder.getState().content.measurements.lengthMm).toBe(151);
    const stored = JSON.parse(localStorage.getItem(BUILDER_STORAGE_KEY)!) as { state: Record<string, unknown> };
    expect(Object.keys(stored.state).sort()).toEqual(['changed', 'content', 'ctaDismissed']);
    // Getrennt vom Studio-Entwurf
    expect(localStorage.getItem('visu-editor-draft') ?? '').not.toContain('151');
    useBuilder.getState().undo();
    expect(useBuilder.getState().content.measurements.lengthMm).not.toBe(151);
    useBuilder.getState().redo();
    expect(useBuilder.getState().content.measurements.lengthMm).toBe(151);
    useBuilder.getState().reset();
    expect(useBuilder.getState()).toMatchObject({ changed: false, past: [] });
  });
});

describe('Wiederherstellungsschlüssel und „Mein Modell übernehmen“', () => {
  it('„Weiter“ erst nach Bestätigung; danach Angebot zum Übernehmen (nur nach Registrierung mit geändertem Entwurf)', async () => {
    useBuilder.getState().update((c) => void (c.measurements.lengthMm = 140), 'measurements.lengthMm');
    render(<AccountDialogs />);
    act(() => useAuthUi.getState().showRecovery('ABCD-EFGH-JKMN-PQRS-TVWX-YZ01-2345-6789', 'Rita', 'register'));
    expect(screen.getByTestId('recovery-key').textContent).toBe('ABCD-EFGH-JKMN-PQRS-TVWX-YZ01-2345-6789');
    const cont = screen.getByTestId('recovery-key-continue') as HTMLButtonElement;
    expect(cont.disabled).toBe(true);
    fireEvent.click(screen.getByTestId('recovery-key-saved'));
    expect(cont.disabled).toBe(false);
    fireEvent.click(cont);
    expect(useAuthUi.getState().recovery).toBeNull();
    expect(useAuthUi.getState().offerTakeover).toBe(true);
    expect(screen.getByTestId('takeover-accept')).toBeTruthy();

    // Erneuern/Zurücksetzen: kein Übernehmen-Angebot
    act(() => useAuthUi.setState({ offerTakeover: false }));
    act(() => useAuthUi.getState().showRecovery('ABCD-EFGH-JKMN-PQRS-TVWX-YZ01-2345-6789', 'Rita', 'renew'));
    fireEvent.click(screen.getByTestId('recovery-key-saved'));
    fireEvent.click(screen.getByTestId('recovery-key-continue'));
    expect(useAuthUi.getState().offerTakeover).toBe(false);
  });
});

describe('Oberfläche', () => {
  it('Passwort vergessen: offensichtlich falscher Schlüssel wird ohne Anfrage abgelehnt', async () => {
    useOnline.getState().enable('https://visu.example');
    const fetchMock = vi.mocked(fetch);
    fetchMock.mockClear();
    render(<AuthPanel initialMode="login" />);
    fireEvent.click(screen.getByTestId('login-forgot'));
    fireEvent.change(screen.getByTestId('recover-pseudonym'), { target: { value: 'Rita' } });
    fireEvent.change(screen.getByTestId('recover-key'), { target: { value: 'ABCD-EFGH' } });
    fireEvent.change(screen.getByTestId('recover-password'), { target: { value: 'neues-passwort-1' } });
    fireEvent.change(screen.getByTestId('recover-password2'), { target: { value: 'neues-passwort-1' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('recover-submit'));
    });
    expect((await screen.findByTestId('recover-error')).textContent).toContain('Wiederherstellungsschlüssel');
    const calls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(calls.some((u) => u.includes('/auth/recover'))).toBe(false);
  });

  it('Sperre: Vorschau mit Freischalt-Hinweis, Formular, Vorteile und weitere Teaser; Knopf wechselt zur Anmeldung', () => {
    render(<AuthGate page="compare" />);
    const gate = screen.getByTestId('auth-gate');
    expect(gate.getAttribute('data-page')).toBe('compare');
    expect(screen.getByTestId('locked-preview').textContent).toContain('Bis zu 12 Personen vergleichen');
    expect(screen.getByTestId('community-register-form')).toBeTruthy();
    expect(screen.getByTestId('benefits')).toBeTruthy();
    // Die Vorschau der Seite (Ganzkörper) wird in den Kacheln nicht wiederholt
    expect(screen.queryByTestId('teaser-lineup')).toBeNull();
    expect(screen.getByTestId('teaser-feet')).toBeTruthy();
    fireEvent.click(screen.getByTestId('gate-cta-login'));
    expect(screen.getByTestId('community-login-form')).toBeTruthy();
  });
});
