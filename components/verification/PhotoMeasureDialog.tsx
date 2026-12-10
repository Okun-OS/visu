'use client';
/**
 * „Mit Foto messen“: Körpergröße, Penislänge oder Umfang aus einem Foto mit Zollstock/Lineal/Maßband.
 *
 * Ablauf: Anleitung (mit Skizze, Datenschutzhinweis) → Foto (Live-Kamera, Kamera-App oder Galerie) → Maßstab
 * (zwei Skalenmarken + Abstand bzw. Markenwerte) → Messpunkte → Ergebnis mit Plausibilitätshinweisen →
 * „Übernehmen“ oder „Verwerfen“.
 *
 * Datenschutz: Das Foto wird sofort ohne Metadaten neu codiert und nur im Arbeitsspeicher gehalten (Objekt-URL wird
 * beim Schließen freigegeben, Kamera gestoppt). Nichts wird gespeichert oder hochgeladen; Werte werden nicht geloggt.
 */
import { AlertTriangle, Camera, CheckCircle2, ImageUp, Info, Lock, RotateCcw, Smartphone } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent } from 'react';
import type { ProfileContent } from '@/domain/measurement/schema';
import { formatLength, formatNumber, fromMm, lengthUnitFor, LENGTH_UNIT_LABEL, parseDecimal, toMm, type LengthUnit, type UnitSystem } from '@/domain/units';
import { conditionsFor, type EvidenceTarget } from '@/domain/verification/evidence';
import { computePhotoMeasurement, markScale, POINT_COUNT, softRangeFor, toPhotoMeasurement, type PhotoMeasureInput, type PhotoScale } from '@/domain/verification/photoMeasure';
import type { ImagePoint, MeasurementKind, PhotoMeasurement } from '@/domain/verification/types';
import { Dialog } from '@/components/ui/Dialog';
import { useLocale, useT, type Messages } from '@/i18n';
import { canUseLiveCamera, captureVideoFrame, LIVE_FILE_MAX_AGE_MS, openRearCamera, reencodeImageFile, stopStream, type ProcessedPhoto } from './image';
import { MeasureIllustration } from './Illustrations';
import { PhotoCanvas, type CanvasMarker } from './PhotoCanvas';

type Step = 'intro' | 'camera' | 'scale' | 'points' | 'result';

interface Photo extends ProcessedPhoto {
  url: string;
  live: boolean;
  capturedAt: string;
}

const SCALE_IDS = ['A', 'B'] as const;
const pointIds = (kind: MeasurementKind) => Array.from({ length: POINT_COUNT[kind] }, (_, i) => `P${i}`);

/** Schnellwahl des Markenabstands (mm): metrisch laut Vorgabe, imperial in Zoll. */
const QUICK_MM: Record<UnitSystem, number[]> = {
  metric: [100, 500, 1000, 1500, 2000],
  imperial: [6, 12, 24, 36, 72].map((i) => toMm(i, 'in')),
};
/** Voreinstellung: Zollstock 1 m (Körpergröße), Lineal 10 cm (Länge); imperial 36 in bzw. 4 in. */
const DEFAULT_DISTANCE_MM: Record<UnitSystem, Record<'bodyHeight' | 'penisLength', number>> = {
  metric: { bodyHeight: 1000, penisLength: 100 },
  imperial: { bodyHeight: toMm(36, 'in'), penisLength: toMm(4, 'in') },
};

/** Bezeichnung des gemessenen Werts (z. B. „Umfang (Schaftmitte)“). */
export function targetLabel(t: Messages, target: EvidenceTarget): string {
  return target.kind === 'penisGirth' ? t.verification.girthAt(t.enums.circPos[target.position]) : t.verification.kinds[target.kind];
}

const inputText = (mm: number, unit: LengthUnit, sep: string) => String(Number(fromMm(mm, unit).toFixed(2))).replace('.', sep);
const quickLabel = (mm: number, system: UnitSystem) =>
  system === 'imperial' ? `${Math.round(fromMm(mm, 'in'))} in` : mm < 1000 ? `${mm / 10} cm` : `${formatNumber(mm / 1000, mm % 1000 ? 1 : 0)} m`;

