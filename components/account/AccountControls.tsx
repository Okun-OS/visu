'use client';
/**
 * Konto in der Kopfzeile: „Anmelden“ / „Kostenloses Konto“ (abgemeldet) oder ein Kontomenü (Pseudonym, Konto verwalten,
 * Abmelden). Nur sichtbar, wenn die App mit einem Server verbunden ist (Online eingeschaltet bzw. gehostet).
 */
import { DeviceSignOut, SyncStatus } from '@/components/sync/SyncStatus';
import { ChevronDown, LogIn, LogOut, UserPlus, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { useHydrated } from '@/components/shell/useHydrated';
import { toast } from '@/components/ui/toast';
import { useT } from '@/i18n';
import { logout } from '@/online/actions';
import { HOSTED } from '@/online/serverInfo';
import { useOnline } from '@/online/session';
import { VerificationPromo } from '@/components/verification/VerificationPromo';
import { useAuthUi } from './authUi';

export function AccountControls() {
  const t = useT();
  const tb = t.account.topbar;
  const hydrated = useHydrated();
  const enabled = useOnline((s) => s.enabled);
  const status = useOnline((s) => s.status);
  const me = useOnline((s) => s.me);
  const openAuth = useAuthUi((s) => s.openAuth);
  if (!hydrated || !(enabled || HOSTED)) return null;
  if (me) return <AccountMenu pseudonym={me.user.pseudonym} />;
  if (status === 'idle' || status === 'checking') return null;
  return (
    <div className="account-controls" data-testid="topbar-auth">
      <button type="button" className="btn btn-ghost btn-sm" aria-label={tb.login} onClick={() => openAuth('login')} data-testid="topbar-login">
        <LogIn size={15} aria-hidden /> <span className="hide-mobile">{tb.login}</span>
      </button>
      <button type="button" className="btn btn-primary btn-sm" onClick={() => openAuth('register')} data-testid="topbar-register">
        <UserPlus size={15} aria-hidden /> {tb.register}
      </button>
    </div>
  );
}

function AccountMenu({ pseudonym }: { pseudonym: string }) {
  const tb = useT().account.topbar;
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <div className="account-menu" ref={ref}>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        aria-expanded={open}
        aria-controls={`${id}-menu`}
        aria-label={tb.menu(pseudonym)}
        onClick={() => setOpen((v) => !v)}
        data-testid="account-menu"
      >
        <UserRound size={16} aria-hidden />
        <span className="hide-mobile account-menu-name">{pseudonym}</span>
        <ChevronDown size={14} aria-hidden />
      </button>
      {open && (
        <div className="account-menu-panel card" id={`${id}-menu`} data-testid="account-menu-panel">
          <p className="small muted">
            {tb.signedInAs} <strong data-testid="account-menu-name">{pseudonym}</strong>
          </p>
          <Link href="/community/?view=account" className="btn btn-sm btn-ghost" onClick={() => setOpen(false)} data-testid="account-menu-account">
            <UserRound size={15} aria-hidden /> {tb.account}
          </Link>
          <AccountMenuExtras onNavigate={() => setOpen(false)} />
          {/* Abmelden mit Rückfrage: ausstehende Änderungen hochladen, lokale Daten optional löschen */}
          <DeviceSignOut onDone={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}

/**
 * Erweiterungspunkt des Kontomenüs (zwischen „Konto verwalten“ und „Abmelden“), z. B. für den Stand der Synchronisierung
 * oder „Auf diesem Gerät abmelden“. Bewusst eine eigene Komponente: Ergänzungen kommen nur hierher.
 * Dazu der Stand der Verifizierung je Art mit „Verifizieren“ (nur, wenn der Server sie anbietet).
 */
function AccountMenuExtras({ onNavigate }: { onNavigate: () => void }) {
  return (
    <>
      <div className="account-menu-sync" data-testid="account-menu-sync">
        <SyncStatus compact />
      </div>
      <VerificationPromo variant="chip" place="account" onNavigate={onNavigate} />
    </>
  );
}

/** „Abmelden“ im Kontomenü (eigene Komponente, damit sie sich austauschen lässt). */
export function LogoutButton({ onDone }: { onDone?: () => void }) {
  const tb = useT().account.topbar;
  return (
    <button
      type="button"
      className="btn btn-sm btn-ghost"
      data-testid="account-menu-logout"
      onClick={async () => {
        onDone?.();
        await logout();
        toast.info(tb.loggedOut);
      }}
    >
      <LogOut size={15} aria-hidden /> {tb.logout}
    </button>
  );
}
