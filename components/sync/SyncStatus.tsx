'use client';
/**
 * Verschlüsselte Synchronisation (ADR-0020) für das Kontomenü.
 *
 * Einbindung durch die App-Hülle:
 *  - `useVaultSync()` einmal app-weit (prüft die Sitzung und startet die Synchronisation; idempotent),
 *  - `<SyncStatus />` im Kontomenü („Synchronisiert vor 2 Min.“, „Offline“, „Konflikt gelöst“, „Jetzt
 *    synchronisieren“, Auswahl bei Daten eines anderen Kontos); `compact` für eine einzeilige Anzeige,
 *  - `<DeviceSignOut />` statt eines einfachen Abmelde-Knopfs (Frage „lokale Daten löschen?“).
 */
import { AlertTriangle, CloudCheck, CloudOff, CloudUpload, HardDrive, Lock, LogOut, RefreshCw, Users } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { Dialog } from '@/components/ui/Dialog';
import { LOCALE_TAG, type Locale } from '@/domain/i18n/locale';
import { useLocale, useT } from '@/i18n';
import { useSessionBootstrap } from '@/online/hooks';
import { syncedSettingsAdapter } from '@/state/syncedSettings';
import { resetVault, resolveAccountMismatch, signOutDevice, startVaultSync, syncNow, useSyncStore, type SyncStatus as SyncState } from '@/storage/sync';

/** Startet die Synchronisation app-weit (idempotent). Einmal in der App-Hülle aufrufen. */
export function useVaultSync(): void {
  useSessionBootstrap();
  useEffect(() => {
    startVaultSync({ settings: syncedSettingsAdapter });
  }, []);
}

/** Status der Synchronisation und Aktionen (für eigene Darstellungen). */
export function useSyncStatus(): SyncState & {
  syncNow: typeof syncNow;
  resolveAccountMismatch: typeof resolveAccountMismatch;
  resetVault: typeof resetVault;
  signOutDevice: typeof signOutDevice;
} {
  const status = useSyncStore();
  return { ...status, syncNow, resolveAccountMismatch, resetVault, signOutDevice };
}

/** „gerade eben“, „vor 2 Min.“, „vor 3 Std.“ … in der Oberflächensprache. */
export function formatAgo(iso: string, locale: Locale, justNow: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (!Number.isFinite(s) || s < 45) return justNow;
  const rtf = new Intl.RelativeTimeFormat(LOCALE_TAG[locale], { numeric: 'auto', style: 'short' });
  if (s < 3600) return rtf.format(-Math.max(1, Math.round(s / 60)), 'minute');
  if (s < 86_400) return rtf.format(-Math.round(s / 3600), 'hour');
  return rtf.format(-Math.round(s / 86_400), 'day');
}

/** Konflikthinweis so lange anzeigen (ms). */
const CONFLICT_NOTICE_MS = 10 * 60_000;