/** Live-Kamera: Vorschau mit Auslöser; der Stream wird beim Verlassen immer gestoppt. */
function CameraView({ onCaptured, onFailed, onCancel, t }: { onCaptured: (p: ProcessedPhoto) => void; onFailed: () => void; onCancel: () => void; t: Messages['verification']['dialog'] }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const failedRef = useRef(onFailed);
  useEffect(() => {
    failedRef.current = onFailed;
  });
  useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelled = false;
    const video = videoRef.current;
    openRearCamera()
      .then((s) => {
        if (cancelled) return stopStream(s);
        stream = s;
        if (video) {
          video.srcObject = s;
          void video.play().catch(() => undefined);
        }
      })
      .catch(() => {
        if (!cancelled) failedRef.current();
      });
    return () => {
      cancelled = true;
      stopStream(stream);
      if (video) video.srcObject = null;
    };
  }, []);
  return (
    <div className="pm-camera">
      <video ref={videoRef} playsInline muted autoPlay aria-label={t.cameraPreviewAria} onLoadedMetadata={() => setReady(true)} />
      {!ready && <p className="pm-camera-wait small muted">{t.cameraStarting}</p>}
      <div className="pm-camera-bar">
        <button type="button" className="btn" onClick={onCancel}>
          {t.cameraCancel}
        </button>
        <button
          type="button"
          className="pm-shutter"
          aria-label={t.shutter}
          title={t.shutter}
          disabled={!ready}
          onClick={() => {
            const v = videoRef.current;
            if (v) void captureVideoFrame(v).then(onCaptured, onFailed);
          }}
        />
        <span className="pm-camera-spacer" />
      </div>
    </div>
  );
}

