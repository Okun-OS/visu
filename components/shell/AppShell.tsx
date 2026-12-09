'use client';
import { Globe, Lock } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { Toaster } from '@/components/ui/toast';
import { LOCALE_TAG } from '@/domain/i18n/locale';
import { setDefaultNumberLocale } from '@/domain/units';
import { useLocale, useT } from '@/i18n';
import { useSettings } from '@/state/settings';
import { useOnline } from '@/online/session';
import { AgeGate } from './AgeGate';
import { isActive, NAV } from './nav';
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

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '/';
  const hydrated = useHydrated();
  const ageConfirmed = useSettings((s) => s.ageConfirmedAt !== null);
  // Erst nach der Hydration (statischer Export ist ohne Online-Einstellung vorgerendert)
  const online = useOnline((s) => s.enabled) && hydrated;
  useThemeSync();
  useLanguageSync();
  useServiceWorker();
  const t = useT();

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
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} className="nav-link" aria-current={isActive(pathname, n.href) ? 'page' : undefined} title={t.nav[n.key].description}>
                <n.icon size={17} aria-hidden />
                {t.nav[n.key].label}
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
            {!hydrated ? <div className="page" aria-busy="true" /> : ageConfirmed ? children : <AgeGate />}
          </main>
        </div>
        <nav className="bottom-nav" aria-label={t.nav.mainMobile}>
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} aria-current={isActive(pathname, n.href) ? 'page' : undefined}>
              <n.icon size={19} aria-hidden />
              <span>{t.nav[n.key].label}</span>
            </Link>
          ))}
        </nav>
      </div>
      <Toaster />
    </>
  );
}
