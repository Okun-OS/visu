'use client';
/**
 * Sperre im Kontomodus (abgemeldet): statt der Seite eine neugierig machende Vorschau („Mit kostenlosem Konto
 * freischalten“), die Vorteile, direkt Anmelden/Registrieren und Kacheln mit dem, was sonst noch freigeschaltet wird.
 * „Modell bauen“ bleibt ohne Konto nutzbar.
 */
import { Hammer, Loader2, Lock, WifiOff } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { PageHeader } from '@/components/shell/PageHeader';
import { useT } from '@/i18n';
import { refreshSession } from '@/online/actions';
import { getApi, useOnline } from '@/online/session';
import { loadServerInfo, clearServerInfoCache } from '@/online/serverInfo';
import { AuthPanel } from './AuthPanel';
import type { AuthMode } from './authUi';
import type { ArtKind } from './TeaserArt';
import { Benefits, LockedPreview, TeaserGrid, type TeaserKey } from './Teasers';

export type GatedPage = 'studio' | 'compare' | 'statistics' | 'competitions' | 'library' | 'community' | 'settings';

const ART: Record<GatedPage, ArtKind> = {
  studio: 'studio',
  compare: 'lineup',
  statistics: 'statistics',
  competitions: 'competitions',
  library: 'library',
  community: 'community',
  settings: 'settings',
};
/** Kacheln, die die Vorschau der Seite schon zeigt, nicht wiederholen. */
const SAME: Partial<Record<GatedPage, TeaserKey[]>> = { compare: ['lineup'], statistics: ['statistics'], community: ['verified'] };

export function GateLoading() {
  const tg = useT().account.gate;
  return (
    <div className="page" aria-busy="true" data-testid="gate-loading">
      <p className="small muted row" style={{ gap: 6 }}>
        <Loader2 size={14} className="spin" aria-hidden /> {tg.loading}
      </p>
    </div>
  );
}

export function AuthGate({ page }: { page: GatedPage }) {
  const t = useT();
  const tg = t.account.gate;
  const status = useOnline((s) => s.status);
  const [mode, setMode] = useState<AuthMode>('register');
  const [jump, setJump] = useState(0);
  const formRef = useRef<HTMLElement>(null);
  const label = t.nav[page].label;
  const info = tg.pages[page];
  const toForm = (m: AuthMode) => {
    setMode(m);
    setJump((n) => n + 1);
  };
  // Nach dem Umschalten (gleicher Durchlauf wie der Klick): zum Formular und ins erste Feld
  useEffect(() => {
    const el = formRef.current;
    if (!jump || !el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (!el.contains(document.activeElement)) el.querySelector<HTMLInputElement>('input:not([hidden])')?.focus({ preventScroll: true });
  }, [jump]);
  return (
    <>
      <PageHeader
        title={label}
        subtitle={
          <span className="gate-subtitle">
            <Lock size={12} aria-hidden /> {tg.lockedBadge}
          </span>
        }
      />
      <div className="page gate" data-testid="auth-gate" data-page={page}>
        <LockedPreview art={ART[page]} title={info.title} text={`${tg.unlock(label)} – ${info.text}`} onRegister={() => toForm('register')} onLogin={() => toForm('login')} />
        {status === 'unreachable' && (
          <div className="callout danger" role="alert" data-testid="gate-unreachable">
            <WifiOff size={16} aria-hidden />
            <div className="row" style={{ gap: 8 }}>
              <span>{tg.unreachable}</span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  const api = getApi();
                  if (api) {
                    clearServerInfoCache();
                    loadServerInfo(api).catch(() => {});
                  }
                  void refreshSession();
                }}
              >
                {tg.retry}
              </button>
            </div>
          </div>
        )}
        <div className="gate-grid">
          <section className="card gate-form" aria-labelledby="gate-form-heading" ref={formRef} data-testid="gate-form">
            <div className="card-head">
              <h2 id="gate-form-heading">{tg.formHeading}</h2>
            </div>
            <div className="card-body">
              <AuthPanel mode={mode} onModeChange={setMode} />
            </div>
          </section>
          <div className="stack gate-aside">
            <Benefits />
            <section className="card try-builder" aria-labelledby="try-builder-heading">
              <div className="card-body stack" style={{ gap: 8 }}>
                <h2 id="try-builder-heading" className="small muted">
                  {tg.tryFirst}
                </h2>
                <Link href="/modell/" className="btn" data-testid="gate-try-builder">
                  <Hammer size={15} aria-hidden /> {tg.tryBuilder}
                </Link>
              </div>
            </section>
          </div>
        </div>
        <TeaserGrid heading={tg.moreHeading} exclude={SAME[page] ?? []} />
      </div>
    </>
  );
}
