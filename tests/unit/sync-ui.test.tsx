// @vitest-environment jsdom
/**
 * Anzeige der Synchronisation (ADR-0020): Statustexte („Synchronisiert vor 2 Min.“, „Offline“, „Konflikt gelöst“),
 * „Jetzt synchronisieren“, Auswahl bei Daten eines anderen Kontos und „Auf diesem Gerät abmelden“ mit Löschfrage.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSettings } from '@/state/settings';
import type * as SyncModule from '@/storage/sync';

const engine = vi.hoisted(() => ({
  startVaultSync: vi.fn(),
  syncNow: vi.fn(async () => {}),
  resolveAccountMismatch: vi.fn(async () => {}),
  resetVault: vi.fn(async () => {}),
  signOutDevice: vi.fn(async () => ({ unsynced: false })),
}));
vi.mock('@/storage/sync', async (importOriginal) => ({ ...(await importOriginal<typeof SyncModule>()), ...engine }));

const { DeviceSignOut, formatAgo, SyncStatus } = await import('@/components/sync/SyncStatus');
const { useSyncStore } = await import('@/storage/sync');

const NOW = Date.parse('2027-02-01T12:00:00.000Z');
const base = { phase: 'synced' as const, lastSyncAt: new Date(NOW - 2 * 60_000).toISOString(), pending: false, conflicts: 0, conflictsAt: null, error: null, version: 3 };

beforeAll(() => {
  const proto = HTMLDialogElement.prototype as unknown as { showModal?: () => void; close?: () => void };
  proto.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  proto.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  useSettings.setState({ language: 'de' });
  for (const f of Object.values(engine)) f.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('formatAgo', () => {
  it('relativ in allen Sprachen', () => {
    const iso = new Date(NOW - 2 * 60_000).toISOString();
    expect(formatAgo(iso, 'de', 'gerade eben', NOW)).toBe('vor 2 Min.');
    expect(formatAgo(iso, 'en', 'just now', NOW)).toBe('2 min. ago');
    // Französisch mit geschütztem Leerzeichen
    expect(formatAgo(iso, 'fr', 'à l’instant', NOW)).toMatch(/^il y a 2\smin$/);
    expect(formatAgo(new Date(NOW - 10_000).toISOString(), 'de', 'gerade eben', NOW)).toBe('gerade eben');
    expect(formatAgo(new Date(NOW - 3 * 3600_000).toISOString(), 'de', 'gerade eben', NOW)).toBe('vor 3 Std.');
  });
});

describe('<SyncStatus />', () => {
  it('„Synchronisiert vor 2 Min.“ und „Jetzt synchronisieren“', async () => {
    useSyncStore.setState(base);
    render(<SyncStatus />);
    expect(engine.startVaultSync).toHaveBeenCalled();
    expect(screen.getByTestId('sync-status-label').textContent).toBe('Synchronisiert vor 2 Min.');
    expect(screen.getByTestId('sync-status').dataset.phase).toBe('synced');
    expect(screen.getByText(/Ende-zu-Ende verschlüsselt/)).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByTestId('sync-now')));
    expect(engine.syncNow).toHaveBeenCalledTimes(1);
  });

  it('offline mit wartenden Änderungen, Konflikt gelöst, Fehler, gesperrt', () => {
    useSyncStore.setState({ ...base, phase: 'offline', pending: true });
    const { rerender } = render(<SyncStatus />);
    expect(screen.getByTestId('sync-status-label').textContent).toBe('Offline');
    expect(screen.getByTestId('sync-status-hint').textContent).toContain('sobald wieder eine Verbindung besteht');

    act(() => useSyncStore.setState({ ...base, conflicts: 2, conflictsAt: new Date(NOW - 60_000).toISOString() }));
    rerender(<SyncStatus />);
    expect(screen.getByTestId('sync-conflicts').textContent).toBe('2 Konflikte gelöst – jeweils die neuere Änderung wurde übernommen.');

    act(() => useSyncStore.setState({ ...base, phase: 'error', error: 'tooLarge' }));
    expect(screen.getByTestId('sync-status-hint').textContent).toContain('zu groß');

    act(() => useSyncStore.setState({ ...base, phase: 'locked' }));
    expect(screen.getByTestId('sync-status-label').textContent).toBe('Synchronisierung gesperrt');
    expect(screen.queryByTestId('sync-now')).toBeNull();

    act(() => useSyncStore.setState({ ...base, phase: 'syncing' }));
    expect((screen.getByTestId('sync-now') as HTMLButtonElement).disabled).toBe(true);
  });

  it('Daten eines anderen Kontos: übernehmen oder (nach Rückfrage) ersetzen', async () => {
    useSyncStore.setState({ ...base, phase: 'mismatch' });
    render(<SyncStatus />);
    expect(screen.getByTestId('sync-mismatch').textContent).toContain('anderen Konto');
    await act(async () => fireEvent.click(screen.getByTestId('sync-mismatch-merge')));
    expect(engine.resolveAccountMismatch).toHaveBeenCalledWith('merge');
    fireEvent.click(screen.getByTestId('sync-mismatch-replace'));
    await act(async () => fireEvent.click(screen.getByTestId('sync-confirm')));
    expect(engine.resolveAccountMismatch).toHaveBeenLastCalledWith('replace');
  });

  it('nicht lesbarer Tresor: nach Rückfrage mit den Daten dieses Geräts neu anlegen', async () => {
    useSyncStore.setState({ ...base, phase: 'error', error: 'decrypt' });
    render(<SyncStatus />);
    expect(screen.getByTestId('sync-status-hint').textContent).toContain('nicht öffnen');
    fireEvent.click(screen.getByTestId('sync-reset'));
    expect(screen.getByText(/durch die Daten dieses Geräts ersetzt/)).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByTestId('sync-confirm')));
    expect(engine.resetVault).toHaveBeenCalledTimes(1);
  });

  it('kompakt: einzeilig mit Symbolknopf', () => {
    useSyncStore.setState(base);
    render(<SyncStatus compact />);
    expect(screen.getByTestId('sync-status-label').textContent).toBe('Synchronisierung: Synchronisiert vor 2 Min.');
    expect(screen.getByTestId('sync-now').getAttribute('aria-label')).toBe('Jetzt synchronisieren');
  });
});

describe('<DeviceSignOut />', () => {
  it('fragt nach dem Löschen und warnt vor nicht synchronisierten Änderungen', async () => {
    useSyncStore.setState({ ...base, pending: true });
    const done = vi.fn();
    render(<DeviceSignOut onDone={done} />);
    fireEvent.click(screen.getByTestId('device-signout'));
    expect(engine.syncNow).toHaveBeenCalled();
    expect(screen.getByTestId('device-signout-dialog').hasAttribute('open')).toBe(true);
    expect(screen.queryByTestId('device-signout-unsynced')).toBeNull();
    fireEvent.click(screen.getByTestId('device-signout-wipe'));
    expect(screen.getByTestId('device-signout-unsynced')).toBeTruthy();
    expect(screen.getByTestId('device-signout-confirm').textContent).toBe('Abmelden und löschen');
    fireEvent.click(screen.getByTestId('device-signout-wipe'));
    await act(async () => fireEvent.click(screen.getByTestId('device-signout-confirm')));
    expect(engine.signOutDevice).toHaveBeenCalledWith({ wipeLocal: false });
    expect(done).toHaveBeenCalled();
  });
});
