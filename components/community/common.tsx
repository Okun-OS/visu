'use client';
/**
 * Gemeinsame Bausteine der Community-Ansichten: Fehlertexte, reiner Text, Nutzernamen, Abzeichen,
 * Seitenumschaltung, Bestätigungsdialog, Kartenkachel.
 */
import { AlertTriangle, BadgeCheck, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { useCallback, useState, type ReactNode } from 'react';
import { LOCALE_TAG } from '@/domain/i18n/locale';
import type { Card, Role, UserSummary, ValueVerificationDto } from '@/domain/online/contract';
import { formatLength, lengthUnitFor } from '@/domain/units';
import { Dialog } from '@/components/ui/Dialog';
import { toast } from '@/components/ui/toast';
import { useLocale, useT, type Messages } from '@/i18n';
import { formatDate } from '@/i18n/format';
import { ApiError } from '@/online/api';
import { CryptoFailure } from '@/online/crypto';
import { useOnline } from '@/online/session';
import { useSettings } from '@/state/settings';
import { go } from './route';

export type CommunityText = Messages['community'];

export function useTC(): CommunityText {
  return useT().community;
}

/** Verständliche Fehlermeldung (ohne Inhalte oder Messwerte). */
export function errorText(tc: CommunityText, e: unknown): string {
  if (e instanceof ApiError) return tc.errors[e.code] ?? tc.errors.unknown;
  if (e instanceof CryptoFailure) return e.code === 'wrong_password' ? tc.errors.wrongPassword : tc.errors.crypto;
  return tc.errors.unknown;
}

export type ActionResult<T> = { ok: true; value: T } | { ok: false; error: unknown };
export type RunAction = <T>(fn: () => Promise<T>, success?: string) => Promise<ActionResult<T>>;

/** Führt eine asynchrone Aktion aus; Fehler erscheinen als Meldung. Liefert `busy` und das Ergebnis. */
export function useAction(): [boolean, RunAction] {
  const tc = useTC();
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    async <T,>(fn: () => Promise<T>, success?: string): Promise<ActionResult<T>> => {
      setBusy(true);
      try {
        const value = await fn();
        if (success) toast.success(success);
        return { ok: true, value };
      } catch (error) {
        toast.error(errorText(tc, error));
        return { ok: false, error };
      } finally {
        setBusy(false);
      }
    },
    [tc],
  );
  return [busy, run];
}

export function useDateFormat(): (iso: string, withTime?: boolean) => string {
  const tag = LOCALE_TAG[useLocale()];
  return useCallback((iso: string, withTime = true) => (iso ? formatDate(iso, tag, withTime) : '–'), [tag]);
}

/** Reiner Text: React maskiert alles, Zeilenumbrüche bleiben erhalten. Keine Links, kein HTML, kein Markdown. */
export function PlainText({ text, className, testId }: { text: string; className?: string; testId?: string }) {
  return (
    <div className={`plain-text${className ? ` ${className}` : ''}`} data-testid={testId}>
      {text}
    </div>
  );
}

export function RoleBadge({ role }: { role: Role }) {
  const tc = useTC();
  if (role === 'user') return null;
  return <span className={`badge ${role === 'admin' ? 'danger' : 'info'}`}>{tc.common.role[role]}</span>;
}

/** Name mit Link zum Profil (gelöschte Konten ohne Link). */
export function UserName({ user, testId }: { user: UserSummary; testId?: string }) {
  const tc = useTC();
  const myId = useOnline((s) => s.me?.user.id);
  if (user.deleted) return <span className="muted">{tc.common.deletedUser}</span>;
  return (
    <span className="user-name">
      <button type="button" className="link-btn" onClick={() => go('user', user.pseudonym)} aria-label={tc.common.userAria(user.pseudonym)} data-testid={testId}>
        {user.pseudonym}
      </button>
      {user.id === myId && <span className="faint small"> ({tc.common.you})</span>}
      <RoleBadge role={user.role} />
      {user.premium && <span className="badge accent">{tc.common.premium}</span>}
    </span>
  );
}

/**
 * Kennzeichnung der Werte: „verifiziert“, wenn bestätigte Werte übergeben werden (ADR-0019), sonst „synthetisch“ bzw.
 * „unverifiziert“ (Selbstauskunft).
 */
export function VerificationBadge({ verification, verifiedValues }: { verification: 'unverified' | 'synthetic'; verifiedValues?: readonly ValueVerificationDto[] }) {
  const tc = useTC();
  if (verifiedValues && verifiedValues.length > 0) {
    // Grundlage „Umriss“ steht in den Details (Kennzeichen bleibt „verifiziert“)
    const list = verifiedValues.map((v) => (v.basis === 'silhouette' ? `${tc.verification.kinds[v.kind]} (${tc.verification.basisSilhouette})` : tc.verification.kinds[v.kind])).join(', ');
    return (
      <span className="badge success badge-verified" title={tc.verification.badgeTitle(list)} data-testid="badge-verified">
        <BadgeCheck size={12} aria-hidden /> {tc.verification.badge}
        <span className="sr-only"> – {list}</span>
      </span>
    );
  }
  return verification === 'synthetic' ? (
    <span className="badge info" title={tc.common.syntheticTitle}>
      {tc.common.synthetic}
    </span>
  ) : (
    <span className="badge warning" title={tc.common.unverifiedTitle} data-testid="badge-unverified">
      {tc.common.unverified}
    </span>
  );
}

