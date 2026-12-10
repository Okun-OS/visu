'use client';
/**
 * Hinweise „Werte verifizieren lassen“ (ADR-0019) an mehreren Stellen der App – einladend, nie drängend und ohne
 * Bewertung: Verifizierte Werte sind glaubwürdig, tragen das Abzeichen „verifiziert“ auf Modellkarten, erscheinen in
 * Ranglisten mit „nur verifizierte“ und in Vergleichen mit geprüften Werten.
 *
 * Varianten:
 * - `banner`: Karte mit Titel, drei Schritten („1 Mit Foto und Zollstock messen · 2 Einreichen · 3 Abzeichen“) und
 *   Handlungsknopf (Community-Übersicht, „Meine Modellkarten“)
 * - `inline`: eine Hinweiszeile mit Handlungsknopf (Studio, Vergleich, Statistik, Ranglisten, Bibliothek)
 * - `chip`: kompakter Stand je Art im Kontomenü („Körpergröße ✓ · Penis –“) mit „Verifizieren“
 *
 * Sichtbar nur online, angemeldet und wenn der Server die Verifizierung anbietet (`useVerificationStatus`). „Später“
 * blendet einen Hinweis 14 Tage lang aus (je Ort, localStorage `visu-promo-verify-<ort>`); Kontomenü und „Meine
 * Modellkarten“ zeigen immer den Stand. Welche Werte für das eigene Konto einreichbar sind, zeigt der Bereich
 * „Verifizierung“ unter „Meine Modellkarten“ je Eintrag – die Hinweise bleiben deshalb allgemein.
 */