function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function SyncStatus({ compact = false }: { compact?: boolean }) {
  useVaultSync();
  const all = useT();
  const t = all.sync;
  const locale = useLocale();
  const s = useSyncStore();
  const now = useNow(30_000);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<'replace' | 'reset' | null>(null);

  const label =
    s.phase === 'synced' && s.lastSyncAt
      ? t.phase.synced(formatAgo(s.lastSyncAt, locale, t.justNow, now))
      : s.phase === 'synced'
        ? t.phase.synced(t.justNow)
        : t.phase[s.phase];
  const Icon =
    s.phase === 'syncing'
      ? RefreshCw
      : s.phase === 'synced'
        ? s.pending
          ? CloudUpload
          : CloudCheck
        : s.phase === 'offline'
          ? CloudOff
          : s.phase === 'locked'
            ? Lock
            : s.phase === 'mismatch'
              ? Users
              : s.phase === 'error'
                ? AlertTriangle
                : HardDrive;
  const tone = s.phase === 'error' || s.phase === 'mismatch' ? 'text-warning' : s.phase === 'synced' && !s.pending ? 'text-success' : 'faint';
  const canSync = s.phase !== 'off' && s.phase !== 'mismatch' && s.phase !== 'locked';
  const conflictNotice = s.conflicts > 0 && s.conflictsAt !== null && now - Date.parse(s.conflictsAt) < CONFLICT_NOTICE_MS;
  const hint =
    s.phase === 'error' && s.error
      ? t.errors[s.error]
      : s.phase === 'offline' && s.pending
        ? t.pendingOffline
        : s.phase === 'locked'
          ? t.lockedHint
          : s.phase === 'synced' && s.pending
            ? t.pending
            : null;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  const syncButton = canSync && (
    <button
      type="button"
      className={`btn btn-ghost btn-sm${compact ? ' btn-icon' : ''}`}
      onClick={() => void run(syncNow)}
      disabled={busy || s.phase === 'syncing'}
      aria-label={t.syncNow}
      title={t.syncNow}
      data-testid="sync-now"
    >
      <RefreshCw size={13} aria-hidden />
      {!compact && ` ${t.syncNow}`}
    </button>
  );

  return (
    <div className="sync-status stack" style={{ gap: 6 }} data-testid="sync-status" data-phase={s.phase} data-pending={String(s.pending)}>
      <div className="row" style={{ gap: 8, alignItems: 'center', flexWrap: 'nowrap' }}>
        <Icon size={15} className={`${tone}${s.phase === 'syncing' ? ' spin' : ''}`} aria-hidden />
        <span className={`small ${tone}`} role="status" aria-live="polite" data-testid="sync-status-label">
          {compact ? t.label + ': ' : ''}
          {label}
        </span>
        <span className="spacer" />
        {syncButton}
      </div>
      {!compact && hint && (
        <p className="small faint" style={{ margin: 0 }} data-testid="sync-status-hint">
          {hint}
        </p>
      )}
      {conflictNotice && (
        <p className="small text-warning" style={{ margin: 0 }} data-testid="sync-conflicts">
          {t.conflictResolved(s.conflicts)}
        </p>
      )}
      {s.phase === 'mismatch' && (
        <div className="callout warning small stack" style={{ gap: 8 }} data-testid="sync-mismatch">
          <strong>{t.mismatch.title}</strong>
          <span>{t.mismatch.text}</span>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void run(() => resolveAccountMismatch('merge'))} data-testid="sync-mismatch-merge">
              {t.mismatch.merge}
            </button>
            <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={() => setConfirm('replace')} data-testid="sync-mismatch-replace">
              {t.mismatch.replace}
            </button>
          </div>
        </div>
      )}
      {!compact && s.phase !== 'off' && (
        <p className="small faint" style={{ margin: 0 }}>
          {t.e2eNote}
        </p>
      )}
      {!compact && s.phase === 'error' && s.error === 'decrypt' && (
        <div className="row">
          <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={() => setConfirm('reset')} data-testid="sync-reset">
            {t.reset.button}
          </button>
        </div>
      )}
      <Dialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm === 'reset' ? t.errors.decrypt : t.mismatch.title}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setConfirm(null)}>
              {all.common.cancel}
            </button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await (confirm === 'reset' ? resetVault() : resolveAccountMismatch('replace'));
                  setConfirm(null);
                })
              }
              data-testid="sync-confirm"
            >
              {confirm === 'reset' ? t.reset.button : t.mismatch.replace}
            </button>
          </>
        }
      >
        <p>{confirm === 'reset' ? t.reset.confirm : t.mismatch.replaceConfirm}</p>
      </Dialog>
    </div>
  );
}

/**
 * „Abmelden“ mit Rückfrage: Auf diesem Gerät abmelden und optional alle lokalen Daten löschen. Vorher werden
 * ausstehende Änderungen hochgeladen (sofern möglich). Nach dem Löschen wird die Seite neu geladen.
 */
export function DeviceSignOut({ className, onDone }: { className?: string; onDone?: () => void }) {
  const t = useT();
  const ts = t.sync.signOut;
  const pending = useSyncStore((s) => s.pending);
  const [open, setOpen] = useState(false);
  const [wipe, setWipe] = useState(false);
  const [busy, setBusy] = useState(false);
  const id = useId();
  return (
    <>
      <button
        type="button"
        className={className ?? 'btn btn-ghost btn-sm'}
        onClick={() => {
          setOpen(true);
          if (pending) void syncNow();
        }}
        data-testid="device-signout"
      >
        <LogOut size={14} aria-hidden /> {ts.button}
      </button>
      <Dialog
        open={open}
        onClose={() => !busy && setOpen(false)}
        title={ts.title}
        testId="device-signout-dialog"
        footer={
          <>
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setOpen(false)}>
              {t.common.cancel}
            </button>
            <button
              type="button"
              className={`btn ${wipe ? 'btn-danger' : 'btn-primary'}`}
              disabled={busy}
              data-testid="device-signout-confirm"
              onClick={async () => {
                setBusy(true);
                try {
                  await signOutDevice({ wipeLocal: wipe });
                  setOpen(false);
                  // Nach dem Löschen neu laden: Entwürfe und Auswahl liegen auch im Arbeitsspeicher
                  if (wipe && typeof window !== 'undefined') window.location.reload();
                  else onDone?.();
                } finally {
                  setBusy(false);
                }
              }}
            >
              {wipe ? ts.confirmWipe : ts.confirm}
            </button>
          </>
        }
      >
        <div className="stack" style={{ gap: 10 }}>
          <p style={{ margin: 0 }}>{ts.text}</p>
          <label className="check-row wrap" htmlFor={`${id}-wipe`}>
            <input id={`${id}-wipe`} type="checkbox" checked={wipe} onChange={(e) => setWipe(e.target.checked)} data-testid="device-signout-wipe" />
            <span>{ts.wipe}</span>
          </label>
          <p className="small faint" style={{ margin: 0 }}>
            {ts.wipeHint}
          </p>
          {wipe && pending && (
            <p className="callout warning small" style={{ margin: 0 }} data-testid="device-signout-unsynced">
              {ts.unsynced}
            </p>
          )}
        </div>
      </Dialog>
    </>
  );
}