export function VisibilityBadge({ visibility }: { visibility: 'public' | 'members' | 'private' }) {
  const tc = useTC();
  return <span className={`badge ${visibility === 'private' ? '' : visibility === 'members' ? 'info' : 'accent'}`}>{tc.common.visibility[visibility]}</span>;
}

export function Pager({ page, hasMore, onChange, testId }: { page: number; hasMore: boolean; onChange: (p: number) => void; testId?: string }) {
  const tc = useTC();
  if (page <= 1 && !hasMore) return null;
  return (
    <nav className="row pager" aria-label={tc.common.pager} data-testid={testId}>
      <button type="button" className="btn btn-sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        <ChevronLeft size={14} /> {tc.common.prev}
      </button>
      <span className="small muted" aria-live="polite">
        {tc.common.page(page)}
      </span>
      <button type="button" className="btn btn-sm" disabled={!hasMore} onClick={() => onChange(page + 1)}>
        {tc.common.next} <ChevronRight size={14} />
      </button>
    </nav>
  );
}

/** Lade-/Fehlerzustand mit „Erneut versuchen“. */
export function LoadState({ loading, error, onRetry, notFound }: { loading: boolean; error: unknown; onRetry?: () => void; notFound?: string }) {
  const tc = useTC();
  const t = useT();
  if (loading) return <p className="small muted" aria-busy="true">{t.common.loading}</p>;
  if (!error) return null;
  const text = notFound && error instanceof ApiError && (error.code === 'not_found' || error.code === 'forbidden') ? notFound : errorText(tc, error);
  return (
    <div className="callout danger" role="alert">
      <AlertTriangle size={16} />
      <div className="row" style={{ gap: 8 }}>
        <span>{text}</span>
        {onRetry && (
          <button type="button" className="btn btn-sm" onClick={onRetry}>
            <RefreshCw size={13} /> {tc.status.retry}
          </button>
        )}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  danger,
  busy,
  onConfirm,
  onClose,
  testId,
}: {
  open: boolean;
  title: string;
  children?: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  testId?: string;
}) {
  const t = useT();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t.common.cancel}
          </button>
          <button type="button" className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} disabled={busy} onClick={onConfirm} data-testid={testId}>
            {confirmLabel}
          </button>
        </>
      }
    >
      {children}
    </Dialog>
  );
}

/** Schlüsselwerte einer Karte in der gewählten Einheit. */
export function CardValues({ card }: { card: Card }) {
  const t = useT();
  const unit = lengthUnitFor(useSettings((s) => s.unitSystem));
  const m = card.content.measurements;
  return (
    <dl className="kv card-values">
      <dt>{t.fields.length}</dt>
      <dd>{formatLength(m.lengthMm, unit)}</dd>
      <dt>{t.fields.circMid}</dt>
      <dd>{m.circumferenceMidMm !== undefined ? formatLength(m.circumferenceMidMm, unit) : '–'}</dd>
    </dl>
  );
}

export function ProtocolChip({ card }: { card: Card }) {
  const t = useT();
  const p = card.content.measurementProtocol;
  return (
    <span className="protocol-chip small" title={t.enums.lengthRef[p.lengthReference]}>
      {t.enums.stateShort[p.state]} · {t.enums.lengthRef[p.lengthReference]}
    </span>
  );
}

/** Kachel einer Modellkarte (Galerie, Profile, Forum). */
export function CardTile({ card, extra }: { card: Card; extra?: ReactNode }) {
  const tc = useTC();
  return (
    <article className="community-card" data-testid={`gallery-card-${card.id}`} aria-labelledby={`card-title-${card.id}`}>
      <h3 id={`card-title-${card.id}`}>
        <button type="button" className="link-btn" onClick={() => go('card', card.id)}>
          {card.title}
        </button>
      </h3>
      <div className="small muted">
        {tc.gallery.owner} <UserName user={card.owner} />
      </div>
      <CardValues card={card} />
      <div className="row" style={{ gap: 6 }}>
        <ProtocolChip card={card} />
        <VerificationBadge verification={card.verification} verifiedValues={card.verifiedValues} />
        {card.visibility !== 'public' && <VisibilityBadge visibility={card.visibility} />}
      </div>
      {extra}
    </article>
  );
}

/** Platzhalter für Inhalte blockierter Personen (auf Wunsch einblendbar). */
export function BlockedGuard({ authorId, children }: { authorId: string; children: ReactNode }) {
  const tc = useTC();
  const blocked = useOnline((s) => s.blocked.some((b) => b.id === authorId));
  const [show, setShow] = useState(false);
  if (!blocked || show) return <>{children}</>;
  return (
    <div className="small muted row" style={{ gap: 8 }}>
      <span>{tc.common.blockedContent}</span>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShow(true)}>
        {tc.common.showAnyway}
      </button>
    </div>
  );
}

/** Zeichenzähler für Textfelder. */
export function CharCount({ value, max }: { value: string; max: number }) {
  const tc = useTC();
  const left = max - value.length;
  return <span className={`small ${left < 0 ? 'text-danger' : 'faint'}`}>{tc.common.charsLeft(left)}</span>;
}