import { BadgeCheck, Camera, Check, Clock3, Minus, Send, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { MeasurementKind } from '@/domain/verification/types';
import { go } from '@/components/community/route';
import { useT } from '@/i18n';
import { useSettings } from '@/state/settings';
import { snoozePromo, usePromoSnoozed, useVerificationStatus, type KindState, type PromoPlace, type VerificationStatus, type VerifyStage } from './useVerificationStatus';

export type PromoVariant = 'banner' | 'inline' | 'chip';

/** Studio-Adresse, die den Hinweis dort anspringt (auch wenn er „später“ ausgeblendet wurde). */
export const STUDIO_VERIFY_HREF = '/#verify';
const STUDIO_HASH = '#verify';
/**
 * Klick auf einen Link ins Studio („Im Studio mit Foto messen“): Beim Wechsel innerhalb der App setzt der Router die
 * Adresse (mit `#verify`) erst nach dem ersten Rendern der neuen Seite – deshalb merkt sich der Klick den Sprung.
 */
let studioJumpRequested = false;
const requestStudioJump = () => {
  studioJumpRequested = true;
};
const MYCARDS_HREF = '/community/?view=mycards';
/** Orte innerhalb der Community-Seite: dort ohne Neuladen über `go()` navigieren. */
const IN_COMMUNITY: ReadonlySet<PromoPlace> = new Set<PromoPlace>(['overview', 'rankings', 'mycards']);

/** Welche Stände ein Ort zeigt und ob man ihn ausblenden kann. */
const PLACES: Record<PromoPlace, { show: readonly VerifyStage[]; dismissible: boolean }> = {
  studio: { show: ['none', 'measured'], dismissible: true },
  compare: { show: ['none', 'measured'], dismissible: true },
  statistics: { show: ['none', 'measured'], dismissible: true },
  rankings: { show: ['none', 'measured'], dismissible: true },
  library: { show: ['none', 'measured'], dismissible: true },
  // „für Angemeldete ohne bestätigte Werte“
  overview: { show: ['none', 'measured', 'pending'], dismissible: true },
  // Stand immer sichtbar
  mycards: { show: ['none', 'measured', 'pending', 'verified'], dismissible: false },
  account: { show: ['none', 'measured', 'pending', 'verified'], dismissible: false },
};

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

/**
 * Studio: vorhandenen Knopf „Mit Foto messen“ der Art suchen, sichtbar machen (Filter, aufgeklappter Abschnitt),
 * hinscrollen, fokussieren und auslösen – die Foto-Messung selbst bleibt unverändert (`PhotoMeasureDialog`).
 */
export function startPhotoMeasure(kind: 'bodyHeight' | 'penisLength'): void {
  const settings = useSettings.getState();
  if ((kind === 'bodyHeight' && settings.studioFilter === 'penis') || (kind === 'penisLength' && settings.studioFilter === 'body')) settings.setStudioFilter('all');
  let tries = 0;
  const attempt = () => {
    const btn = document.querySelector<HTMLButtonElement>(`[data-testid="photo-measure-${kind}"]`);
    if (!btn) {
      if (tries++ < 30) requestAnimationFrame(attempt);
      return;
    }
    const details = btn.closest('details');
    if (details && !details.open) details.open = true;
    btn.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
    btn.focus({ preventScroll: true });
    btn.click();
  };
  attempt();
}

/** „Meine Modellkarten“: zum Bereich „Verifizierung“ und – falls möglich – auf den ersten Knopf „Einreichen“. */
function toVerificationSection(): void {
  const section = document.querySelector<HTMLElement>('[data-testid="verification-section"]');
  if (!section) return;
  section.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
  section.querySelector<HTMLButtonElement>('[data-testid^="verification-submit-"]:not(:disabled)')?.focus({ preventScroll: true });
}

function kindList(t: ReturnType<typeof useT>, kinds: readonly MeasurementKind[]): string {
  return kinds.map((k) => t.community.verification.kinds[k]).join(', ');
}

/** Abzeichen „verifiziert“ als Blickfang (dezenter Glanz, bei „Bewegung reduzieren“ ohne). */
function Seal({ small = false }: { small?: boolean }) {
  const tp = useT().verificationPromo;
  return (
    <span className={`badge success vpromo-badge${small ? ' vpromo-badge-sm' : ''}`} aria-hidden>
      <BadgeCheck size={small ? 12 : 14} /> {tp.badge}
    </span>
  );
}

type StepState = 'done' | 'current' | 'waiting' | 'todo';
const STEP_STATES: Record<'none' | 'measured' | 'pending' | 'verified', readonly [StepState, StepState, StepState]> = {
  none: ['current', 'todo', 'todo'],
  measured: ['done', 'current', 'todo'],
  pending: ['done', 'done', 'waiting'],
  verified: ['done', 'done', 'done'],
};

function Steps({ stage }: { stage: keyof typeof STEP_STATES }) {
  const tp = useT().verificationPromo;
  const labels = [tp.steps.measure, tp.steps.submit, tp.steps.badge];
  return (
    <ol className="vpromo-steps" aria-label={tp.stepsLabel}>
      {labels.map((label, i) => {
        const state = STEP_STATES[stage][i]!;
        return (
          <li key={label} data-state={state}>
            <span className="vpromo-step-num" aria-hidden>
              {state === 'done' ? <Check size={13} /> : state === 'waiting' ? <Clock3 size={13} /> : i + 1}
            </span>
            <span>{label}</span>
            <span className="sr-only"> – {tp.stepState[state]}</span>
          </li>
        );
      })}
    </ol>
  );
}

interface CtaProps {
  place: PromoPlace;
  stage: VerifyStage;
  status: VerificationStatus;
  /** Studio: Art, deren Foto-Messung der Knopf startet. */
  startKind: 'bodyHeight' | 'penisLength' | undefined;
  primary?: boolean;
}

/** Nächster Schritt je Stand und Ort (Link bzw. Knopf). */
function Cta({ place, stage, status, startKind, primary = true }: CtaProps) {
  const tp = useT().verificationPromo;
  const cls = `btn btn-sm ${primary ? 'btn-primary' : ''}`;
  const tid = `verify-promo-${place}-cta`;
  if (stage === 'measured') {
    if (place === 'mycards')
      return (
        <button type="button" className={cls} onClick={toVerificationSection} data-testid={tid}>
          <Send size={14} aria-hidden /> {tp.cta.submit}
        </button>
      );
    if (IN_COMMUNITY.has(place))
      return (
        <button type="button" className={cls} onClick={() => go('mycards')} data-testid={tid}>
          <Send size={14} aria-hidden /> {tp.cta.submit}
        </button>
      );
    return (
      <Link href={MYCARDS_HREF} className={cls} data-testid={tid}>
        <Send size={14} aria-hidden /> {tp.cta.submit}
      </Link>
    );
  }
  if (stage === 'pending') {
    if (place === 'mycards') return null;
    return IN_COMMUNITY.has(place) ? (
      <button type="button" className="btn btn-sm" onClick={() => go('mycards')} data-testid={tid}>
        {tp.cta.toMyCards}
      </button>
    ) : (
      <Link href={MYCARDS_HREF} className="btn btn-sm" data-testid={tid}>
        {tp.cta.toMyCards}
      </Link>
    );
  }
  if (stage === 'verified' && status.allVerified) return null;
  if (startKind)
    return (
      <button type="button" className={cls} onClick={() => startPhotoMeasure(startKind)} data-testid={tid}>
        <Camera size={14} aria-hidden /> {startKind === 'bodyHeight' ? tp.cta.measureHeight : tp.cta.measureLength}
      </button>
    );
  return (
    <Link href={STUDIO_VERIFY_HREF} className={stage === 'verified' ? 'btn btn-sm' : cls} onClick={requestStudioJump} data-testid={tid}>
      <Camera size={14} aria-hidden /> {stage === 'verified' ? tp.cta.more : tp.cta.toStudio}
    </Link>
  );
}

export interface VerificationPromoProps {
  variant: PromoVariant;
  place: PromoPlace;
  /** Banner: Ebene der Überschrift (passend zur Seite). */
  level?: 2 | 3;
  /** Studio: Foto-Messung dieser Art direkt starten (statt Link ins Studio). */
  startKind?: 'bodyHeight' | 'penisLength';
  /** Kontomenü: nach dem Klick auf „Verifizieren“ (Menü schließen). */
  onNavigate?: () => void;
  className?: string;
}

export function VerificationPromo({ variant, place, level = 2, startKind, onNavigate, className }: VerificationPromoProps) {
  const status = useVerificationStatus();
  const snoozed = usePromoSnoozed(place);
  const conf = PLACES[place];
  // Studio über „/#verify“ angesprungen: Hinweis zeigen (auch ausgeblendet bzw. mit weiteren Werten) und anspringen
  const [jumped] = useState(() => place === 'studio' && typeof window !== 'undefined' && (studioJumpRequested || window.location.hash === STUDIO_HASH));
  useEffect(() => {
    if (jumped) studioJumpRequested = false;
  }, [jumped]);
  const active = status.stage === 'none' || status.stage === 'measured' || status.stage === 'pending' || status.stage === 'verified';
  const forced = jumped && active;
  const visible = forced || (active && conf.show.includes(status.stage) && !(conf.dismissible && snoozed));
  // Angesprungen: Studio-Hinweis immer mit „Mit Foto messen“, außer es wartet eine Messung aufs Einreichen
  const stage: VerifyStage = forced && status.stage !== 'measured' ? 'none' : status.stage;
  if (!visible) return null;
  const common = { place, stage, status, startKind, dismissible: conf.dismissible && !forced, jumped: forced, className };
  if (variant === 'chip') return <PromoChip status={status} onNavigate={onNavigate} />;
  if (variant === 'banner') return <PromoBanner {...common} level={level} />;
  return <PromoInline {...common} />;
}

interface VariantProps {
  place: PromoPlace;
  stage: VerifyStage;
  status: VerificationStatus;
  startKind: 'bodyHeight' | 'penisLength' | undefined;
  dismissible: boolean;
  jumped: boolean;
  className: string | undefined;
}

function DismissButton({ place, icon = false }: { place: PromoPlace; icon?: boolean }) {
  const tp = useT().verificationPromo;
  if (icon)
    return (
      <button type="button" className="btn btn-ghost btn-icon btn-sm vpromo-dismiss" aria-label={tp.dismissLabel} title={tp.dismissLabel} onClick={() => snoozePromo(place)} data-testid={`verify-promo-${place}-dismiss`}>
        <X size={14} aria-hidden />
      </button>
    );
  return (
    <button type="button" className="btn btn-ghost btn-sm vpromo-dismiss" title={tp.dismissLabel} onClick={() => snoozePromo(place)} data-testid={`verify-promo-${place}-dismiss`}>
      {tp.dismiss}
      <span className="sr-only"> – {tp.dismissLabel}</span>
    </button>
  );
}

/** Angesprungen (Studio „/#verify“): Hinweis in den Blick holen, Knopf fokussieren, Adresse bereinigen. */
function useJumpTarget(jumped: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!jumped || !el) return;
    el.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
    el.querySelector<HTMLElement>('[data-testid$="-cta"]')?.focus({ preventScroll: true });
    if (window.location.hash === STUDIO_HASH) window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  }, [jumped]);
  return ref;
}

