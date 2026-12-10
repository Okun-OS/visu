'use client';
/**
 * „Modell bauen“: kostenloser, schlanker Penis-Konfigurator ohne Konto. Nur die Penisabschnitte des Studios, Detail-
 * Viewer (Körperkontext standardmäßig aus), Messübersicht, „Bild speichern“ und Druck/SVG. Der Entwurf bleibt lokal
 * (`state/builder.ts`), getrennt vom Studio. Im Kontomodus ohne Anmeldung lädt die Seite zum kostenlosen Konto ein
 * (Kopf, nach der ersten Änderung, beim Speichern) und zeigt, was damit freigeschaltet wird.
 */
import { LogIn, PersonStanding, Printer, Redo2, RotateCcw, Save, Sparkles, Undo2, UserPlus, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { takeOverBuilderModel, useAuthUi } from '@/components/account/authUi';
import { Benefits, TeaserGrid } from '@/components/account/Teasers';
import { useAccess } from '@/components/account/useAccess';
import { BodyContext } from '@/components/model/BodyContext';
import { useModelData } from '@/components/model/useModelData';
import { ViewerPanel } from '@/components/model/ViewerPanel';
import { PageHeader } from '@/components/shell/PageHeader';
import { MeasurementSummary } from '@/components/studio/MeasurementSummary';
import { ParameterPanel } from '@/components/studio/ParameterPanel';
import { PrintDialog } from '@/components/studio/PrintDialog';
import { toast } from '@/components/ui/toast';
import type { CameraMode } from '@/domain/comparison/comparison';
import { PRESETS, presetText } from '@/domain/measurement/defaults';
import { formatLength, formatVolume, lengthUnitFor } from '@/domain/units';
import { useLocale, useT } from '@/i18n';
import { useBuilder } from '@/state/builder';
import { useSettings } from '@/state/settings';

export function BuilderPage() {
  const t = useT();
  const tb = t.account.builder;
  const tp = t.studio.page;
  const locale = useLocale();
  const router = useRouter();
  const builder = useBuilder();
  const unitSystem = useSettings((s) => s.unitSystem);
  const realistic = useSettings((s) => s.displayMode === 'realistic');
  const { access } = useAccess();
  const locked = access === 'locked';
  const openAuth = useAuthUi((s) => s.openAuth);
  const [view, setView] = useState<CameraMode>('side');
  const [printOpen, setPrintOpen] = useState(false);
  // Körperkontext lädt das Körpermodell (≈ 2 MB) – hier nur auf Wunsch
  const [bodyContext, setBodyContext] = useState(false);
  const data = useModelData(builder.content);
  const unit = lengthUnitFor(unitSystem);

  // Tastatur: Undo/Redo außerhalb von Textfeldern
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        useBuilder.getState().undo();
      } else if ((e.key.toLowerCase() === 'z' && e.shiftKey) || e.key.toLowerCase() === 'y') {
        e.preventDefault();
        useBuilder.getState().redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const models = useMemo(
    () =>
      data.meshes && data.metrics && data.model
        ? [
            {
              key: 'builder',
              meshes: data.meshes,
              metrics: data.metrics,
              skin: builder.content.appearance.skinTone,
              elevationRad: data.model.elevationRad,
              appearance: builder.content.appearance,
            },
          ]
        : [],
    [data.meshes, data.metrics, data.model, builder.content.appearance],
  );

  const summary = (
    <MeasurementSummary content={builder.content} metrics={data.metrics} assumptions={data.model?.assumptions ?? []} validation={data.validation} unitSystem={unitSystem} />
  );

  const onSave = async () => {
    if (locked) {
      openAuth('register', 'save');
      return;
    }
    try {
      const alias = await takeOverBuilderModel(t.account.takeover.alias);
      toast.success(t.account.takeover.done(alias));
      router.push('/');
    } catch {
      toast.error(t.account.takeover.failed);
    }
  };

  return (
    <>
      <PageHeader title={tb.title} subtitle={tb.subtitle}>
        <div className="row hide-mobile" style={{ gap: 4 }}>
          <button type="button" className="btn btn-ghost btn-icon" title={tp.undoTitle} aria-label={t.common.undo} disabled={builder.past.length === 0} onClick={builder.undo}>
            <Undo2 size={17} />
          </button>
          <button type="button" className="btn btn-ghost btn-icon" title={tp.redoTitle} aria-label={t.common.redo} disabled={builder.future.length === 0} onClick={builder.redo}>
            <Redo2 size={17} />
          </button>
        </div>
      </PageHeader>
      <div className="page builder" data-testid="builder-page">
        {locked && (
          <section className="builder-hero" aria-labelledby="builder-hero-title" data-testid="builder-hero">
            <div className="builder-hero-text">
              <span className="badge accent">
                <Sparkles size={12} aria-hidden /> {t.account.gate.lockedBadge}
              </span>
              <h2 id="builder-hero-title">{tb.heroTitle}</h2>
              <p>{tb.heroText}</p>
            </div>
            <div className="row builder-hero-actions">
              <button type="button" className="btn btn-primary" onClick={() => openAuth('register')} data-testid="builder-cta">
                <UserPlus size={15} aria-hidden /> {tb.cta}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => openAuth('login')} data-testid="builder-login">
                <LogIn size={15} aria-hidden /> {t.account.gate.ctaLogin}
              </button>
            </div>
          </section>
        )}

        <div className="row studio-actions">
          <select
            className="select input"
            style={{ width: 'auto', minWidth: 220 }}
            aria-label={tp.presetAria}
            value=""
            onChange={(e) => {
              if (!e.target.value) return;
              builder.applyPreset(e.target.value);
              const preset = PRESETS.find((p) => p.id === e.target.value);
              if (preset) toast.info(tp.presetApplied(presetText(preset, locale).label));
            }}
            data-testid="builder-preset"
          >
            <option value="">{tp.presetPlaceholder}</option>
            {(
              [
                ['reference', tp.presetGroupRef],
                ['shape', tp.presetGroupShape],
              ] as const
            ).map(([kind, groupLabel]) => (
              <optgroup key={kind} label={groupLabel}>
                {PRESETS.filter((p) => p.kind === kind).map((p) => {
                  const txt = presetText(p, locale);
                  return (
                    <option key={p.id} value={p.id} title={txt.description}>
                      {txt.label}
                    </option>
                  );
                })}
              </optgroup>
            ))}
          </select>
          <button
            type="button"
            className="btn"
            onClick={() => {
              builder.reset();
              toast.info(tb.resetDone);
            }}
            data-testid="builder-reset"
          >
            <RotateCcw size={15} aria-hidden /> {tb.reset}
          </button>
          <span className="spacer" />
          <span className="small faint hide-mobile">{tb.localNote}</span>
          <button type="button" className="btn" onClick={() => setPrintOpen(true)} disabled={!data.meshes}>
            <Printer size={15} aria-hidden /> {tp.print}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={onSave}
            disabled={data.validation.hasErrors}
            title={locked ? tb.saveTitle : tb.takeoverTitle}
            data-testid="builder-save"
          >
            <Save size={15} aria-hidden /> {locked ? tb.save : tb.takeover}
          </button>
        </div>

        {locked && builder.changed && !builder.ctaDismissed && (
          <div className="callout info builder-nudge" role="status" data-testid="builder-nudge">
            <Sparkles size={16} aria-hidden />
            <div className="stack" style={{ gap: 6, flex: 1 }}>
              <strong>{tb.changedTitle}</strong>
              <span className="small">{tb.changedText}</span>
              <div className="row" style={{ gap: 8 }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => openAuth('register')} data-testid="builder-nudge-cta">
                  <UserPlus size={14} aria-hidden /> {tb.cta}
                </button>
              </div>
            </div>
            <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={tb.dismiss} title={tb.dismiss} onClick={builder.dismissCta}>
              <X size={15} />
            </button>
          </div>
        )}

        <div className="studio">
          <ParameterPanel
            content={builder.content}
            update={builder.update}
            validation={data.validation}
            assumptions={data.model?.assumptions ?? []}
            unitSystem={unitSystem}
            photoEvidence={false}
          />
          <ViewerPanel
            models={models}
            view={view}
            onViewChange={setView}
            ariaLabel={tb.viewerAria(tp.viewNames[view])}
            fallback={summary}
            showBasePlane={!(bodyContext && realistic)}
            extra={bodyContext && realistic && data.metrics ? <BodyContext content={builder.content} baseRadiusMm={data.metrics.crossSections[0]!.heightMm / 2} enabled /> : undefined}
            toolbarExtra={
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-sm"
                aria-pressed={bodyContext}
                title={tp.bodyContextTitle}
                aria-label={tp.bodyContextAria}
                onClick={() => setBodyContext((v) => !v)}
                data-testid="builder-body-context"
              >
                <PersonStanding size={16} />
              </button>
            }
            overlay={
              data.metrics ? (
                <div className="viewer-hud" aria-hidden data-testid="viewer-hud">
                  <div>
                    <span>{tp.hudLength}</span>
                    <span>{formatLength(builder.content.measurements.lengthMm, unit)}</span>
                  </div>
                  <div>
                    <span>{tp.hudGirthMid}</span>
                    <span>{formatLength(data.metrics.crossSections[1]!.circumferenceMm, unit)}</span>
                  </div>
                  <div>
                    <span>{tp.hudVolume}</span>
                    <span>{formatVolume(data.metrics.volumeModelMm3, unitSystem)}</span>
                  </div>
                  {data.stale && <div className="faint">{tp.updating}</div>}
                </div>
              ) : null
            }
          />
          <div className="summary stack">{summary}</div>
        </div>

        {locked && (
          <>
            <Benefits>
              <div className="row" style={{ gap: 8 }}>
                <button type="button" className="btn btn-primary" onClick={() => openAuth('register')} data-testid="benefits-cta">
                  <UserPlus size={15} aria-hidden /> {tb.cta}
                </button>
              </div>
            </Benefits>
            <TeaserGrid />
          </>
        )}
      </div>
      {data.meshes && data.metrics && (
        <PrintDialog open={printOpen} onClose={() => setPrintOpen(false)} items={[{ alias: tb.title, meshes: data.meshes, metrics: data.metrics }]} unit={unit} />
      )}
    </>
  );
}
