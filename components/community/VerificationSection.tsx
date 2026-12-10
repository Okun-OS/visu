'use client';
/**
 * Verifizierung von Messwerten (ADR-0019) unter „Meine Modellkarten“: Foto-Messungen dieser Sitzung (nur im
 * Arbeitsspeicher) zur Prüfung durch die Moderation einreichen, eigene Einreichungen und bestätigte Werte.
 *
 * Das Foto wird im Browser Ende-zu-Ende für die Moderation verschlüsselt (online/verification.ts). Hier wird es
 * nicht angezeigt (Blickschutz) – nur Art, Wert und Hinweise der Messung.
 *
 * Umriss-Prüfung (Ergänzung 0.17.0, nur Penislänge): „Als Umriss einreichen“ erzeugt auf dem Gerät aus Foto und
 * Messung ein Umrissbild, zeigt **genau das, was gesendet wird** (aus den PNG-Bytes zurückgelesen) und reicht nur dieses
 * ein. Ohne echte Altersbestätigung ist das der Weg für die Penislänge; das Foto verlässt das Gerät dabei nie.
 */
import { AlertTriangle, BadgeCheck, Camera, Send, Shapes, Undo2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { LengthReference, PenileState } from '@/domain/measurement/schema';
import type { VerificationProtocol, VerificationSubmission } from '@/domain/online/contract';
import { formatLength, lengthUnitFor } from '@/domain/units';
import type { DecodedIndexedPng } from '@/domain/verification/png';
import { SILHOUETTE_COLORS } from '@/domain/verification/silhouette';
import { supportsSilhouette, type MeasurementKind } from '@/domain/verification/types';
import { decodeToImageData } from '@/components/verification/image';
import { Dialog } from '@/components/ui/Dialog';
import { toast } from '@/components/ui/toast';
import { useT } from '@/i18n';
import { ApiError } from '@/online/api';
import { useApi, useAsync } from '@/online/hooks';
import { useOnline } from '@/online/session';
import {
  kindBlocked,
  needsProtocol,
  prepareSilhouette,
  submitForVerification,
  submitSilhouetteForVerification,
  verificationBlockers,
  type PreparedSilhouette,
  type SilhouetteProblem,
  type VerificationBlocker,
} from '@/online/verification';
import { usePhotoMeasurements, type SessionPhotoMeasurement } from '@/state/photoMeasurements';
import { useSettings } from '@/state/settings';
import { getProfile } from '@/storage/profiles';
import { errorText, LoadState, useAction, useDateFormat, useTC } from './common';
import { go } from './route';
import { UnlockPrompt } from './UnlockPrompt';
import { useServerInfo } from './useServerInfo';
import { clearVerificationMine } from '@/components/verification/useVerificationStatus';

const STATES: readonly PenileState[] = ['erect', 'flaccid', 'stretched'];
const REFS: readonly LengthReference[] = ['bonePressed', 'skinSurface', 'unknown'];

function useFormatMm(): (mm: number) => string {
  const unit = lengthUnitFor(useSettings((s) => s.unitSystem));
  return (mm) => formatLength(mm, unit);
}

function ProtocolText({ protocol }: { protocol: VerificationProtocol | null | undefined }) {
  const t = useT();
  if (!protocol) return null;
  return (
    <span className="small muted">
      {' '}
      · {t.enums.state[protocol.state]}
      {protocol.lengthReference !== 'unknown' ? ` · ${t.enums.lengthRef[protocol.lengthReference]}` : ''}
    </span>
  );
}

export function VerificationSection() {
  const tc = useTC();
  const tv = tc.verification;
  const api = useApi();
  const me = useOnline((s) => s.me);
  const unlocked = useOnline((s) => s.privateKey !== null);
  const info = useServerInfo();
  const items = usePhotoMeasurements((s) => s.items);
  const mine = useAsync(api && me ? () => api.verificationMine() : null, [api, me?.user.id]);
  const fmt = useDateFormat();
  const mm = useFormatMm();
  const [target, setTarget] = useState<{ item: SessionPhotoMeasurement; mode: 'photo' | 'silhouette' } | null>(null);
  const [submitted, setSubmitted] = useState<ReadonlySet<string>>(new Set());
  const [busy, run] = useAction();
  const enabled = info?.verification === true || mine.data?.enabled === true;
  const blockers = verificationBlockers({ online: api !== null, me, enabled, unlocked });

  return (
    <section className="card" aria-labelledby="verify-h" data-testid="verification-section">
      <div className="card-head">
        <h2 id="verify-h">{tv.verify.heading}</h2>
      </div>
      <div className="card-body stack">
        <p className="small muted">{tv.verify.intro}</p>
        {blockers.length > 0 && <Blockers blockers={blockers} />}

        <h3 className="small">{tv.verify.sessionHeading}</h3>
        {items.length === 0 ? (
          <p className="small muted" data-testid="verification-session-empty">
            {tv.verify.sessionEmpty}
          </p>
        ) : (
          <ul className="plain-list stack verify-list" data-testid="verification-session">
            {items.map((item) => {
              const m = item.measurement;
              const done = submitted.has(item.id);
              // Foto eines Penismaßes nur mit echter Altersbestätigung; die Penislänge geht auch als Umriss
              const needsAge = kindBlocked(m.kind, me);
              const outline = supportsSilhouette(m.kind);
              return (
                <li key={item.id} className="verify-item" data-testid={`verification-item-${item.id}`}>
                  <div className="row" style={{ gap: 6 }}>
                    <Camera size={15} aria-hidden />
                    <strong>{tv.kinds[m.kind]}</strong>
                    <span className="mono">{mm(m.valueMm)}</span>
                    <span className={`badge ${m.liveCapture ? 'info' : ''}`}>{m.liveCapture ? tv.verify.liveCapture : tv.verify.fromGallery}</span>
                    <span className="small muted">{tv.verify.capturedAt(fmt(m.capturedAt))}</span>
                    <span className="spacer" />
                    {done ? (
                      <span className="badge success">{tv.verify.alreadySubmitted}</span>
                    ) : (
                      <>
                        {outline && (
                          <button
                            type="button"
                            className={`btn btn-sm${needsAge ? ' btn-primary' : ''}`}
                            disabled={blockers.length > 0}
                            onClick={() => setTarget({ item, mode: 'silhouette' })}
                            data-testid={`verification-silhouette-${item.id}`}
                          >
                            <Shapes size={13} /> {tv.verify.silhouetteSubmit}
                          </button>
                        )}
                        {!(needsAge && outline) && (
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            disabled={blockers.length > 0 || needsAge}
                            onClick={() => setTarget({ item, mode: 'photo' })}
                            data-testid={`verification-submit-${item.id}`}
                          >
                            <Send size={13} /> {tv.verify.submit}
                          </button>
                        )}
                      </>
                    )}
                  </div>
                  {needsAge && !done && (
                    <div className="small muted" data-testid={`verification-needs-age-${item.id}`}>
                      {outline ? tv.verify.lengthOutlineOnly : tv.verify.intimateNeedsAge}
                    </div>
                  )}
                  {m.warnings.length > 0 && (
                    <div className="small text-warning">
                      {tv.verify.warnings}: {m.warnings.join(' · ')}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <h3 className="small">{tv.verify.mineHeading}</h3>
        <LoadState loading={mine.loading && !mine.data} error={mine.error} onRetry={mine.reload} />
        {mine.data && mine.data.submissions.length === 0 && <p className="small muted">{tv.verify.mineEmpty}</p>}
        {mine.data && mine.data.submissions.length > 0 && (
          <ul className="plain-list stack" data-testid="verification-mine">
            {mine.data.submissions.map((s) => (
              <SubmissionRow
                key={s.id}
                s={s}
                busy={busy}
                onWithdraw={async () => {
                  if (!api) return;
                  const r = await run(() => api.verificationWithdraw(s.id), tv.verify.withdrawn);
                  if (r.ok) {
                    mine.reload();
                    clearVerificationMine();
                  }
                }}
              />
            ))}
          </ul>
        )}

        <h3 className="small">{tv.verify.verifiedHeading}</h3>
        {mine.data && mine.data.verified.length === 0 && <p className="small muted">{tv.verify.verifiedEmpty}</p>}
        {mine.data && mine.data.verified.length > 0 && (
          <ul className="plain-list" data-testid="verification-verified">
            {mine.data.verified.map((v) => (
              <li key={v.kind} className="row small" style={{ gap: 6 }} data-basis={v.basis ?? 'photo'}>
                <BadgeCheck size={14} className="text-success" aria-hidden />
                <strong>{tv.kinds[v.kind]}</strong> <span className="mono">{mm(v.valueMm)}</span>
                <ProtocolText protocol={v.protocol} />
                <span className="muted">· {tv.verify.verifiedBy(fmt(v.at, false), v.by ?? '')}</span>
                {v.basis === 'silhouette' && (
                  <span className="badge info" data-testid={`verification-basis-${v.kind}`}>
                    {tc.verification.basisSilhouette}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="small faint">{tv.verify.verifiedHint}</p>
      </div>
      {target && me && api && (
        <SubmitDialog
          item={target.item}
          mode={target.mode}
          onClose={() => setTarget(null)}
          onSubmit={async (protocol, silhouette) => {
            try {
              if (target.mode === 'silhouette') {
                if (!silhouette) return;
                await submitSilhouetteForVerification(api, me, { measurement: target.item.measurement, png: silhouette.png }, protocol);
              } else await submitForVerification(api, me, target.item, protocol);
              toast.success(tv.verify.submitted);
              setSubmitted((prev) => new Set([...prev, target.item.id]));
              setTarget(null);
              mine.reload();
              clearVerificationMine(); // Hinweise (Werbung) sofort mit dem neuen Stand
            } catch (e) {
              toast.error(e instanceof ApiError && e.code === 'conflict' ? tv.verify.noModerators : errorText(tc, e));
            }
          }}
        />
      )}
    </section>
  );
}

function Blockers({ blockers }: { blockers: VerificationBlocker[] }) {
  const tv = useTC().verification;
  return (
    <div className="callout info small stack" style={{ gap: 6 }} data-testid="verification-blockers" data-blockers={blockers.join(' ')}>
      <span>{tv.verify.missing}</span>
      <ul className="verify-blockers">
        {blockers.map((b) => (
          <li key={b}>
            {tv.verify.blockers[b]}
            {b === 'ageUnverified' && (
              <>
                {' '}
                <button type="button" className="link-btn" onClick={() => go('account')} data-testid="verification-to-age">
                  {tv.age.toAccount}
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      {blockers.includes('locked') && <UnlockPrompt compact />}
    </div>
  );
}

function SubmissionRow({ s, busy, onWithdraw }: { s: VerificationSubmission; busy: boolean; onWithdraw: () => void }) {
  const tv = useTC().verification;
  const fmt = useDateFormat();
  const mm = useFormatMm();
  const cls = s.status === 'approved' ? 'success' : s.status === 'rejected' ? 'danger' : s.status === 'pending' ? 'warning' : '';
  return (
    <li className="verify-item" data-testid={`verification-sub-${s.id}`} data-status={s.status} data-evidence={s.evidence}>
      <div className="row" style={{ gap: 6 }}>
        <span className={`badge ${cls}`}>{tv.statuses[s.status]}</span>
        <strong>{tv.kinds[s.kind]}</strong> <span className="mono">{mm(s.valueMm)}</span>
        <ProtocolText protocol={s.protocol} />
        {s.evidence === 'silhouette' && <span className="badge info">{tv.verify.evidenceSilhouette}</span>}
        <span className="spacer" />
        {s.status === 'pending' && (
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={onWithdraw} data-testid={`verification-withdraw-${s.id}`}>
            <Undo2 size={13} /> {tv.verify.withdraw}
          </button>
        )}
      </div>
      {s.status === 'pending' && <div className="small muted">{tv.verify.expires(fmt(s.expiresAt))}</div>}
      {s.reason && (
        <div className="small">
          {tv.verify.reason}: {s.reason}
        </div>
      )}
    </li>
  );
}

/** Zustand der Umriss-Erzeugung im Dialog. */
type SilhouetteState = { phase: 'working' } | { phase: 'ready'; silhouette: PreparedSilhouette } | { phase: 'failed'; reason: SilhouetteProblem };

/** Erzeugt das Umrissbild auf dem Gerät (Foto → Pixel → Umriss → PNG → Rücklesen und Prüfen). */
function useSilhouette(item: SessionPhotoMeasurement, enabled: boolean): SilhouetteState | null {
  const [st, setSt] = useState<SilhouetteState | null>(enabled ? { phase: 'working' } : null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    void (async () => {
      try {
        const pixels = await decodeToImageData(item.image);
        const r = await prepareSilhouette(pixels, item.measurement);
        if (alive) setSt(r.ok ? { phase: 'ready', silhouette: r.silhouette } : { phase: 'failed', reason: r.reason });
      } catch {
        if (alive) setSt({ phase: 'failed', reason: 'image-mismatch' });
      }
    })();
    return () => {
      alive = false;
    };
  }, [item, enabled]);
  return st;
}

/** Vorschau: zeichnet die aus dem PNG zurückgelesenen Palettenindizes – genau das Bild, das gesendet wird. */
function SilhouettePreview({ image, label }: { image: DecodedIndexedPng; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    canvas.width = image.width;
    canvas.height = image.height;
    const g = canvas.getContext('2d');
    if (!g) return;
    const px = g.createImageData(image.width, image.height);
    for (let i = 0; i < image.indices.length; i++) {
      const c = SILHOUETTE_COLORS[image.indices[i]!] ?? SILHOUETTE_COLORS[0]!;
      px.data[i * 4] = c[0];
      px.data[i * 4 + 1] = c[1];
      px.data[i * 4 + 2] = c[2];
      px.data[i * 4 + 3] = 255;
    }
    g.putImageData(px, 0, 0);
    return () => {
      canvas.width = 0;
      canvas.height = 0;
    };
  }, [image]);
  return (
    <div className="verify-photo-wrap">
      <canvas ref={ref} className="verify-photo" role="img" aria-label={label} data-testid="silhouette-preview" />
    </div>
  );
}

function SubmitDialog({
  item,
  mode,
  onClose,
  onSubmit,
}: {
  item: SessionPhotoMeasurement;
  mode: 'photo' | 'silhouette';
  onClose: () => void;
  onSubmit: (p: VerificationProtocol | undefined, silhouette?: PreparedSilhouette) => Promise<void>;
}) {
  const t = useT();
  const tv = useTC().verification;
  const id = useId();
  const mm = useFormatMm();
  const kind: MeasurementKind = item.measurement.kind;
  const [state, setState] = useState<PenileState>('erect');
  const [reference, setReference] = useState<LengthReference>('bonePressed');
  const [consent, setConsent] = useState(false);
  const [sending, setSending] = useState(false);
  const outline = mode === 'silhouette';
  const sil = useSilhouette(item, outline);
  const ready = sil?.phase === 'ready' ? sil.silhouette : undefined;
  const failedText = (r: SilhouetteProblem) => (r in tv.verify.silhouetteFailed ? tv.verify.silhouetteFailed[r as keyof typeof tv.verify.silhouetteFailed] : tv.verify.silhouetteFailed['self-check']);
  const signedMm = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${mm(Math.abs(v))}`;
  // Messprotokoll aus dem zugehörigen lokalen Profil übernehmen (falls vorhanden)
  useEffect(() => {
    if (!item.profileId) return;
    let alive = true;
    void getProfile(item.profileId).then((p) => {
      if (!alive || !p) return;
      setState(p.measurementProtocol.state);
      setReference(p.measurementProtocol.lengthReference);
    });
    return () => {
      alive = false;
    };
  }, [item.profileId]);
  const protocol = needsProtocol(kind) ? { state, lengthReference: kind === 'penisGirth' ? ('unknown' as const) : reference } : undefined;
  return (
    <Dialog
      open
      onClose={onClose}
      title={outline ? tv.verify.silhouetteTitle : tv.verify.dialogTitle}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t.common.cancel}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!consent || sending || (outline && !ready)}
            data-testid="verification-confirm"
            onClick={async () => {
              setSending(true);
              try {
                await onSubmit(protocol, ready);
              } finally {
                setSending(false);
              }
            }}
          >
            <Send size={15} /> {sending ? tv.verify.sending : tv.verify.submit}
          </button>
        </>
      }
    >
      <div className="stack" data-testid="verification-dialog">
        <p>
          <strong>{tv.kinds[kind]}</strong> <span className="mono">{mm(item.measurement.valueMm)}</span>
        </p>
        {outline && (
          <div className="stack" style={{ gap: 6 }} data-testid="silhouette-step" data-phase={sil?.phase}>
            {sil?.phase === 'working' && <p className="small muted">{tv.verify.silhouetteGenerating}</p>}
            {sil?.phase === 'failed' && (
              <div className="callout warning small" role="alert" data-testid="silhouette-failed" data-reason={sil.reason}>
                <AlertTriangle size={16} />
                <div>
                  <strong>{tv.verify.silhouetteFailedTitle}</strong> {failedText(sil.reason)}
                  <p style={{ margin: '4px 0 0' }}>{tv.verify.silhouetteRetake}</p>
                </div>
              </div>
            )}
            {ready && (
              <>
                <p className="small">{tv.verify.silhouetteIntro}</p>
                <SilhouettePreview image={ready.image} label={tv.verify.silhouettePreviewAria} />
                <p className="small muted">
                  {tv.verify.silhouetteEnd(signedMm(ready.info.endOffsetMm))} · {tv.verify.silhouetteMarkers}
                </p>
              </>
            )}
          </div>
        )}
        {protocol && (
          <fieldset className="grid-2">
            <legend className="field-label">{tv.verify.protocol}</legend>
            <div className="field">
              <label className="field-label" htmlFor={`${id}-s`}>
                {tv.verify.state}
              </label>
              <select id={`${id}-s`} className="select input" value={state} onChange={(e) => setState(e.target.value as PenileState)} data-testid="verification-state">
                {STATES.map((s) => (
                  <option key={s} value={s}>
                    {t.enums.state[s]}
                  </option>
                ))}
              </select>
            </div>
            {kind === 'penisLength' && (
              <div className="field">
                <label className="field-label" htmlFor={`${id}-r`}>
                  {tv.verify.reference}
                </label>
                <select id={`${id}-r`} className="select input" value={reference} onChange={(e) => setReference(e.target.value as LengthReference)} data-testid="verification-reference">
                  {REFS.map((r) => (
                    <option key={r} value={r}>
                      {t.enums.lengthRef[r]}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </fieldset>
        )}
        <label className="check-row wrap">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="verification-consent" />
          <span className="small">{outline ? tv.verify.consentSilhouette : kind === 'bodyHeight' ? tv.verify.consentHeight : tv.verify.consent}</span>
        </label>
      </div>
    </Dialog>
  );
}