function PromoInline({ place, stage, status, startKind, dismissible, jumped, className }: VariantProps) {
  const t = useT();
  const tp = t.verificationPromo;
  const ref = useJumpTarget(jumped);
  const text: ReactNode =
    stage === 'measured' ? (
      <strong>{tp.measured.title}</strong>
    ) : (
      <>
        <strong>{tp.inlineTitle}</strong> {place in tp.places ? tp.places[place as keyof typeof tp.places] : tp.lead}
      </>
    );
  return (
    <div ref={ref} className={`callout vpromo vpromo-inline ${className ?? ''}`} data-testid={`verify-promo-${place}`} data-stage={stage}>
      <Seal small />
      <p className="vpromo-inline-text">{text}</p>
      <div className="row vpromo-inline-actions">
        <Cta place={place} stage={stage} status={status} startKind={startKind} />
        {dismissible && <DismissButton place={place} icon />}
      </div>
    </div>
  );
}

function PromoBanner({ place, stage, status, startKind, dismissible, jumped, className, level }: VariantProps & { level: 2 | 3 }) {
  const t = useT();
  const tp = t.verificationPromo;
  const id = useId();
  const ref = useJumpTarget(jumped);
  const H = level === 2 ? 'h2' : 'h3';
  const s = stage === 'measured' || stage === 'pending' || stage === 'verified' ? stage : 'none';
  const title = s === 'measured' ? tp.measured.title : s === 'pending' ? tp.pending.title : s === 'verified' ? tp.verified.title(kindList(t, status.verified)) : tp.title;
  const lead =
    s === 'measured'
      ? tp.measured.text(status.unsubmitted)
      : s === 'pending'
        ? tp.pending.text(kindList(t, status.pending))
        : s === 'verified'
          ? `${tp.verified.text}${status.allVerified ? '' : ` ${tp.verified.more}`}`
          : tp.lead;
  const benefits = [tp.benefits.credible, tp.benefits.cards, tp.benefits.rankings, tp.benefits.compare];
  return (
    <section ref={ref} className={`card vpromo vpromo-banner ${className ?? ''}`} aria-labelledby={`${id}-h`} data-testid={`verify-promo-${place}`} data-stage={s}>
      <div className="vpromo-banner-inner">
        <div className="vpromo-seal" aria-hidden>
          <BadgeCheck size={28} />
        </div>
        <div className="vpromo-main">
          <div className="vpromo-head">
            <H id={`${id}-h`} className="vpromo-title">
              {title}
            </H>
            <Seal />
          </div>
          <p className="vpromo-lead">{lead}</p>
          {s === 'none' && (
            <ul className="vpromo-benefits" aria-label={tp.benefitsLabel}>
              {benefits.map((b) => (
                <li key={b}>
                  <Check size={14} aria-hidden /> {b}
                </li>
              ))}
            </ul>
          )}
          <Steps stage={s} />
          <div className="row vpromo-actions">
            <Cta place={place} stage={s} status={status} startKind={startKind} />
            {dismissible && <DismissButton place={place} />}
          </div>
          {s === 'none' && <p className="small muted">{tp.kindsHint}</p>}
          {(s === 'none' || s === 'measured') && <p className="small faint">{tp.privacy}</p>}
        </div>
      </div>
    </section>
  );
}