function PhotoMeasureFlow({
  target,
  content,
  unitSystem,
  onApply,
  onClose,
}: {
  target: EvidenceTarget;
  content: ProfileContent;
  unitSystem: UnitSystem;
  onApply: (m: PhotoMeasurement, image: Blob) => void;
  onClose: () => void;
}) {
  const t = useT();
  const tv = t.verification.dialog;
  const locale = useLocale();
  const sep = locale === 'en' ? '.' : ',';
  const kind = target.kind;
  const unit = lengthUnitFor(unitSystem);
  const isGirth = kind === 'penisGirth';
  const what = targetLabel(t, target);
  const hintId = useId();

  const [step, setStep] = useState<Step>('intro');
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cameraFailed, setCameraFailed] = useState(false);
  const [pts, setPts] = useState<Record<string, ImagePoint | undefined>>({});
  const [active, setActive] = useState<string | null>('A');
  const [distanceText, setDistanceText] = useState(() => (isGirth ? '' : inputText(DEFAULT_DISTANCE_MM[unitSystem][kind], unit, sep)));
  const [markAText, setMarkAText] = useState('');
  const [markBText, setMarkBText] = useState('');

  // Objekt-URL freigeben, sobald das Foto wechselt oder der Dialog schließt
  useEffect(() => {
    const url = photo?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [photo]);

  const measureIds = useMemo(() => pointIds(kind), [kind]);
  const stepIds: readonly string[] = step === 'scale' ? SCALE_IDS : measureIds;

  const accept = async (file: Blob, live: boolean, capturedAt: string) => {
    setBusy(true);
    setError(null);
    try {
      const p = await reencodeImageFile(file);
      setPhoto({ ...p, url: URL.createObjectURL(p.blob), live, capturedAt });
      setPts({});
      setActive('A');
      setStep('scale');
    } catch {
      setError(tv.imageFailed);
    } finally {
      setBusy(false);
    }
  };
  const onFile = (live: boolean) => (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const now = Date.now();
    // Kamera-App: frisch aufgenommene Datei; ältere Dateien (z. B. Desktop-Dateiauswahl) gelten nicht als live
    const isLive = live && Number.isFinite(f.lastModified) && now - f.lastModified < LIVE_FILE_MAX_AGE_MS;
    const capturedAt = new Date(isLive || !Number.isFinite(f.lastModified) || f.lastModified <= 0 ? now : f.lastModified).toISOString();
    void accept(f, isLive, capturedAt);
  };

  // --- Maßstab ---------------------------------------------------------------------------------------------------
  const scale: PhotoScale | null = useMemo(() => {
    const a = pts.A;
    const b = pts.B;
    if (!a || !b) return null;
    const parsedMm = (text: string) => {
      const n = parseDecimal(text);
      return n === null ? null : toMm(n, unit);
    };
    if (isGirth) {
      const va = parsedMm(markAText);
      const vb = parsedMm(markBText);
      return va === null || vb === null ? null : markScale(a, va, b, vb);
    }
    const d = parsedMm(distanceText);
    return d === null || d <= 0 ? null : { a, b, distanceMm: d };
  }, [pts.A, pts.B, isGirth, markAText, markBText, distanceText, unit]);

  const input: PhotoMeasureInput | null = useMemo(() => {
    if (!photo || !scale) return null;
    const points = measureIds.map((id) => pts[id]).filter((p): p is ImagePoint => !!p);
    return {
      kind,
      scale,
      points,
      image: { width: photo.width, height: photo.height },
      liveCapture: photo.live,
      softRange: softRangeFor(kind, content.measurementProtocol.state),
    };
  }, [photo, scale, pts, kind, measureIds, content.measurementProtocol.state]);
  const result = input && input.points.length === POINT_COUNT[kind] ? computePhotoMeasurement(input) : null;

  const onPlace = (id: string, p: ImagePoint) => {
    const wasSet = !!pts[id];
    setPts((prev) => ({ ...prev, [id]: p }));
    if (!wasSet) {
      const next = stepIds.find((x) => x !== id && !pts[x]);
      setActive(next ?? id);
    }
  };

  const markers: CanvasMarker[] = [
    ...SCALE_IDS.map((id) => ({ id, label: id, point: pts[id] ?? null, tone: 'scale' as const, locked: step !== 'scale' })),
    ...(step === 'scale' ? [] : measureIds.map((id, i) => ({ id, label: String(i + 1), point: pts[id] ?? null, tone: 'measure' as const, locked: step === 'result' }))),
  ];
  const pointName = (id: string) => (id === 'A' ? tv.markA : id === 'B' ? tv.markB : (tv.pointLabels[kind][Number(id.slice(1))] ?? id));
  const chipLabel = (id: string, i: number) => (id === 'A' || id === 'B' ? id : String(i + 1));

  const stepNames = [tv.steps.intro, tv.steps.scale, tv.steps.points, tv.steps.result];
  const stepIndex = step === 'intro' || step === 'camera' ? 0 : step === 'scale' ? 1 : step === 'points' ? 2 : 3;
  const scaleError =
    pts.A && pts.B && !scale ? tv.errors['distance-invalid'] : pts.A && pts.B && scale && Math.hypot(scale.b.x - scale.a.x, scale.b.y - scale.a.y) < 1 ? tv.errors['scale-degenerate'] : null;

  const canvas = photo && (
    <PhotoCanvas
      key={photo.url}
      src={photo.url}
      width={photo.width}
      height={photo.height}
      markers={markers}
      activeId={step === 'result' ? null : active}
      onActivate={(id) => setActive(id)}
      onPlace={onPlace}
      axis={!isGirth && step !== 'scale'}
      ariaLabel={tv.canvasAria}
      describedBy={hintId}
      labels={{ zoomIn: tv.zoomIn, zoomOut: tv.zoomOut, zoomFit: tv.zoomFit }}
      testId="pm-canvas"
    />
  );

  const chips = (
    <div className="pm-chips" role="group" aria-label={tv.pointsAria}>
      {stepIds.map((id, i) => (
        <button key={id} type="button" className={`pm-chip ${id === 'A' || id === 'B' ? 'scale' : 'measure'}`} aria-pressed={active === id} onClick={() => setActive(id)} data-testid={`pm-chip-${id}`}>
          <span className="pm-chip-dot">{chipLabel(id, i)}</span>
          <span>
            {pointName(id)}
            {!pts[id] && <span className="faint"> · {tv.notSet}</span>}
          </span>
        </button>
      ))}
    </div>
  );

  const unitInput = (label: string, value: string, set: (v: string) => void, testId: string) => (
    <label className="field">
      <span className="field-label">{label}</span>
      <span className="input-unit">
        <input className="input" inputMode="decimal" autoComplete="off" value={value} onChange={(e) => set(e.target.value)} data-testid={testId} />
        <span className="unit">{LENGTH_UNIT_LABEL[unit]}</span>
      </span>
    </label>
  );

  const preview =
    result?.ok && step === 'points' ? (
      <p className="pm-preview" aria-live="polite" data-testid="pm-preview">
        {tv.preview(formatLength(result.valueMm, unit))}
      </p>
    ) : null;

  const hints = (
    <div id={hintId} className="small faint stack" style={{ gap: 4 }}>
      <span>{tv.tapHint}</span>
      <span className="hide-mobile">{tv.keyboardHint}</span>
    </div>
  );

  const allPointsSet = measureIds.every((id) => !!pts[id]);
  const measurement = result?.ok && input && photo ? toPhotoMeasurement(input, result, photo.capturedAt, conditionsFor(content, target)) : null;

  return (
    <div className="pm-flow" data-step={step} data-testid="pm-flow">
      <p className="pm-progress small muted" aria-live="polite">
        {tv.stepOf(stepIndex + 1, stepNames.length, stepNames[stepIndex]!)}
      </p>

      {step === 'intro' && (
        <div className="pm-intro">
          <div className="pm-intro-main">
            <MeasureIllustration kind={kind} label={tv.illustrationAria[kind]} />
            <ol className="pm-steps">
              {tv.instructions[kind].map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          </div>
          <div className="pm-intro-side stack">
            <div className="callout info" data-testid="pm-privacy">
              <Lock size={16} />
              <div className="small">
                <strong>{tv.privacyTitle}</strong> {tv.privacy}
                {kind !== 'bodyHeight' && <p style={{ margin: '6px 0 0' }}>{tv.privacyIntimate}</p>}
              </div>
            </div>
            <div className="pm-capture stack">
              {canUseLiveCamera() && !cameraFailed && (
                <div className="stack" style={{ gap: 4 }}>
                  <button type="button" className="btn btn-primary" onClick={() => setStep('camera')} disabled={busy} data-testid="pm-camera">
                    <Camera size={15} /> {tv.camera}
                  </button>
                  <span className="small faint">{tv.cameraHint}</span>
                </div>
              )}
              {cameraFailed && (
                <p className="field-msg warning" role="alert">
                  <AlertTriangle size={14} /> {tv.cameraUnavailable}
                </p>
              )}
              <div className="stack" style={{ gap: 4 }}>
                <label className={`btn${canUseLiveCamera() && !cameraFailed ? '' : ' btn-primary'} pm-file`}>
                  <Smartphone size={15} /> {tv.takePhoto}
                  <input type="file" accept="image/*" capture="environment" onChange={onFile(true)} disabled={busy} data-testid="pm-file-camera" />
                </label>
                <span className="small faint">{tv.takePhotoHint}</span>
              </div>
              <div className="stack" style={{ gap: 4 }}>
                <label className="btn btn-ghost pm-file">
                  <ImageUp size={15} /> {tv.gallery}
                  <input type="file" accept="image/*" onChange={onFile(false)} disabled={busy} data-testid="pm-file-gallery" />
                </label>
                <span className="small faint">{tv.galleryHint}</span>
              </div>
              {busy && <p className="small muted">{tv.processing}</p>}
              {error && (
                <p className="field-msg error" role="alert">
                  {error}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {step === 'camera' && (
        <CameraView
          t={tv}
          onCancel={() => setStep('intro')}
          onFailed={() => {
            setCameraFailed(true);
            setStep('intro');
          }}
          onCaptured={(p) => {
            setPhoto({ ...p, url: URL.createObjectURL(p.blob), live: true, capturedAt: new Date().toISOString() });
            setPts({});
            setActive('A');
            setStep('scale');
          }}
        />
      )}

      {photo && (step === 'scale' || step === 'points') && (
        <div className="pm-work">
          {canvas}
          <div className="pm-side stack">
            <p className="small">{step === 'scale' ? (isGirth ? tv.scaleIntro.tape : tv.scaleIntro.ruler) : tv.pointsIntro[kind]}</p>
            {chips}
            {step === 'scale' && !isGirth && (
              <div className="stack" style={{ gap: 6 }}>
                {unitInput(tv.distance, distanceText, setDistanceText, 'pm-distance')}
                <div className="row pm-quick" role="group" aria-label={tv.quick}>
                  {QUICK_MM[unitSystem].map((mm) => (
                    <button key={mm} type="button" className="btn btn-sm" onClick={() => setDistanceText(inputText(mm, unit, sep))}>
                      {quickLabel(mm, unitSystem)}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {step === 'scale' && isGirth && (
              <div className="grid-2">
                {unitInput(tv.markValueA, markAText, setMarkAText, 'pm-mark-a')}
                {unitInput(tv.markValueB, markBText, setMarkBText, 'pm-mark-b')}
              </div>
            )}
            {step === 'scale' && scaleError && <p className="field-msg warning">{scaleError}</p>}
            {preview}
            {step === 'points' && result && !result.ok && <p className="field-msg warning">{tv.errors[result.error]}</p>}
            <span className={`badge ${photo.live ? 'success' : 'warning'}`}>{photo.live ? tv.liveBadge : tv.notLiveBadge}</span>
            {hints}
          </div>
        </div>
      )}

      {photo && step === 'result' && result?.ok && measurement && (
        <div className="pm-work">
          {canvas}
          <div className="pm-side stack" data-testid="pm-result">
            <div className="pm-value">
              <span className="small muted">{tv.resultTitle(what)}</span>
              <strong data-testid="pm-result-value">{formatLength(result.valueMm, unit)}</strong>
              <span className="small muted">{tv.uncertainty(formatLength(result.tapUncertaintyMm, unit === 'in' ? 'in' : 'mm', { decimals: unit === 'in' ? 2 : 1 }))}</span>
            </div>
            <span className={`badge ${photo.live ? 'success' : 'warning'}`}>{photo.live ? tv.liveBadge : tv.notLiveBadge}</span>
            {result.warnings.length > 0 ? (
              <div className="callout warning" data-testid="pm-warnings">
                <AlertTriangle size={16} />
                <div className="small">
                  <strong>{tv.warningsTitle}</strong>
                  <ul style={{ margin: '4px 0 0', paddingLeft: 16 }}>
                    {result.warnings.map((w) => (
                      <li key={w} data-code={w}>
                        {tv.warnings[w]}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : (
              <p className="field-msg info">
                <CheckCircle2 size={14} /> {tv.noWarnings}
              </p>
            )}
            <p className="small faint">
              {tv.scaleInfo(`${formatNumber(result.mmPerPx, 3)} mm/px`)}
              {kind === 'bodyHeight' && <> · {tv.tiltInfo(`${formatNumber(result.tiltDeg, 1)}°`)}</>}
            </p>
            <div className="callout small">
              <Info size={16} />
              <ul style={{ margin: 0, paddingLeft: 16 }}>
                {kind === 'penisLength' && <li>{tv.applyNotes.lengthProtocol}</li>}
                {kind === 'penisGirth' && <li>{tv.applyNotes.girthProtocol}</li>}
                {kind !== 'bodyHeight' && <li>{tv.applyNotes.state(t.enums.state[content.measurementProtocol.state])}</li>}
                {content.provenance !== 'selfReported' && <li>{tv.applyNotes.provenance}</li>}
                <li>{tv.applyNotes.evidence}</li>
                <li>{tv.applyNotes.session}</li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {step !== 'camera' && (
      <div className="pm-foot">
        {step === 'intro' && (
          <button type="button" className="btn" onClick={onClose}>
            {t.common.cancel}
          </button>
        )}
        {step === 'scale' && (
          <>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setPhoto(null);
                setPts({});
                setStep('intro');
              }}
              data-testid="pm-retake"
            >
              <RotateCcw size={14} /> {tv.retake}
            </button>
            <span className="spacer" />
            <button
              type="button"
              className="btn btn-primary"
              disabled={!scale || !!scaleError}
              onClick={() => {
                setActive(measureIds.find((id) => !pts[id]) ?? measureIds[0]!);
                setStep('points');
              }}
              data-testid="pm-next"
            >
              {tv.next}
            </button>
          </>
        )}
        {step === 'points' && (
          <>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setActive('A');
                setStep('scale');
              }}
            >
              {tv.back}
            </button>
            <span className="spacer" />
            <button type="button" className="btn btn-primary" disabled={!allPointsSet || !result?.ok} onClick={() => setStep('result')} data-testid="pm-evaluate">
              {tv.evaluate}
            </button>
          </>
        )}
        {step === 'result' && (
          <>
            <button type="button" className="btn btn-ghost" onClick={onClose} data-testid="pm-discard">
              {tv.discard}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setActive(measureIds[0]!);
                setStep('points');
              }}
            >
              {tv.correct}
            </button>
            <span className="spacer" />
            <button
              type="button"
              className="btn btn-primary"
              disabled={!measurement || !photo}
              onClick={() => {
                if (!measurement || !photo) return;
                onApply(measurement, photo.blob);
                onClose();
              }}
              data-testid="pm-apply"
            >
              {tv.apply}
            </button>
          </>
        )}
      </div>
      )}
    </div>
  );
}

export function PhotoMeasureDialog({
  open,
  onClose,
  target,
  content,
  unitSystem,
  onApply,
}: {
  open: boolean;
  onClose: () => void;
  target: EvidenceTarget;
  content: ProfileContent;
  unitSystem: UnitSystem;
  /** Ergebnis übernehmen (Messung + JPEG ohne Metadaten); der Aufrufer schreibt in Editor und Sitzungsspeicher. */
  onApply: (m: PhotoMeasurement, image: Blob) => void;
}) {
  const t = useT();
  return (
    <Dialog open={open} onClose={onClose} title={t.verification.dialog.title(targetLabel(t, target))} className="pm-dialog" testId="photo-measure-dialog">
      <PhotoMeasureFlow target={target} content={content} unitSystem={unitSystem} onApply={onApply} onClose={onClose} />
    </Dialog>
  );
}
