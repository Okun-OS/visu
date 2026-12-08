'use client';
import { Copy, Dices, FilePlus2, PersonStanding, Printer, Redo2, RotateCcw, Save, Star, Undo2 } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import type { CameraMode } from '@/domain/comparison/comparison';
import { PRESETS } from '@/domain/measurement/defaults';
import { formatLength, formatVolume, lengthUnitFor } from '@/domain/units';
import { PageHeader } from '@/components/shell/PageHeader';
import { toast } from '@/components/ui/toast';
import { ViewerPanel } from '@/components/model/ViewerPanel';
import { useModelData } from '@/components/model/useModelData';
import { useEditor, isDirty } from '@/state/editor';
import { useSettings } from '@/state/settings';
import { duplicateProfile, getProfile, saveProfile, toggleFavorite } from '@/storage/profiles';
import { MeasurementSummary } from './MeasurementSummary';
import { BodyContext } from '@/components/model/BodyContext';
import { ParameterPanel } from './ParameterPanel';
import { PrintDialog } from './PrintDialog';

export function StudioPage() {
  const editor = useEditor();
  const unitSystem = useSettings((s) => s.unitSystem);
  const showBodyContext = useSettings((s) => s.showBodyContext);
  const realisticMode = useSettings((s) => s.displayMode === 'realistic');
  const toggleSetting = useSettings((s) => s.toggle);
  const bodyContextActive = showBodyContext && realisticMode;
  const [view, setView] = useState<CameraMode>('side');
  const [printOpen, setPrintOpen] = useState(false);
  const data = useModelData(editor.content);
  const savedProfile = useLiveQuery(() => (editor.profileId ? getProfile(editor.profileId) : undefined), [editor.profileId]);
  const dirty = isDirty(editor);

  // Tastatur: Undo/Redo außerhalb von Textfeldern
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        useEditor.getState().undo();
      } else if ((e.key.toLowerCase() === 'z' && e.shiftKey) || e.key.toLowerCase() === 'y') {
        e.preventDefault();
        useEditor.getState().redo();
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
              key: 'current',
              meshes: data.meshes,
              metrics: data.metrics,
              skin: editor.content.appearance.skinTone,
              elevationRad: data.model.elevationRad,
              appearance: editor.content.appearance,
            },
          ]
        : [],
    [data.meshes, data.metrics, data.model, editor.content.appearance],
  );

  const onSave = async () => {
    if (data.validation.hasErrors) return;
    try {
      const p = await saveProfile({ id: editor.profileId, alias: editor.alias.trim() || 'Unbenannt', content: editor.content });
      editor.markSaved(p);
      toast.success(`„${p.alias}“ lokal gespeichert.`);
    } catch {
      toast.error('Speichern fehlgeschlagen – bitte Eingaben prüfen.');
    }
  };

  const onDuplicate = async () => {
    if (!editor.profileId) return;
    const copy = await duplicateProfile(editor.profileId);
    if (copy) {
      editor.load(copy);
      toast.success(`Kopie „${copy.alias}“ erstellt und geöffnet.`);
    }
  };

  const summary = (
    <MeasurementSummary
      content={editor.content}
      metrics={data.metrics}
      assumptions={data.model?.assumptions ?? []}
      validation={data.validation}
      unitSystem={unitSystem}
    />
  );

  return (
    <>
      <PageHeader
        title={
          <input
            className="alias-input"
            aria-label="Name des Modells"
            value={editor.alias}
            maxLength={60}
            onChange={(e) => editor.setAlias(e.target.value)}
            data-testid="alias-input"
          />
        }
        subtitle={
          <>
            Studio · {editor.profileId ? (dirty ? 'ungespeicherte Änderungen' : 'gespeichert') : 'nicht gespeicherter Entwurf'}
          </>
        }
      >
        <div className="row hide-mobile" style={{ gap: 4 }}>
          <button type="button" className="btn btn-ghost btn-icon" title="Rückgängig (Strg+Z)" aria-label="Rückgängig" disabled={editor.past.length === 0} onClick={editor.undo}>
            <Undo2 size={17} />
          </button>
          <button type="button" className="btn btn-ghost btn-icon" title="Wiederholen (Strg+Umschalt+Z)" aria-label="Wiederholen" disabled={editor.future.length === 0} onClick={editor.redo}>
            <Redo2 size={17} />
          </button>
          <button type="button" className="btn btn-ghost btn-icon" title="Auf Standardwerte zurücksetzen" aria-label="Zurücksetzen" onClick={editor.reset}>
            <RotateCcw size={17} />
          </button>
        </div>
      </PageHeader>
      <div className="page">
        <div className="row studio-actions">
          <select
            className="select input"
            style={{ width: 'auto', minWidth: 220 }}
            aria-label="Vorlage anwenden"
            value=""
            onChange={(e) => {
              if (e.target.value) {
                editor.applyPreset(e.target.value);
                toast.info(`Vorlage angewendet: ${PRESETS.find((p) => p.id === e.target.value)?.label}`);
              }
            }}
            data-testid="preset-select"
          >
            <option value="">Vorlage anwenden …</option>
            <optgroup label="Referenzwerte (Mittelwerte aus Quellen)">
              {PRESETS.filter((p) => p.kind === 'reference').map((p) => (
                <option key={p.id} value={p.id} title={p.description}>
                  {p.label}
                </option>
              ))}
            </optgroup>
            <optgroup label="Formvarianten (synthetisch)">
              {PRESETS.filter((p) => p.kind === 'shape').map((p) => (
                <option key={p.id} value={p.id} title={p.description}>
                  {p.label}
                </option>
              ))}
            </optgroup>
          </select>
          <button
            type="button"
            className="btn"
            title="Zufälliges synthetisches Modell aus klinischen Referenzverteilungen"
            onClick={() => {
              const seed = Math.floor(Math.random() * 2 ** 31);
              editor.randomize(seed);
              toast.info(`Synthetisches Zufallsmodell (Seed ${seed}).`);
            }}
          >
            <Dices size={15} /> Zufall
          </button>
          <div className="row show-mobile-only" style={{ gap: 4 }}>
            <button type="button" className="btn btn-icon" aria-label="Rückgängig" disabled={editor.past.length === 0} onClick={editor.undo}>
              <Undo2 size={16} />
            </button>
            <button type="button" className="btn btn-icon" aria-label="Wiederholen" disabled={editor.future.length === 0} onClick={editor.redo}>
              <Redo2 size={16} />
            </button>
          </div>
          <span className="spacer" />
          <button type="button" className="btn" onClick={() => setPrintOpen(true)} disabled={!data.meshes}>
            <Printer size={15} /> Druck / SVG
          </button>
          <button type="button" className="btn" onClick={editor.newDraft} title="Neuer Entwurf">
            <FilePlus2 size={15} /> Neu
          </button>
          {editor.profileId && (
            <>
              <button type="button" className="btn" onClick={onDuplicate}>
                <Copy size={15} /> Duplizieren
              </button>
              <button
                type="button"
                className="btn btn-icon"
                aria-pressed={!!savedProfile?.favorite}
                aria-label="Favorit"
                title="Favorit"
                onClick={() => editor.profileId && toggleFavorite(editor.profileId)}
              >
                <Star size={15} fill={savedProfile?.favorite ? 'currentColor' : 'none'} />
              </button>
            </>
          )}
          <button
            type="button"
            className="btn btn-primary"
            onClick={onSave}
            disabled={data.validation.hasErrors || (!!editor.profileId && !dirty && editor.alias === savedProfile?.alias)}
            title={data.validation.hasErrors ? 'Bitte zuerst Fehler beheben' : 'Lokal speichern'}
            data-testid="btn-save"
          >
            <Save size={15} /> Speichern
          </button>
        </div>

        <div className="studio">
          <ParameterPanel
            content={editor.content}
            update={editor.update}
            validation={data.validation}
            assumptions={data.model?.assumptions ?? []}
            unitSystem={unitSystem}
          />
          <ViewerPanel
            models={models}
            view={view}
            onViewChange={setView}
            ariaLabel={`Synthetisches Modell, ${view === 'side' ? 'Seitenansicht' : view === 'front' ? 'Frontansicht' : view === 'top' ? 'Draufsicht' : 'freie Ansicht'}`}
            fallback={summary}
            showBasePlane={!bodyContextActive}
            extra={
              bodyContextActive && data.metrics ? (
                <BodyContext content={editor.content} baseRadiusMm={data.metrics.crossSections[0]!.heightMm / 2} enabled />
              ) : undefined
            }
            toolbarExtra={
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-sm"
                aria-pressed={showBodyContext}
                title="Körperkontext (realistischer Beckenausschnitt)"
                aria-label="Körperkontext anzeigen"
                onClick={() => toggleSetting('showBodyContext')}
                data-testid="btn-body-context"
              >
                <PersonStanding size={16} />
              </button>
            }
            overlay={
              data.metrics ? (
                <div className="viewer-hud" aria-hidden data-testid="viewer-hud">
                  <div>
                    <span>Länge</span>
                    <span>{formatLength(editor.content.measurements.lengthMm, lengthUnitFor(unitSystem))}</span>
                  </div>
                  <div>
                    <span>Umfang Mitte</span>
                    <span>{formatLength(data.metrics.crossSections[1]!.circumferenceMm, lengthUnitFor(unitSystem))}</span>
                  </div>
                  <div>
                    <span>Volumen (Modell)</span>
                    <span>{formatVolume(data.metrics.volumeModelMm3, unitSystem)}</span>
                  </div>
                  {data.stale && <div className="faint">aktualisiere …</div>}
                </div>
              ) : null
            }
          />
          {summary}
        </div>
      </div>
      {data.meshes && data.metrics && (
        <PrintDialog
          open={printOpen}
          onClose={() => setPrintOpen(false)}
          items={[{ alias: editor.alias, meshes: data.meshes, metrics: data.metrics }]}
          unit={lengthUnitFor(unitSystem)}
        />
      )}
    </>
  );
}
