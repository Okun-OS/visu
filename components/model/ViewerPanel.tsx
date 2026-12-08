'use client';
import { Crosshair, Grid3x3, Maximize2, Ruler, Spline, WifiOff } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import type { CameraMode } from '@/domain/comparison/comparison';
import { lengthUnitFor } from '@/domain/units';
import { Segmented } from '@/components/ui/Segmented';
import { useCalibration } from '@/components/calibration/useCalibration';
import { useSettings } from '@/state/settings';
import { hasWebGL } from '@/rendering/toThree';
import type { ModelViewerProps } from '@/rendering/ModelViewer';

const ModelViewer = dynamic(() => import('@/rendering/ModelViewer').then((m) => m.ModelViewer), {
  ssr: false,
  loading: () => <div className="viewer-loading">Viewer wird geladen …</div>,
});

export const VIEW_OPTIONS: { value: CameraMode; label: string; title: string }[] = [
  { value: 'side', label: 'Seite', title: 'Seitenansicht (Taste 1)' },
  { value: 'front', label: 'Front', title: 'Frontansicht (Taste 2)' },
  { value: 'top', label: 'Oben', title: 'Draufsicht (Taste 3)' },
  { value: 'free', label: 'Frei', title: 'Freie Ansicht – ziehen zum Drehen (Taste 4)' },
];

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
}

/** Viewer mit Werkzeugleiste (Ansicht, Darstellung, Raster, Maße, Einpassen, 1:1) und WebGL-Fallback. */
export function ViewerPanel({ models, references, view, onViewChange, fallback, ariaLabel, toolbarExtra, overlay, showBasePlane, height, extra, extraBounds }: ViewerPanelProps) {
  const settings = useSettings();
  const unit = lengthUnitFor(settings.unitSystem);
  const [fitToken, setFitToken] = useState(0);
  const [oneToOne, setOneToOne] = useState(false);
  // Wird nur clientseitig gerendert (AppShell wartet auf Hydration); WebGL einmalig prüfen.
  const [webgl] = useState<boolean | null>(() => (typeof window === 'undefined' ? null : hasWebGL()));
  const { calibration, check } = useCalibration();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const idx = ['1', '2', '3', '4'].indexOf(e.key);
      if (idx >= 0) onViewChange(VIEW_OPTIONS[idx]!.value);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onViewChange]);

  // 1:1 nur bei gültiger Kalibrierung; wird sie ungültig (Zoom/Bildschirm), endet 1:1 automatisch.
  const pxPerMm = oneToOne && check.valid && calibration ? calibration.pixelsPerMm : null;

  return (
    <div className="card viewer-card">
      <div className="viewer-toolbar" role="toolbar" aria-label="Ansicht">
        <Segmented label="Kameraansicht" value={view} onChange={onViewChange} options={VIEW_OPTIONS} />
        <Segmented
          label="Darstellungsmodus"
          value={settings.displayMode}
          onChange={settings.setDisplayMode}
          options={[
            { value: 'realistic', label: 'Realistisch' },
            { value: 'medical', label: 'Medizinisch' },
          ]}
        />
        <span className="spacer" />
        {toolbarExtra}
        <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-pressed={settings.showGrid} title="Raster" aria-label="Raster anzeigen" onClick={() => settings.toggle('showGrid')}>
          <Grid3x3 size={16} />
        </button>
        <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-pressed={settings.showDimensions} title="Maßlinien" aria-label="Maßlinien anzeigen" onClick={() => settings.toggle('showDimensions')}>
          <Ruler size={16} />
        </button>
        <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-pressed={settings.showCenterline} title="Mittellinie" aria-label="Mittellinie anzeigen" onClick={() => settings.toggle('showCenterline')}>
          <Spline size={16} />
        </button>
        <button type="button" className="btn btn-ghost btn-icon btn-sm" title="Einpassen" aria-label="Ansicht einpassen" onClick={() => setFitToken((t) => t + 1)}>
          <Maximize2 size={16} />
        </button>
        <button
          type="button"
          className="btn btn-sm"
          aria-pressed={!!pxPerMm}
          disabled={!check.valid}
          title={check.valid ? 'Darstellung in realer Größe (kalibriert)' : `1:1 nicht verfügbar: ${check.reasons.join(' ')}`}
          onClick={() => setOneToOne(!pxPerMm)}
          data-testid="btn-one-to-one"
        >
          <Crosshair size={14} /> 1:1
        </button>
      </div>
      <div className="viewer-stage" style={height ? { height } : undefined} data-testid="viewer-stage">
        {webgl === false ? (
          <div className="viewer-fallback" data-testid="webgl-fallback">
            <div className="callout warning">
              <WifiOff size={16} />
              <div>
                <strong>3D-Darstellung nicht verfügbar</strong> (WebGL deaktiviert oder nicht unterstützt). Alle Maße werden als Tabelle angezeigt.
              </div>
            </div>
            {fallback}
          </div>
        ) : webgl ? (
          <ModelViewer
            models={models}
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
            fallback={<div className="viewer-fallback">{fallback}</div>}
          />
        ) : null}
        {overlay}
        {pxPerMm && <div className="viewer-badge">1:1 · kalibriert ({pxPerMm.toFixed(2)} px/mm) · Zoomen gesperrt</div>}
        {!check.valid && calibration && <div className="viewer-badge warn">Kalibrierung ungültig: {check.reasons[0]} <Link href="/settings/#kalibrierung">Neu kalibrieren</Link></div>}
      </div>
    </div>
  );
}
