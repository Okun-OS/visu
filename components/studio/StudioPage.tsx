'use client';
import { CloudUpload, Copy, Dices, FilePlus2, PersonStanding, Printer, Redo2, RotateCcw, Save, Star, Undo2 } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import type { CameraMode } from '@/domain/comparison/comparison';
import { PRESETS, presetText } from '@/domain/measurement/defaults';
import { formatLength, formatVolume, lengthUnitFor } from '@/domain/units';
import { PageHeader } from '@/components/shell/PageHeader';
import { toast } from '@/components/ui/toast';
import { ViewerPanel } from '@/components/model/ViewerPanel';
import { useModelData } from '@/components/model/useModelData';
import { useEditor, isDirty } from '@/state/editor';
import { useSettings } from '@/state/settings';
import { useLocale, useT } from '@/i18n';
import { duplicateProfile, getProfile, saveProfile, toggleFavorite } from '@/storage/profiles';
import { MeasurementSummary } from './MeasurementSummary';
import { BodyContext } from '@/components/model/BodyContext';
import { ParameterPanel } from './ParameterPanel';
import { ReferencePicker } from '@/components/model/ReferencePicker';
import { Segmented } from '@/components/ui/Segmented';
import { Switch } from '@/components/ui/Switch';
import { HANDS, handCount, handLabel, handsForDisplay, type HandId } from '@/domain/comparison/hands';
import { LOCALE_TAG } from '@/domain/i18n/locale';
import { defaultReferenceLayout, referenceObjects } from '@/domain/comparison/references';
import type { PlacedReference } from '@/rendering/ModelViewer';
import { PrintDialog } from './PrintDialog';
import { DRAFT_SOURCE, PublishCardDialog, useCanPublish } from '@/components/community/PublishCardDialog';
import { HumanBody } from '@/rendering/HumanBody';
import { BodyDimensions } from '@/rendering/Avatar';
import { skinTone } from '@/rendering/skin';
import type { StudioView } from '@/state/settings';
import { BodySections } from './BodySections';
import { BodySummary } from './BodySummary';
import { PersonBar } from './PersonBar';
import { useStudioBody } from './useStudioBody';
import { VerificationPromo } from '@/components/verification/VerificationPromo';

const HAIR = { none: 0, light: 0.35, medium: 0.65, dense: 1 } as const;

