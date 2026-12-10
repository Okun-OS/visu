'use client';
import { Camera, Crosshair, Grid3x3, Maximize2, Ruler, Spline, WifiOff } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { CameraMode } from '@/domain/comparison/comparison';
import { formatNumber, lengthUnitFor } from '@/domain/units';
import { Segmented } from '@/components/ui/Segmented';
import { useCalibration } from '@/components/calibration/useCalibration';
import { useGenitalTemplate } from '@/components/model/useGenitalTemplate';
import { useSettings } from '@/state/settings';
import { hasWebGL } from '@/rendering/toThree';
import type { ModelViewerProps } from '@/rendering/ModelViewer';
import { useLocale, useT, type Messages } from '@/i18n';
import { toast } from '@/components/ui/toast';
import { currentTheme } from '@/rendering/palette';
import { downloadViewerImage } from './exportImage';

function ViewerLoading() {
  return <div className="viewer-loading">{useT().studio.viewer.loading}</div>;
}

const ModelViewer = dynamic(() => import('@/rendering/ModelViewer').then((m) => m.ModelViewer), {
  ssr: false,
  loading: () => <ViewerLoading />,
});

const VIEW_ORDER: CameraMode[] = ['side', 'front', 'top', 'free'];

/** Kameraansichten in der Reihenfolge der Tasten 1–4, beschriftet in der gewählten Sprache. */
export function viewOptions(t: Messages): { value: CameraMode; label: string; title: string }[] {
  return VIEW_ORDER.map((value) => ({ value, ...t.studio.viewer.views[value] }));
}

export interface ViewerPanelProps {
  models: ModelViewerProps['models'];
  references?: ModelViewerProps['references'];
  view: CameraMode;
  onViewChange: (v: CameraMode) => void;
  fallback: ReactNode;
  ariaLabel: string;
  toolbarExtra?: ReactNode;
  overlay?: ReactNode;
  showBasePlane?: boolean;
  height?: string;
  extra?: ModelViewerProps['extra'];
  extraBounds?: ModelViewerProps['extraBounds'];
  /** Ändern erzwingt ein Neu-Einpassen der Kamera (auch wenn die Ansicht vorher verschoben wurde). */
  refitKey?: string;
  /** Eigener Schlüssel für das automatische Einpassen (siehe ModelViewer). */
  fitKey?: string;
  /** Kamera-Einstellung einer Animation (siehe ModelViewer). */
  cameraShot?: ModelViewerProps['cameraShot'];
  /** Drehteller (rad/s, 0 = aus). */
  orbitSpeed?: number;
  /** Erhöhen löst „Bild speichern“ aus (z. B. am Ende des Fotobox-Countdowns). */
  photoToken?: number;
}

