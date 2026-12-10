'use client';
/**
 * Teaser des Kontomodus: Vorteile eines kostenlosen Kontos, Kacheln mit animierten Vorschauen und eine unscharfe,
 * gesperrte Vorschau der eigentlichen Seite mit „Mit kostenlosem Konto freischalten“.
 */
import { BadgeCheck, Check, Lock, LogIn, UserPlus } from 'lucide-react';
import type { ReactNode } from 'react';
import { useT } from '@/i18n';
import { useAuthUi } from './authUi';
import { TeaserArt, type ArtKind } from './TeaserArt';

export type TeaserKey = 'lineup' | 'backToBack' | 'feet' | 'statistics' | 'words' | 'verified' | 'show';
export const TEASERS: readonly TeaserKey[] = ['lineup', 'backToBack', 'feet', 'statistics', 'words', 'verified', 'show'];

/** Abwechselnde Beispielsätze („Vergleich in Worten“); ohne Animation untereinander. */
function WordsArt() {
  const tw = useT().account.teasers.words;
  return (
    <div className="teaser-words" aria-hidden>
      {[tw.a, tw.b, tw.c].map((line, i) => (
        <p key={i} className="teaser-word" style={{ animationDelay: `${i * 3}s` }}>
          <span className="teaser-quote">“</span>
          {line}
        </p>
      ))}
    </div>
  );
}

export function Art({ kind }: { kind: ArtKind | 'words' }) {
  const tt = useT().account.teasers;
  if (kind === 'words') return <WordsArt />;
  return <TeaserArt kind={kind} you={tt.you} badge={tt.verified.badge} />;
}

export function TeaserTile({ k }: { k: TeaserKey }) {
  const tt = useT().account.teasers;
  const text = tt[k];
  return (
    <li className="teaser-tile card" data-testid={`teaser-${k}`}>
      <div className="teaser-art">
        <Art kind={k} />
        <span className="teaser-lock" aria-hidden>
          <Lock size={12} />
        </span>
      </div>
      <div className="teaser-body">
        <h3>{text.title}</h3>
        <p className="small muted">{text.text}</p>
      </div>
    </li>
  );
}

export function TeaserGrid({ heading, exclude = [] }: { heading?: string; exclude?: readonly TeaserKey[] }) {
  const t = useT();
  const openAuth = useAuthUi((s) => s.openAuth);
  return (
    <section className="teasers stack" aria-labelledby="teasers-heading" data-testid="teaser-grid">
      <div className="row teasers-head">
        <h2 id="teasers-heading">{heading ?? t.account.teasers.heading}</h2>
        <span className="spacer" />
        <button type="button" className="btn btn-primary btn-sm" onClick={() => openAuth('register')} data-testid="teasers-cta">
          <UserPlus size={15} aria-hidden /> {t.account.gate.ctaRegister}
        </button>
      </div>
      <ul className="teaser-grid">
        {TEASERS.filter((k) => !exclude.includes(k)).map((k) => (
          <TeaserTile key={k} k={k} />
        ))}
      </ul>
    </section>
  );
}

export function Benefits({ children }: { children?: ReactNode }) {
  const tb = useT().account.benefits;
  const items = [tb.people, tb.compare, tb.stats, tb.words, tb.verified, tb.community];
  return (
    <section className="card benefits" aria-labelledby="benefits-heading" data-testid="benefits">
      <div className="card-body stack">
        <h2 id="benefits-heading" className="benefits-heading">
          <BadgeCheck size={18} aria-hidden /> {tb.heading}
        </h2>
        <ul className="benefit-list">
          {items.map((item) => (
            <li key={item}>
              <Check size={15} aria-hidden /> {item}
            </li>
          ))}
        </ul>
        <p className="small muted">{tb.privacy}</p>
        {children}
      </div>
    </section>
  );
}

/** Unscharfe Vorschau einer gesperrten Seite mit Freischalt-Hinweis darüber. */
export function LockedPreview({ art, title, text, onRegister, onLogin }: { art: ArtKind; title: string; text: string; onRegister: () => void; onLogin: () => void }) {
  const tg = useT().account.gate;
  return (
    <div className="locked-preview" data-testid="locked-preview">
      <div className="locked-frame" aria-hidden>
        <div className="locked-chrome">
          <span />
          <span />
          <span />
        </div>
        <div className="locked-content">
          <div className="locked-side">
            {[0, 1, 2, 3, 4].map((i) => (
              <span key={i} />
            ))}
          </div>
          <div className="locked-art">
            <Art kind={art} />
          </div>
        </div>
      </div>
      <div className="locked-overlay">
        <div className="locked-card">
          <span className="locked-badge">
            <Lock size={14} aria-hidden /> {tg.lockedBadge}
          </span>
          <h2 className="locked-title">{title}</h2>
          <p className="locked-text">{text}</p>
          <div className="row locked-actions">
            <button type="button" className="btn btn-primary" onClick={onRegister} data-testid="gate-cta-register">
              <UserPlus size={15} aria-hidden /> {tg.ctaRegister}
            </button>
            <button type="button" className="btn" onClick={onLogin} data-testid="gate-cta-login">
              <LogIn size={15} aria-hidden /> {tg.ctaLogin}
            </button>
          </div>
          <p className="small locked-note">{tg.noEmail}</p>
        </div>
      </div>
    </div>
  );
}