export function StudioPage() {
  const editor = useEditor();
  const t = useT();
  const tp = t.studio.page;
  const locale = useLocale();
  const unitSystem = useSettings((s) => s.unitSystem);
  const showBodyContext = useSettings((s) => s.showBodyContext);
  const realisticMode = useSettings((s) => s.displayMode === 'realistic');
  const toggleSetting = useSettings((s) => s.toggle);
  const studioView = useSettings((s) => s.studioView);
  const setStudioView = useSettings((s) => s.setStudioView);
  const showDimensions = useSettings((s) => s.showDimensions);
  const bodyView = studioView === 'body';
  const bodyContextActive = showBodyContext && realisticMode && !bodyView;
  const [view, setView] = useState<CameraMode>(() => (useSettings.getState().studioView === 'body' ? 'front' : 'side'));
  const [printOpen, setPrintOpen] = useState(false);
  // Optional: aktuellen Entwurf als Modellkarte veröffentlichen (nur online und angemeldet)
  const canPublish = useCanPublish();
  const [publishOpen, setPublishOpen] = useState(false);
  // Alltagsgegenstände zum Größenvergleich (Ansichtszustand)
  const [refs, setRefs] = useState<string[]>([]);
  const [refPos, setRefPos] = useState<Record<string, [number, number, number]>>({});
  // Handbreiten (ANSUR II) als Veranschaulichung entlang des Modells
  const [hands, setHands] = useState<HandId | 'off'>('off');
  const [tape, setTape] = useState(false);
  const numFmt = useMemo(() => new Intl.NumberFormat(LOCALE_TAG[locale], { minimumFractionDigits: 2, maximumFractionDigits: 2 }), [locale]);
  const handFormat = useMemo(() => (n: number) => numFmt.format(handsForDisplay(n)), [numFmt]);
  const data = useModelData(editor.content);
  // Ganze Person: ein angepasster Körper für Ganzkörperansicht, Körperkontext und Annahmen im Panel
  const baseRadius = data.metrics ? data.metrics.crossSections[0]!.heightMm / 2 : 18;
  const body = useStudioBody(editor.content, baseRadius, true);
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
      data.meshes && data.metrics && data.model && (!bodyView || body.anchor)
        ? [
            {
              key: 'current',
              meshes: data.meshes,
              metrics: data.metrics,
              skin: editor.content.appearance.skinTone,
              elevationRad: data.model.elevationRad,
              appearance: editor.content.appearance,
              ...(bodyView && body.anchor ? { offset: body.anchor, showDimensions: false } : {}),
              ...(hands !== 'off' && !bodyView ? { handBands: { breadthMm: HANDS[hands].breadthMm.mean, color: hands === 'female' ? '#d9467a' : '#2f6fd6', format: handFormat } } : {}),
              ...(tape ? { tape: { label: formatLength(data.metrics.visibleArcLengthMm, lengthUnitFor(unitSystem)) } } : {}),
            },
          ]
        : [],
    [data.meshes, data.metrics, data.model, editor.content.appearance, hands, handFormat, tape, unitSystem, bodyView, body.anchor],
  );

  const referenceList = referenceObjects(locale);
  const baseHeight = data.metrics?.crossSections[0]?.heightMm ?? 37;
  const placedRefs: PlacedReference[] = useMemo(() => {
    const objs = refs.map((id) => referenceList.find((r) => r.id === id)).filter((o) => o !== undefined);
    // Standardreihe unterhalb von Modell und Hodensack
    const layout = defaultReferenceLayout(objs, -(baseHeight / 2 + 95));
    return objs.map((obj, i) => ({
      obj,
      position: refPos[obj.id] ?? layout[i]!,
      onMove: (p: [number, number, number]) => setRefPos((x) => ({ ...x, [obj.id]: p })),
    }));
  }, [refs, refPos, referenceList, baseHeight]);

  const onSave = async (): Promise<boolean> => {
    if (data.validation.hasErrors) {
      toast.error(tp.saveBlocked);
      return false;
    }
    try {
      const p = await saveProfile({ id: editor.profileId, alias: editor.alias.trim() || t.common.newModel, content: editor.content });
      editor.markSaved(p);
      toast.success(tp.saved(p.alias));
      return true;
    } catch {
      toast.error(tp.saveFailed);
      return false;
    }
  };
  const switchView = (v: StudioView) => {
    setStudioView(v);
    setView(v === 'body' ? 'front' : 'side');
  };
  const tone = skinTone(editor.content.appearance.skinTone);
  const medical = !realisticMode;
  const bodyExtra =
    bodyView && body.human ? (
      <>
        <HumanBody
          human={body.human}
          skinColor={medical ? '#b9c4d2' : tone.body}
          areolaColor={tone.glans}
          hairDensity={HAIR[editor.content.appearance.bodyHair]}
          headHair={(editor.content.appearance.headHair ?? 'buzz') === 'buzz'}
          medical={medical}
        />
        {showDimensions && body.anchor && (
          <BodyDimensions
            d={{
              heightMm: body.human.achieved.heightMm,
              legLengthMm: body.human.achieved.legLengthMm,
              shoulderWidthMm: body.human.achieved.shoulderWidthMm,
              hipWidthMm: body.human.achieved.hipWidthMm,
              shoulderHeightMm: (body.human.landmarks.acromionA[1] + body.human.landmarks.acromionB[1]) / 2,
              pubicHeightMm: body.anchor[1],
            }}
            unit={lengthUnitFor(unitSystem)}
            view={view}
          />
        )}
      </>
    ) : undefined;

  const onDuplicate = async () => {
    if (!editor.profileId) return;
    const copy = await duplicateProfile(editor.profileId, new Date(), t.common.copyWord);
    if (copy) {
      editor.load(copy);
      toast.success(tp.duplicated(copy.alias));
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
            aria-label={tp.aliasLabel}
            placeholder={t.common.newModel}
            value={editor.alias}
            maxLength={60}
            onChange={(e) => editor.setAlias(e.target.value)}
            data-testid="alias-input"
          />
        }
        subtitle={
          <>
            Studio · {editor.profileId ? (dirty ? tp.statusDirty : tp.statusSaved) : tp.statusDraft}
          </>
        }
      >
        <div className="row hide-mobile" style={{ gap: 4 }}>
          <button type="button" className="btn btn-ghost btn-icon" title={tp.undoTitle} aria-label={t.common.undo} disabled={editor.past.length === 0} onClick={editor.undo}>
            <Undo2 size={17} />
          </button>
          <button type="button" className="btn btn-ghost btn-icon" title={tp.redoTitle} aria-label={t.common.redo} disabled={editor.future.length === 0} onClick={editor.redo}>
            <Redo2 size={17} />
          </button>
          <button type="button" className="btn btn-ghost btn-icon" title={tp.resetTitle} aria-label={t.common.reset} onClick={editor.reset}>
            <RotateCcw size={17} />
          </button>
        </div>
      </PageHeader>
      <div className="page">
        <PersonBar onSave={onSave} />
        <div className="row studio-actions">
          <select
            className="select input"
            style={{ width: 'auto', minWidth: 220 }}
            aria-label={tp.presetAria}
            value=""
            onChange={(e) => {
              if (e.target.value) {
                editor.applyPreset(e.target.value);
                const preset = PRESETS.find((p) => p.id === e.target.value);
                if (preset) toast.info(tp.presetApplied(presetText(preset, locale).label));
              }
            }}
            data-testid="preset-select"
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
            title={tp.randomTitle}
            onClick={() => {
              const seed = Math.floor(Math.random() * 2 ** 31);
              editor.randomize(seed);
              toast.info(tp.randomToast(seed));
            }}
          >
            <Dices size={15} /> {tp.random}
          </button>
          <div className="row show-mobile-only" style={{ gap: 4 }}>
            <button type="button" className="btn btn-icon" aria-label={t.common.undo} disabled={editor.past.length === 0} onClick={editor.undo}>
              <Undo2 size={16} />
            </button>
            <button type="button" className="btn btn-icon" aria-label={t.common.redo} disabled={editor.future.length === 0} onClick={editor.redo}>
              <Redo2 size={16} />
            </button>
          </div>
          <span className="spacer" />
          {canPublish && (
            <button type="button" className="btn" onClick={() => setPublishOpen(true)} disabled={data.validation.hasErrors} data-testid="studio-publish">
              <CloudUpload size={15} /> {t.community.publish.action}
            </button>
          )}
          <button type="button" className="btn" onClick={() => setPrintOpen(true)} disabled={!data.meshes}>
            <Printer size={15} /> {tp.print}
          </button>
          <button type="button" className="btn" onClick={editor.newDraft} title={tp.newDraftTitle}>
            <FilePlus2 size={15} /> {t.common.new}
          </button>
          {editor.profileId && (
            <>
              <button type="button" className="btn" onClick={onDuplicate}>
                <Copy size={15} /> {t.common.duplicate}
              </button>
              <button
                type="button"
                className="btn btn-icon"
                aria-pressed={!!savedProfile?.favorite}
                aria-label={t.common.favorite}
                title={t.common.favorite}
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
            title={data.validation.hasErrors ? tp.saveBlocked : tp.saveTitle}
            data-testid="btn-save"
          >
            <Save size={15} /> {t.common.save}
          </button>
        </div>

        <div className="studio">
          <ParameterPanel
            content={editor.content}
            update={editor.update}
            validation={data.validation}
            assumptions={data.model?.assumptions ?? []}
            unitSystem={unitSystem}
            bodySections={<BodySections content={editor.content} update={editor.update} validation={data.validation} unitSystem={unitSystem} achieved={body.human?.achieved ?? null} />}
            objects={
              <>
                <Switch label={t.compare.tape} checked={tape} onChange={setTape} />
                <div className="field" data-testid="studio-hands">
                  <span className="field-label">{t.compare.hands}</span>
                  <Segmented
                    label={t.compare.handsAria}
                    full
                    value={hands}
                    onChange={setHands}
                    options={[
                      { value: 'off', label: t.compare.handsOff },
                      { value: 'female', label: t.compare.handsFemale },
                      { value: 'male', label: t.compare.handsMale },
                    ]}
                  />
                  {hands !== 'off' && data.metrics && (
                    <span className="small muted" data-testid="studio-hands-count">
                      {(() => {
                        const h = HANDS[hands];
                        const c = handCount(data.metrics.visibleArcLengthMm, h.breadthMm.mean);
                        const unit = lengthUnitFor(unitSystem);
                        return `${t.compare.handsCount(editor.alias, handFormat(c.hands), c.full, formatLength(c.remainderMm, unit))} ${t.compare.handsSource(handLabel(hands, locale), formatLength(h.breadthMm.mean, unit), h.sampleSize.toLocaleString(LOCALE_TAG[locale]))}`;
                      })()}
                    </span>
                  )}
                </div>
                <ReferencePicker selected={refs} onChange={setRefs} onReset={() => setRefPos({})} testId="studio-reference-picker" />
              </>
            }
          />
          <ViewerPanel
            models={models}
            references={bodyView ? [] : placedRefs}
            view={view}
            onViewChange={setView}
            ariaLabel={bodyView ? tp.bodyAria : tp.viewerAria(tp.viewNames[view])}
            fallback={summary}
            showBasePlane={!bodyContextActive && !bodyView}
            refitKey={studioView}
            {...(bodyView && body.bounds ? { extraBounds: body.bounds } : {})}
            extra={
              bodyView ? (
                bodyExtra
              ) : bodyContextActive && data.metrics ? (
                <BodyContext content={editor.content} baseRadiusMm={data.metrics.crossSections[0]!.heightMm / 2} enabled human={body.human} />
              ) : undefined
            }
            toolbarExtra={
              <>
              <Segmented<StudioView>
                label={tp.viewMode}
                value={studioView}
                onChange={switchView}
                options={[
                  { value: 'body', label: tp.viewBody },
                  { value: 'detail', label: tp.viewDetail },
                ]}
              />
              {!bodyView && (
              <button
                type="button"
                className="btn btn-ghost btn-icon btn-sm"
                aria-pressed={showBodyContext}
                title={tp.bodyContextTitle}
                aria-label={tp.bodyContextAria}
                onClick={() => toggleSetting('showBodyContext')}
                data-testid="btn-body-context"
              >
                <PersonStanding size={16} />
              </button>
              )}
              </>
            }
            overlay={
              data.metrics ? (
                <div className="viewer-hud" aria-hidden data-testid="viewer-hud">
                  <div>
                    <span>{tp.hudLength}</span>
                    <span>{formatLength(editor.content.measurements.lengthMm, lengthUnitFor(unitSystem))}</span>
                  </div>
                  <div>
                    <span>{tp.hudGirthMid}</span>
                    <span>{formatLength(data.metrics.crossSections[1]!.circumferenceMm, lengthUnitFor(unitSystem))}</span>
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
          <div className="summary stack">
            {/* Werbung für die Verifizierung: startet die vorhandene Foto-Messung bzw. erinnert ans Einreichen */}
            <VerificationPromo variant="inline" place="studio" startKind={bodyView ? 'bodyHeight' : 'penisLength'} />
            {bodyView && <BodySummary content={editor.content} human={body.human} unit={lengthUnitFor(unitSystem)} />}
            {summary}
            {!bodyView && <BodySummary content={editor.content} human={body.human} unit={lengthUnitFor(unitSystem)} />}
          </div>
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
      <PublishCardDialog open={publishOpen} onClose={() => setPublishOpen(false)} initialSource={DRAFT_SOURCE} />
    </>
  );
}