/** Viewer mit Werkzeugleiste (Ansicht, Darstellung, Raster, Maße, Einpassen, 1:1) und WebGL-Fallback. */
export function ViewerPanel({
  models,
  references,
  view,
  onViewChange,
  fallback,
  ariaLabel,
  toolbarExtra,
  overlay,
  showBasePlane,
  height,
  extra,
  extraBounds,
  refitKey,
  fitKey,
  cameraShot,
  orbitSpeed,
  photoToken,
}: ViewerPanelProps) {
  const settings = useSettings();
  const t = useT();
  const tv = t.studio.viewer;
  const unit = lengthUnitFor(settings.unitSystem);
  const [fitToken, setFitToken] = useState(0);
  const stageRef = useRef<HTMLDivElement>(null);
  const locale = useLocale();
  const saveImage = async () => {
    const stage = stageRef.current;
    if (!stage) return;
    const date = new Date();
    const ok = await downloadViewerImage(stage, {
      footer: tv.imageFooter(date.toLocaleDateString(locale === 'en' ? 'en-GB' : locale === 'fr' ? 'fr-FR' : 'de-DE')),
      fileName: `visu-${date.toISOString().slice(0, 10)}`,
      theme: currentTheme(),
    });
    if (!ok) toast.error(tv.imageFailed);
  };
  // Fotobox: Bild speichern, sobald der Zähler steigt (nicht beim ersten Anzeigen)
  const lastPhoto = useRef(photoToken ?? 0);
  useEffect(() => {
    if (photoToken === undefined || photoToken === lastPhoto.current) return;
    lastPhoto.current = photoToken;
    void saveImage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photoToken]);
  const [oneToOne, setOneToOne] = useState(false);
  // Wird nur clientseitig gerendert (AppShell wartet auf Hydration); WebGL einmalig prüfen.
  const [webgl] = useState<boolean | null>(() => (typeof window === 'undefined' ? null : hasWebGL()));
  const { calibration, check } = useCalibration();
  const template = useGenitalTemplate(settings.useTemplateModel && settings.displayMode === 'realistic');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const idx = ['1', '2', '3', '4'].indexOf(e.key);
      if (idx >= 0) onViewChange(VIEW_ORDER[idx]!);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onViewChange]);

  // 1:1 nur bei gültiger Kalibrierung; wird sie ungültig (Zoom/Bildschirm), endet 1:1 automatisch.
  const pxPerMm = oneToOne && check.valid && calibration ? calibration.pixelsPerMm : null;

  return (
    <div className="card viewer-card">
      <div className="viewer-toolbar" role="toolbar" aria-label={tv.toolbar}>
        <Segmented label={tv.camera} value={view} onChange={onViewChange} options={viewOptions(t)} />
        <Segmented
          label={tv.displayMode}
          value={settings.displayMode}
          onChange={settings.setDisplayMode}
          options={[
            { value: 'realistic', label: tv.realistic },
            { value: 'medical', label: tv.medical },
          ]}
        />
        <span className="spacer" />
        {toolbarExtra}
        <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-pressed={settings.showGrid} title={tv.grid} aria-label={tv.gridAria} onClick={() => settings.toggle('showGrid')}>
          <Grid3x3 size={16} />
        </button>
        <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-pressed={settings.showDimensions} title={tv.dims} aria-label={tv.dimsAria} onClick={() => settings.toggle('showDimensions')}>
          <Ruler size={16} />
        </button>
        <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-pressed={settings.showCenterline} title={tv.centerline} aria-label={tv.centerlineAria} onClick={() => settings.toggle('showCenterline')}>
          <Spline size={16} />
        </button>
        <button type="button" className="btn btn-ghost btn-icon btn-sm" title={tv.fit} aria-label={tv.fitAria} onClick={() => setFitToken((t) => t + 1)}>
          <Maximize2 size={16} />
        </button>
        {webgl && (
          <button type="button" className="btn btn-ghost btn-icon btn-sm" title={tv.saveImage} aria-label={tv.saveImage} onClick={saveImage} data-testid="btn-save-image">
            <Camera size={16} />
          </button>
        )}
        <button
          type="button"
          className="btn btn-sm"
          aria-pressed={!!pxPerMm}
          disabled={!check.valid}
          title={check.valid ? tv.oneToOneTitle : tv.oneToOneUnavailable(check.reasons.join(' '))}
          onClick={() => setOneToOne(!pxPerMm)}
          data-testid="btn-one-to-one"
        >
          <Crosshair size={14} /> 1:1
        </button>
      </div>
      <div className="viewer-stage" ref={stageRef} style={height ? { height } : undefined} data-testid="viewer-stage">
        {webgl === false ? (
          <div className="viewer-fallback" data-testid="webgl-fallback">
            <div className="callout warning">
              <WifiOff size={16} />
              <div>
                <strong>{tv.noWebglStrong}</strong>
                {tv.noWebgl}
              </div>
            </div>
            {fallback}
          </div>
        ) : webgl ? (
          <ModelViewer
            models={models}
            template={template}
            references={references ?? []}
            view={view}
            medical={settings.displayMode === 'medical'}
            showGrid={settings.showGrid}
            showDimensions={settings.showDimensions}
            showCenterline={settings.showCenterline}
            showBasePlane={showBasePlane ?? true}
            unit={unit}
            oneToOnePxPerMm={pxPerMm}
            fitToken={fitToken}
            highQuality={settings.highQuality}
            ariaLabel={ariaLabel}
            {...(extra ? { extra } : {})}
            {...(extraBounds ? { extraBounds } : {})}
            {...(refitKey !== undefined ? { refitKey } : {})}
            {...(fitKey !== undefined ? { fitKey } : {})}
            {...(cameraShot ? { cameraShot } : {})}
            {...(orbitSpeed ? { orbitSpeed } : {})}
            fallback={<div className="viewer-fallback">{fallback}</div>}
          />
        ) : null}
        {overlay}
        {pxPerMm && <div className="viewer-badge">{tv.oneToOneBadge(formatNumber(pxPerMm, 2))}</div>}
        {!check.valid && calibration && (
          <div className="viewer-badge warn">
            {tv.calibrationInvalid(check.reasons[0] ?? '')} <Link href="/settings/#kalibrierung">{tv.recalibrate}</Link>
          </div>
        )}
      </div>
    </div>
  );
}
