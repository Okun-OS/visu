// @vitest-environment jsdom
/**
 * Rauchtests der Community-Oberfläche mit nachgebildetem Server (`fetch`): ausgeschaltet, nicht angemeldet,
 * angemeldet (Nachrichten gesperrt), Einstellungen, reine Textdarstellung, Meldung mit Offenlegung.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultContent } from '@/domain/measurement/defaults';
import type { Me } from '@/domain/online/contract';
import { CommunityPage } from '@/components/community/CommunityPage';
import { ReportDialogHost, openReport } from '@/components/community/ReportDialog';
import { useRoute } from '@/components/community/route';
import { OnlineSettings } from '@/components/settings/OnlineSettings';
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

const me = (): Me => ({
  user: { id: 'u1', pseudonym: 'Testperson', role: 'user', premium: false },
  bio: '',
  profileVisibility: 'members',
  createdAt: '2026-12-09T10:00:00.000Z',
  keys: { publicKey: { kty: 'EC', crv: 'P-256', x: 'eA', y: 'eQ' }, encryptedPrivateKey: { iv: 'aXY', ct: 'Y3Q' }, encSalt: 'c2FsdA' },
  entitlements: { premium: false, premiumUntil: null, limits: { cards: 3, ownedGroups: 1, groupMembers: 50 } },
  unread: { messages: 2, notifications: 0 },
  suspendedUntil: null,
});

type Handler = (method: string, path: string, body: unknown) => { status: number; body?: unknown };
let handler: Handler = () => ({ status: 404, body: { error: 'not_found' } });
const requests: { method: string; path: string; body: unknown; headers: Headers }[] = [];

beforeAll(() => {
  // jsdom: <dialog> ohne showModal/close
  const proto = HTMLDialogElement.prototype as unknown as { showModal?: () => void; close?: () => void };
  proto.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  proto.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
  // jsdom: kein matchMedia (Farbschema-Umschalter im Seitenkopf)
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const method = init?.method ?? 'GET';
      const path = url.pathname.replace(/^\/api\/v1/, '') + url.search;
      const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
      requests.push({ method, path, body, headers: new Headers(init?.headers) });
      const r = handler(method, path, body);
      return new Response(r.body === undefined ? null : JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
    }),
  );
});

beforeEach(() => {
  requests.length = 0;
  localStorage.clear();
  useSettings.getState().setLanguage('de');
  useOnline.getState().disable();
  useRoute.setState({ view: 'overview', id: null, ref: null, ready: false });
  window.history.replaceState(null, '', '/community/');
});

afterEach(() => cleanup());

describe('Community-Seite', () => {
  it('ausgeschaltet: Erklärung und Link zu den Einstellungen, keine Netzanfrage', async () => {
    render(<CommunityPage />);
    expect(await screen.findByTestId('community-disabled')).toBeTruthy();
    expect(screen.getByTestId('community-to-settings').getAttribute('href')).toBe('/settings/#online');
    expect(requests).toHaveLength(0);
  });

  it('nicht angemeldet: Anmeldehinweis und Formular', async () => {
    handler = (m, p) => (m === 'GET' && p === '/me' ? { status: 401, body: { error: 'unauthorized' } } : { status: 404, body: { error: 'not_found' } });
    useOnline.getState().enable(SERVER);
    render(<CommunityPage />);
    expect(await screen.findByTestId('community-login-hint')).toBeTruthy();
    expect(screen.getByTestId('community-login-form')).toBeTruthy();
    expect(screen.queryByTestId('community-tab-messages')).toBeNull();
    expect(screen.getByTestId('community-tab-forum')).toBeTruthy();
    expect(requests[0]).toMatchObject({ method: 'GET', path: '/me' });
  });

  it('angemeldet nach Neuladen: Übersicht, Ungelesen-Zähler, Nachrichten gesperrt', async () => {
    handler = (m, p) => {
      if (p === '/me') return { status: 200, body: me() };
      if (p === '/blocks' || p === '/conversations' || p.startsWith('/groups')) return { status: 200, body: [] };
      return { status: 404, body: { error: 'not_found' } };
    };
    useOnline.getState().enable(SERVER);
    render(<CommunityPage />);
    expect(await screen.findByTestId('community-overview')).toBeTruthy();
    expect(screen.getByTestId('community-unread-badge').textContent).toBe('2');
    expect(screen.getAllByTestId('unlock-form').length).toBeGreaterThan(0);
    expect(useOnline.getState().privateKey).toBeNull();
    // Keine Kontodaten in localStorage
    expect(localStorage.getItem('visu-online')).not.toContain('Testperson');
  });

  it('Forum: Beiträge als reiner Text (kein HTML), Zeilenumbrüche bleiben, Kategorien übersetzt', async () => {
    const author = { id: 'u2', pseudonym: 'Andere', role: 'user', premium: false };
    const thread = { id: 't1', categoryId: 'c1', groupId: null, title: 'Messprotokoll', author, createdAt: '2026-12-09T10:00:00.000Z', lastPostAt: '2026-12-09T10:00:00.000Z', postCount: 1, locked: true, pinned: true, hidden: false };
    const card = {
      id: 'k1',
      owner: author,
      title: 'Karte',
      content: toCardContent(defaultContent(), { includeBody: false }),
      visibility: 'public',
      ranked: false,
      createdAt: '2026-12-09T10:00:00.000Z',
      updatedAt: '2026-12-09T10:00:00.000Z',
      verification: 'unverified',
    };
    const post = { id: 'p1', threadId: 't1', author, body: 'Zeile 1\n<img src=x onerror="alert(1)"><b>fett</b>', card, createdAt: '2026-12-09T10:00:00.000Z', editedAt: '2026-12-09T11:00:00.000Z', hidden: false };
    handler = (m, p) => {
      if (p === '/me') return { status: 200, body: me() };
      if (p === '/blocks') return { status: 200, body: [] };
      if (p === '/forum/threads/t1') return { status: 200, body: { thread, posts: [post] } };
      if (p.startsWith('/cards')) return { status: 200, body: [] };
      return { status: 404, body: { error: 'not_found' } };
    };
    useOnline.getState().enable(SERVER);
    window.history.replaceState(null, '', '/community/?view=thread&id=t1');
    render(<CommunityPage />);
    const body = await screen.findByTestId('post-body-p1');
    expect(body.textContent).toBe('Zeile 1\n<img src=x onerror="alert(1)"><b>fett</b>');
    expect(body.querySelector('img')).toBeNull();
    expect(body.querySelector('b')).toBeNull();
    expect(screen.getByTestId('post-edited')).toBeTruthy();
    expect(screen.getByTestId('thread-locked')).toBeTruthy();
    expect(screen.queryByTestId('forum-reply-form')).toBeNull();
    expect(screen.getByTestId('gallery-card-k1').textContent).toContain('unverifiziert');
  });
});

describe('Melden', () => {
  it('Direktnachricht: Klartext nur mit Zustimmung als excerpt', async () => {
    handler = () => ({ status: 204 });
    useOnline.getState().enable(SERVER);
    render(<ReportDialogHost />);
    act(() => openReport({ type: 'message', id: 'm1' }, 'entschlüsselter Text'));
    fireEvent.click(await screen.findByTestId('report-submit'));
    await waitFor(() => expect(requests.some((r) => r.path === '/reports')).toBe(true));
    const first = requests.find((r) => r.path === '/reports')!;
    expect(first.method).toBe('POST');
    expect(first.headers.get('x-visu-client')).toBe('1');
    expect(first.body).not.toHaveProperty('excerpt');

    requests.length = 0;
    act(() => openReport({ type: 'message', id: 'm2' }, 'entschlüsselter Text'));
    fireEvent.click(await screen.findByTestId('report-excerpt-consent'));
    fireEvent.click(screen.getByTestId('report-submit'));
    await waitFor(() => expect(requests.some((r) => r.path === '/reports')).toBe(true));
    expect(requests.find((r) => r.path === '/reports')!.body).toMatchObject({ target: { type: 'message', id: 'm2' }, excerpt: 'entschlüsselter Text' });
  });
});

describe('Einstellungen: Online-Funktionen', () => {
  it('Adresse prüfen, Testbetrieb anzeigen, nur mit Einwilligung einschalten', async () => {
    handler = (m, p) => (p === '/health' ? { status: 200, body: { ok: true, ageVerification: 'self' } } : { status: 404 });
    render(<OnlineSettings />);
    const input = screen.getByTestId('online-server-url') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'ftp://x' } });
    fireEvent.blur(input);
    expect(screen.getByTestId('online-url-hint').className).toContain('text-danger');

    fireEvent.change(input, { target: { value: `${SERVER}/` } });
    fireEvent.click(screen.getByTestId('online-health-check'));
    expect(await screen.findByTestId('online-age-self-warning')).toBeTruthy();
    expect(requests.at(-1)).toMatchObject({ method: 'GET', path: '/health' });

    const sw = screen.getByTestId('online-enable').querySelector('input') as HTMLInputElement;
    expect(sw.disabled).toBe(true);
    fireEvent.click(screen.getByTestId('online-consent'));
    expect(sw.disabled).toBe(false);
    fireEvent.click(sw);
    expect(useOnline.getState().enabled).toBe(true);
    expect(useOnline.getState().serverUrl).toBe(SERVER);
    expect(useOnline.getState().consentAt).not.toBeNull();
  });
});
