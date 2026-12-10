'use client';
import { useVaultSync } from '@/components/sync/SyncStatus';
import { Globe, Lock } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { AccountDialogs } from '@/components/account/AccountDialogs';
import { AuthGate, GateLoading } from '@/components/account/AuthGate';
import { useAccess } from '@/components/account/useAccess';
import { Toaster } from '@/components/ui/toast';
import { LOCALE_TAG } from '@/domain/i18n/locale';
import { setDefaultNumberLocale } from '@/domain/units';
import { useLocale, useT } from '@/i18n';
import { useSettings } from '@/state/settings';
import { attachHosted } from '@/online/actions';
import { useApi, useSessionBootstrap } from '@/online/hooks';
import { HOSTED, loadServerInfo } from '@/online/serverInfo';
import { useOnline } from '@/online/session';
import { AgeGate } from './AgeGate';
import { gatedPageFor, isActive, navItems } from './nav';
import { useHydrated } from './useHydrated';

function useThemeSync() {
  const theme = useSettings((s) => s.theme);
  useEffect(() => {
    const apply = () => {
      const t = theme === 'system' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : theme;
      document.documentElement.dataset.theme = t;
    };
    apply();
    if (theme !== 'system') return;
    const mq = matchMedia('(prefers-color-scheme: light)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
}

/** Sprache: <html lang> und Zahlenformat (13,1 vs. 13.1) synchron halten. */
function useLanguageSync() {
  const language = useLocale();
  // Zahlenformat sofort setzen (vor dem Rendern der Kinder), damit keine gemischten Formate entstehen
  setDefaultNumberLocale(LOCALE_TAG[language]);
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
}

function useServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js').catch(() => {
      /* Offline-Modus nicht verfügbar – App funktioniert weiter. */
    });
  }, []);
}

/**
 * Verbindung zum Server: gehostet automatisch einschalten, Serverangaben (Kontomodus) laden und die Sitzung prüfen –
 * nur wenn die Online-Funktionen an sind (ein rein lokaler Build fragt nie einen Server).
 */
function useServerConnection() {
  const enabled = useOnline((s) => s.enabled);
  const serverUrl = useOnline((s) => s.serverUrl);
  // Auch nach „Alle lokalen Daten löschen“ (schaltet Online aus) wieder verbinden
  useEffect(() => {
    if (HOSTED) attachHosted(window.location.origin);
  }, [enabled, serverUrl]);
  const api = useApi();
  useEffect(() => {
    if (api) loadServerInfo(api).catch(() => {});
  }, [api]);
  useSessionBootstrap();
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '/';
  const hydrated = useHydrated();
  const ageConfirmed = useSettings((s) => s.ageConfirmedAt !== null);
  // Erst nach der Hydration (statischer Export ist ohne Online-Einstellung vorgerendert)
  const online = useOnline((s) => s.enabled) && hydrated;
  useThemeSync();
  useLanguageSync();
  useServiceWorker();
  useServerConnection();
  // Verschlüsselte Synchronisation (ADR-0020): einmal app-weit, startet nach Anmeldung bzw. Entsperren
  useVaultSync();
  const t = useT();
  // Kontomodus: ohne Anmeldung nur „Modell bauen“ (und Teile der Einstellungen); andere Seiten zeigen ihren Teaser
  const { access } = useAccess();
  const locked = access === 'locked';
  const nav = navItems(locked);
  const gated = gatedPageFor(pathname);
  const content =
    access === 'open' || gated === 'free' ? children : access === 'loading' ? <GateLoading /> : <AuthGate key={gated} page={gated} />;

  return (
    <>
      <a className="skip-link" href="#main">
        {t.shell.skip}
      </a>
      <div className="shell">
        <aside className="sidebar" aria-label={t.nav.main}>
          <Link href="/" className="brand">
            <span className="brand-mark" aria-hidden>
              V
            </span>
            <span>
              <span className="brand-name">Visu</span>
              <br />
              <span className="brand-sub">{t.shell.tagline}</span>
            </span>
          </Link>
          <nav className="nav">
            {nav.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                className={`nav-link${n.locked ? ' nav-locked' : ''}`}
                aria-current={isActive(pathname, n.href) ? 'page' : undefined}
                title={n.locked ? t.nav.locked(t.nav[n.key].label) : t.nav[n.key].description}
                data-testid={`nav-${n.key}`}
                data-locked={n.locked ? 'true' : undefined}
              >
                <n.icon size={17} aria-hidden />
                {t.nav[n.key].label}
                {n.locked && (
                  <>
                    <Lock size={13} aria-hidden className="nav-lock" />
                    <span className="sr-only"> – {t.account.gate.lockedBadge}</span>
                  </>
                )}
              </Link>
            ))}
          </nav>
          <div className="sidebar-foot">
            {online ? (
              <div className="privacy-pill" title={t.shell.onlineTitle} data-testid="online-pill">
                <Globe size={14} aria-hidden />
                <span>
                  <strong>{t.shell.onlineActive}</strong> · {t.shell.onlineText}
                </span>
              </div>
            ) : (
              <div className="privacy-pill" title={t.shell.privacyTitle}>
                <Lock size={14} aria-hidden />
                <span>
                  <strong>{t.shell.privacyLocal}</strong> · {t.shell.privacyText}
                </span>
              </div>
            )}
          </div>
        </aside>
        <div className="main">
          <main id="main" tabIndex={-1} className="main-content">
            {!hydrated ? <div className="page" aria-busy="true" /> : ageConfirmed ? content : <AgeGate />}
          </main>
        </div>
        <nav className="bottom-nav" aria-label={t.nav.mainMobile}>
          {nav.map((n) => (
            <Link key={n.href} href={n.href} aria-current={isActive(pathname, n.href) ? 'page' : undefined} className={n.locked ? 'nav-locked' : undefined} data-locked={n.locked ? 'true' : undefined}>
              <span className="bottom-nav-icon">
                <n.icon size={19} aria-hidden />
                {n.locked && <Lock size={10} aria-hidden className="nav-lock" />}
              </span>
              <span>
                {t.nav[n.key].label}
                {n.locked && <span className="sr-only"> – {t.account.gate.lockedBadge}</span>}
              </span>
            </Link>
          ))}
        </nav>
      </div>
      {hydrated && <AccountDialogs />}
      <Toaster />
    </>
  );
}