const MARK: Record<KindState, typeof Check> = { verified: Check, pending: Clock3, measured: Camera, none: Minus };

/** Stand einer Gruppe: der beste Stand ihrer Arten (Penis = Länge oder Umfang). */
function groupState(states: readonly KindState[]): KindState {
  for (const s of ['verified', 'pending', 'measured'] as const) if (states.includes(s)) return s;
  return 'none';
}

function PromoChip({ status, onNavigate }: { status: VerificationStatus; onNavigate?: () => void }) {
  const t = useT();
  const tp = t.verificationPromo;
  const kinds = t.community.verification.kinds;
  const groups: { key: string; label: string; state: KindState }[] = [
    { key: 'body', label: tp.chip.body, state: status.kinds.bodyHeight },
    { key: 'penis', label: tp.chip.penis, state: groupState([status.kinds.penisLength, status.kinds.penisGirth]) },
  ];
  const detail = (Object.keys(status.kinds) as MeasurementKind[]).map((k) => `${kinds[k]}: ${tp.chip.state[status.kinds[k]]}`).join(' · ');
  return (
    <div className="vpromo-chip" data-testid="verify-promo-account" data-stage={status.stage}>
      <span className="vpromo-chip-head">
        <BadgeCheck size={14} aria-hidden /> {tp.label}
      </span>
      <span className="vpromo-chip-kinds" title={detail}>
        {groups.map((g, i) => {
          const Icon = MARK[g.state];
          return (
            <span key={g.key} className="vpromo-kind" data-kind={g.key} data-state={g.state} data-testid={`verify-promo-account-${g.key}`}>
              {i > 0 && (
                <span className="vpromo-sep" aria-hidden>
                  ·
                </span>
              )}
              {g.label}
              <Icon size={12} aria-hidden className="vpromo-mark" />
              <span className="sr-only">: {tp.chip.state[g.state]}</span>
            </span>
          );
        })}
      </span>
      <Link href={MYCARDS_HREF} className="btn btn-sm btn-ghost vpromo-chip-link" onClick={onNavigate} data-testid="verify-promo-account-link">
        {status.allVerified ? tp.chip.view : tp.chip.action}
      </Link>
    </div>
  );
}
