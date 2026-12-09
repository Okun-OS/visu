'use client';
import { AlertTriangle, Download, FileDown, Save, Trash2 } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { computeDifferences, protocolWarnings, type CameraMode, type ComparisonItem, type DiffRow } from '@/domain/comparison/comparison';
import { defaultReferenceLayout, referenceObjects } from '@/domain/comparison/references';
import { placePoint, tipToTip } from '@/domain/comparison/arrangement';
import { HANDS, handCount, handLabel, handsForDisplay } from '@/domain/comparison/hands';
import { EXAMPLE_PEOPLE, exampleAlias, exampleContent, findExample, isExampleId } from '@/domain/measurement/examples';
import { tipPosition } from '@/domain/model/centerline';
import { PeopleBodies, ReachList } from './PeopleBodies';
import { usePeopleScene, type SceneItem } from './usePeopleScene';
import { useGenitalTemplate } from '@/components/model/useGenitalTemplate';
import { ReferencePicker } from '@/components/model/ReferencePicker';
import type { ProfileContent } from '@/domain/measurement/schema';
import { formatLength, formatPercent, formatVolume, lengthUnitFor, type UnitSystem } from '@/domain/units';
import { PageHeader } from '@/components/shell/PageHeader';
import { Segmented } from '@/components/ui/Segmented';
import { Switch } from '@/components/ui/Switch';
import { ProvenanceBadge } from '@/components/ui/ProvenanceBadge';
import { toast } from '@/components/ui/toast';
import { ViewerPanel } from '@/components/model/ViewerPanel';
import { computeModelData, type ModelData } from '@/components/model/useModelData';
import { downloadText, PrintDialog } from '@/components/studio/PrintDialog';
import { Label } from '@/rendering/parts/Label';
import { currentTheme, OVERLAY_SAFE_COUNT, seriesColor } from '@/rendering/palette';
import type { PlacedReference, ViewerModel } from '@/rendering/ModelViewer';
import { useCompareSelection, type CompareScene, type ModelArrangement } from '@/state/compare';
import type { PersonArrangement } from '@/domain/comparison/arrangement';
import { LOCALE_TAG } from '@/domain/i18n/locale';
import { useEditor } from '@/state/editor';
import { useLocale, useT } from '@/i18n';
import { useSettings } from '@/state/settings';
import { deleteComparison, listComparisons, saveComparison } from '@/storage/comparisons';
import { listProfiles } from '@/storage/profiles';

const DRAFT_ID = '__draft__';

interface Item extends ComparisonItem {
  data: ModelData;
  color: string;
  provenance: ProfileContent['provenance'];
}

function fmtValue(row: DiffRow, v: number | null, unitSystem: UnitSystem, signed = false): string {
  if (v === null) return '–';
  const raw = row.unit === 'mm' ? formatLength(v, lengthUnitFor(unitSystem)) : row.unit === 'mm3' ? formatVolume(v, unitSystem) : formatPercent(v, 2);
  if (!signed) return raw;
  // Auf null gerundete Differenzen ohne Vorzeichen anzeigen (kein „-0,0“).
  if (/^-?0([.,]0+)?(\s|$)/.test(raw)) return '±' + raw.replace(/^-/, '');
  return v > 0 ? `+${raw}` : raw;
}

function fmtPct(p: number): string {
  // Prozentformat der gewählten Sprache (de/fr „7,9 %“, en „7.9%“); auf null gerundet ohne Vorzeichen.
  const r = formatPercent(p, 1);
  if (/^-?0([.,]0+)?\s?%$/.test(r)) return '±' + r.replace(/^-/, '');
  return p > 0 ? `+${r}` : r;
}

export function ComparePage() {
  const profiles = useLiveQuery(() => listProfiles(), []);
  const saved = useLiveQuery(() => listComparisons(), []);
  const sel = useCompareSelection();
  const draftContent = useEditor((s) => s.content);
  const draftAlias = useEditor((s) => s.alias);
  const draftProfileId = useEditor((s) => s.profileId);
  const unitSystem = useSettings((s) => s.unitSystem);
  const realistic = useSettings((s) => s.displayMode === 'realistic');
  const template = useGenitalTemplate(useSettings((s) => s.useTemplateModel) && realistic);
  const unit = lengthUnitFor(unitSystem);
  const t = useT();
  const tc = t.compare;
  const locale = useLocale();
  const referenceList = referenceObjects(locale);
  const [view, setView] = useState<CameraMode>('side');
  const scene = sel.scene;
  const modelArr = sel.modelArrangement;
  const peopleArr = sel.peopleArrangement;
  // Bisherige Logik: „overlay“ vs. „nebeneinander“ (Spitze an Spitze ist eine Variante von nebeneinander)
  const mode: 'sideBySide' | 'overlay' = scene === 'models' && modelArr === 'overlay' ? 'overlay' : 'sideBySide';
  const [uniformPose, setUniformPose] = useState(true);
  const [refs, setRefs] = useState<string[]>([]);
  // Vom Nutzer verschobene Positionen (mm); ohne Eintrag gilt die Standardreihe
  const [refPos, setRefPos] = useState<Record<string, [number, number, number]>>({});
  const [baseline, setBaseline] = useState<string>(DRAFT_ID);
  const [name, setName] = useState('');
  const [printOpen, setPrintOpen] = useState(false);
  const theme = currentTheme();

  const items: Item[] = useMemo(() => {
    const sources: { id: string; alias: string; content: ProfileContent }[] = [];
    if (sel.includeDraft && !(draftProfileId && sel.ids.includes(draftProfileId))) {
      sources.push({ id: DRAFT_ID, alias: tc.draftAlias(draftAlias), content: draftContent });
    }
    for (const id of sel.ids) {
      if (isExampleId(id)) {
        const e = findExample(id);
        if (e) sources.push({ id, alias: exampleAlias(e, locale), content: exampleContent(e) });
        continue;
      }
      const p = profiles?.find((x) => x.id === id);
      if (p) sources.push({ id: p.id, alias: p.alias, content: p });
    }
    return sources.slice(0, 8).flatMap((s, i) => {
      const data = computeModelData(s.content, 'low', { locale, lengthUnit: unit });
      if (!data.metrics || !data.meshes) return [];
      return [{ id: s.id, alias: s.alias, content: s.content, metrics: data.metrics, data, color: seriesColor(i, theme), provenance: s.content.provenance }];
    });
  }, [sel.ids, sel.includeDraft, profiles, draftContent, draftAlias, draftProfileId, theme, tc, locale, unit]);

  const baselineId = items.some((i) => i.id === baseline) ? baseline : (items[0]?.id ?? '');
  const diffs = useMemo(() => computeDifferences(items, baselineId, locale), [items, baselineId, locale]);
  const warnings = useMemo(() => protocolWarnings(items, baselineId, locale), [items, baselineId, locale]);

  const spacing = Math.max(60, ...items.map((i) => Math.max(...i.metrics.crossSections.map((c) => c.heightMm), i.metrics.glansCircumferenceMm / Math.PI) + 48));

  // Paarvergleiche (Spitze an Spitze, Rücken an Rücken, gegenüber): Basis + zweite Person
  const partnerId = items.find((i) => i.id === sel.partnerId && i.id !== baselineId)?.id ?? items.find((i) => i.id !== baselineId)?.id ?? null;
  const pair: [string, string] | null = partnerId ? [baselineId, partnerId] : null;
  const pairMode = (scene === 'models' && modelArr === 'tipToTip') || (scene === 'people' && peopleArr !== 'sideBySide');

  const sceneItems: SceneItem[] = useMemo(
    () => items.map((it) => ({ id: it.id, alias: it.alias, content: it.content, data: it.data, elevationRad: uniformPose ? 0 : it.data.model!.elevationRad })),
    [items, uniformPose],
  );
  const people = usePeopleScene(sceneItems, scene === 'people', peopleArr, pair);
  const peopleLoading = scene === 'people' && items.length > 0 && people.persons.length === 0;

  const hand = sel.hands === 'off' ? null : HANDS[sel.hands];
  const numFmt = useMemo(() => new Intl.NumberFormat(LOCALE_TAG[locale], { maximumFractionDigits: 2, minimumFractionDigits: 2 }), [locale]);
  const handFormat = useMemo(() => (n: number) => numFmt.format(handsForDisplay(n)), [numFmt]);

  const baseModel = (it: Item): ViewerModel => ({
    key: it.id,
    meshes: it.data.meshes!,
    metrics: it.metrics,
    skin: it.content.appearance.skinTone,
    elevationRad: uniformPose ? 0 : it.data.model!.elevationRad,
  });

  let viewerModels: ViewerModel[];
  let tipLabels: { key: string; alias: string; x: number }[] = [];
  if (scene === 'people') {
    viewerModels = people.persons.flatMap((p) => {
      const it = items.find((x) => x.id === p.id);
      if (!it) return [];
      return [{ ...baseModel(it), offset: placePoint(p.placement, p.anchor), yaw: p.placement.yaw, showDimensions: false, appearance: it.content.appearance }];
    });
  } else if (modelArr === 'tipToTip' && pair) {
    const a = items.find((x) => x.id === pair[0])!;
    const b = items.find((x) => x.id === pair[1])!;
    const tipX = (it: Item) => {
      const tp = tipPosition(it.data.meshes!.profile.spec);
      const e = uniformPose ? 0 : it.data.model!.elevationRad;
      return tp[0] * Math.cos(e) - tp[1] * Math.sin(e);
    };
    const [, pb] = tipToTip(tipX(a), tipX(b), 6);
    tipLabels = [
      { key: a.id, alias: a.alias, x: tipX(a) / 2 },
      { key: b.id, alias: b.alias, x: pb.x - tipX(b) / 2 },
    ];
    viewerModels = [
      { ...baseModel(a), compactLabels: true },
      { ...baseModel(b), offset: [pb.x, 0, pb.z], yaw: pb.yaw, compactLabels: true },
    ];
  } else {
    viewerModels = items.map((it, i) => ({
      ...baseModel(it),
      offset: mode === 'overlay' ? [0, 0, 0] : view === 'top' ? [0, 0, i * spacing] : [0, -i * spacing, 0],
      ...(mode === 'overlay' ? { tint: it.color, opacity: 0.5, showDimensions: it.id === baselineId } : { compactLabels: true }),
    }));
  }
  if (hand && scene === 'models') {
    viewerModels = viewerModels.map((m) => ({ ...m, handBands: { breadthMm: hand.breadthMm.mean, color: sel.hands === 'female' ? '#d9467a' : '#2f6fd6', format: handFormat } }));
  }

  const refBaseY = scene === 'people' ? -80 : mode === 'overlay' || modelArr === 'tipToTip' ? -spacing : -items.length * spacing;
  const placedRefs: PlacedReference[] = useMemo(() => {
    const objs = refs.map((id) => referenceList.find((r) => r.id === id)).filter((o) => o !== undefined);
    const layout = defaultReferenceLayout(objs, refBaseY - 10);
    return objs.map((obj, i) => ({
      obj,
      position: refPos[obj.id] ?? layout[i]!,
      onMove: (p: [number, number, number]) => setRefPos((x) => ({ ...x, [obj.id]: p })),
    }));
  }, [refs, refBaseY, referenceList, refPos]);

  const nameLabels =
    scene === 'people' ? (
      <PeopleBodies persons={people.persons} items={items} unit={unit} />
    ) : modelArr === 'tipToTip' && pair ? (
      <>
        {tipLabels.map((l) => (
          <Label key={l.key} position={[l.x, -spacing * 0.6, 0]}>
            <div className="dim-label">{l.alias}</div>
          </Label>
        ))}
      </>
    ) : mode === 'sideBySide' ? (
      <>
        {items.map((it, i) => (
          <Label key={it.id} position={view === 'top' ? [-22, 0, i * spacing] : [-22, -i * spacing, 0]}>
            <div className="dim-label">{it.alias}</div>
          </Label>
        ))}
      </>
    ) : null;

  const exportCsv = () => {
    const header = [tc.csvExport.metric, tc.csvExport.unit, ...items.flatMap((i) => [i.alias, `Δ ${i.alias}`, `Δ% ${i.alias}`])];
    const rows = diffs.map((r) => [
      r.label,
      r.unit === 'mm' ? 'mm' : r.unit === 'mm3' ? 'mm³' : tc.csvExport.ratio,
      ...r.cells.flatMap((c) => [c.value?.toFixed(3) ?? '', c.diffAbs?.toFixed(3) ?? '', c.diffPct === null ? '' : (c.diffPct * 100).toFixed(2)]),
    ]);
    const csv = [header, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\n');
    downloadText(`${tc.csvExport.fileName}-${new Date().toISOString().slice(0, 10)}.csv`, '﻿' + csv, 'text/csv');
  };

  const overlayTooMany = mode === 'overlay' && items.length > OVERLAY_SAFE_COUNT;
  // Fotorealistische Vorlage: nur für die passende Variante (beschnitten/unbeschnitten) und ohne Einfärbung
  const templateVariant = template?.asset.manifest.variant;
  const notTemplated =
    template && templateVariant && mode !== 'overlay'
      ? items.filter((i) => (i.data.meshes!.profile.model.circumcised ? 'circumcised' : 'uncircumcised') !== templateVariant).map((i) => i.alias)
      : [];

  return (
    <>
      <PageHeader title={tc.title} subtitle={tc.subtitle}>
        <button type="button" className="btn hide-mobile" onClick={exportCsv} disabled={items.length === 0}>
          <FileDown size={15} /> {tc.csv}
        </button>
        <button type="button" className="btn hide-mobile" onClick={() => setPrintOpen(true)} disabled={items.length === 0}>
          <Download size={15} /> {tc.svgPrint}
        </button>
      </PageHeader>
      <div className="page">
        <div className="compare-layout">
          <aside className="card" aria-label={tc.selection}>
            <div className="card-head">
              <h2>{tc.models}</h2>
              <span className="spacer" />
              <span className="small faint">{tc.maxModels}</span>
            </div>
            <div className="card-body">
              <label className="check-row">
                <input type="checkbox" checked={sel.includeDraft} onChange={(e) => sel.setIncludeDraft(e.target.checked)} />
                <span>{tc.currentDraft}</span>
              </label>
              {(profiles ?? []).map((p) => (
                <label key={p.id} className="check-row">
                  <input type="checkbox" checked={sel.ids.includes(p.id)} onChange={() => sel.toggle(p.id)} />
                  <span>{p.alias}</span>
                  <ProvenanceBadge provenance={p.provenance} />
                </label>
              ))}
              {profiles && profiles.length === 0 && <p className="small muted">{tc.noProfiles}</p>}
              <details className="examples-select" data-testid="compare-examples" open={sel.ids.some(isExampleId)}>
                <summary className="small">{tc.examples}</summary>
                {EXAMPLE_PEOPLE.map((e) => (
                  <label key={e.id} className="check-row">
                    <input type="checkbox" checked={sel.ids.includes(e.id)} onChange={() => sel.toggle(e.id)} />
                    <span>{exampleAlias(e, locale)}</span>
                  </label>
                ))}
              </details>
              <hr className="divider" />
              <div className="field">
                <span className="field-label">{tc.scene}</span>
                <Segmented<CompareScene>
                  label={tc.sceneAria}
                  full
                  value={scene}
                  onChange={(v) => {
                    sel.setView({ scene: v });
                    setView(v === 'people' ? (peopleArr === 'sideBySide' ? 'front' : 'side') : 'side');
                  }}
                  options={[
                    { value: 'models', label: tc.sceneModels },
                    { value: 'people', label: tc.scenePeople },
                  ]}
                />
              </div>
              <div className="field">
                <span className="field-label">{tc.arrangement}</span>
                {scene === 'models' ? (
                  <select className="select input" aria-label={tc.arrangementAria} data-testid="arrangement" value={modelArr} onChange={(e) => sel.setView({ modelArrangement: e.target.value as ModelArrangement })}>
                    <option value="sideBySide">{tc.stacked}</option>
                    <option value="overlay">{tc.overlay}</option>
                    <option value="tipToTip">{tc.tipToTip}</option>
                  </select>
                ) : (
                  <select
                    className="select input"
                    aria-label={tc.arrangementAria}
                    data-testid="arrangement"
                    value={peopleArr}
                    onChange={(e) => {
                      const v = e.target.value as PersonArrangement;
                      sel.setView({ peopleArrangement: v });
                      setView(v === 'sideBySide' ? 'front' : 'side');
                    }}
                  >
                    <option value="sideBySide">{tc.peopleSideBySide}</option>
                    <option value="backToBack">{tc.backToBack}</option>
                    <option value="facing">{tc.facing}</option>
                  </select>
                )}
              </div>
              <Switch label={tc.uniformPose} checked={uniformPose} onChange={setUniformPose} />
              <div className="field">
                <label className="field-label" htmlFor="baseline">
                  {tc.baseline}
                </label>
                <select id="baseline" className="select input" value={baselineId} onChange={(e) => setBaseline(e.target.value)}>
                  {items.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.alias}
                    </option>
                  ))}
                </select>
              </div>
              {pairMode && items.length > 1 && (
                <div className="field">
                  <label className="field-label" htmlFor="partner">
                    {tc.partner}
                  </label>
                  <select id="partner" className="select input" value={partnerId ?? ''} onChange={(e) => sel.setView({ partnerId: e.target.value })}>
                    {items
                      .filter((i) => i.id !== baselineId)
                      .map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.alias}
                        </option>
                      ))}
                  </select>
                  <span className="small muted">{tc.pairHint}</span>
                </div>
              )}
              {scene === 'models' && (
                <div className="field">
                  <span className="field-label">{tc.hands}</span>
                  <Segmented
                    label={tc.handsAria}
                    full
                    value={sel.hands}
                    onChange={(v) => sel.setView({ hands: v })}
                    options={[
                      { value: 'off', label: tc.handsOff },
                      { value: 'female', label: tc.handsFemale },
                      { value: 'male', label: tc.handsMale },
                    ]}
                  />
                </div>
              )}
              <ReferencePicker selected={refs} onChange={setRefs} onReset={() => setRefPos({})} />
              <hr className="divider" />
              <div className="field">
                <label className="field-label" htmlFor="cmp-name">
                  {tc.saveComparison}
                </label>
                <div className="row" style={{ flexWrap: 'nowrap' }}>
                  <input id="cmp-name" className="input" placeholder={t.common.name} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
                  <button
                    type="button"
                    className="btn btn-icon"
                    aria-label={tc.saveComparison}
                    disabled={!name.trim() || sel.ids.length === 0}
                    title={sel.ids.length === 0 ? tc.saveOnlyStored : t.common.save}
                    onClick={async () => {
                      await saveComparison({
                        name: name.trim(),
                        profileIds: sel.ids,
                        ...(baselineId !== DRAFT_ID ? { baselineProfileId: baselineId } : {}),
                        cameraMode: view,
                        displayMode: mode,
                        referenceObjectIds: refs,
                      });
                      setName('');
                      toast.success(tc.saved);
                    }}
                  >
                    <Save size={15} />
                  </button>
                </div>
              </div>
              {(saved ?? []).length > 0 && (
                <ul className="saved-list">
                  {(saved ?? []).map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => {
                          sel.set(c.profileIds);
                          sel.setIncludeDraft(false);
                          sel.setView({ scene: 'models', modelArrangement: c.displayMode });
                          setView(c.cameraMode);
                          setRefs(c.referenceObjectIds);
                          if (c.baselineProfileId) setBaseline(c.baselineProfileId);
                        }}
                      >
                        {c.name}
                      </button>
                      <span className="small faint">{tc.modelCount(c.profileIds.length)}</span>
                      <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={tc.deleteNamed(c.name)} onClick={() => deleteComparison(c.id)}>
                        <Trash2 size={13} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </aside>

          <div className="stack" style={{ minWidth: 0 }}>
            <ViewerPanel
              models={viewerModels}
              references={placedRefs}
              view={view}
              onViewChange={setView}
              ariaLabel={tc.viewerAria(items.length)}
              extra={nameLabels}
              {...(scene === 'people' && people.bounds ? { extraBounds: people.bounds } : {})}
              height="min(64dvh, 640px)"
              fallback={<p className="muted">{tc.fallback}</p>}
            />
            {peopleLoading && <p className="small muted">{tc.loadingBodies}</p>}
            {template && mode === 'overlay' && <p className="small muted">{tc.templateOverlayNote}</p>}
            {notTemplated.length > 0 && (
              <p className="small muted" data-testid="template-variant-note">
                {tc.templateVariantNote(notTemplated.join(', '))}
              </p>
            )}
            {scene === 'people' && people.persons.length > 1 && (
              <div className="card" data-testid="reach-card">
                <div className="card-head">
                  <h2>{tc.reachTitle}</h2>
                </div>
                <div className="card-body">
                  <p className="small muted">{tc.reachIntro}</p>
                  <ReachList persons={people.persons} unit={unit} baselineId={baselineId} />
                </div>
              </div>
            )}
            {scene === 'models' && hand && (
              <div className="card" data-testid="hands-card">
                <div className="card-head">
                  <h2>{tc.hands}</h2>
                </div>
                <div className="card-body">
                  <ul className="reach-list">
                    {items.map((it) => {
                      const c = handCount(it.metrics.visibleArcLengthMm, hand.breadthMm.mean);
                      return <li key={it.id}>{tc.handsCount(it.alias, handFormat(c.hands), c.full, formatLength(c.remainderMm, unit))}</li>;
                    })}
                  </ul>
                  <p className="small muted">{tc.handsSource(handLabel(hand.id, locale), formatLength(hand.breadthMm.mean, unit), hand.sampleSize.toLocaleString(LOCALE_TAG[locale]))}</p>
                </div>
              </div>
            )}
            {overlayTooMany && (
              <div className="callout warning">
                <AlertTriangle size={16} />
                <span className="small">{tc.overlayTooMany(OVERLAY_SAFE_COUNT)}</span>
              </div>
            )}
            <div className="card">
              <div className="card-head">
                <h2>{tc.differences}</h2>
                <span className="spacer" />
                <div className="legend" aria-label={tc.legend}>
                  {items.map((i) => (
                    <span key={i.id} className="legend-item">
                      <span className="legend-swatch" style={{ background: i.color }} aria-hidden />
                      {i.alias}
                      {i.id === baselineId && <span className="badge">{tc.baseBadge}</span>}
                    </span>
                  ))}
                </div>
              </div>
              <div className="card-body">
                {items.length === 0 ? (
                  <p className="muted">{tc.selectAtLeastOne}</p>
                ) : (
                  <div className="table-wrap">
                    <table className="table" data-testid="diff-table">
                      <thead>
                        <tr>
                          <th>{tc.metric}</th>
                          {items.map((i) => (
                            <th key={i.id} className="num">
                              {i.alias}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {diffs.map((r) => (
                          <tr key={r.key}>
                            <td>
                              {r.label}
                              {r.basis === 'model' && r.unit === 'mm3' && <span className="badge info" style={{ marginLeft: 6 }}>{tc.estimate}</span>}
                            </td>
                            {r.cells.map((c) => (
                              <td key={c.id} className="num">
                                <div>{fmtValue(r, c.value, unitSystem)}</div>
                                {c.id !== baselineId && c.diffAbs !== null && (
                                  <div className="small muted">
                                    {fmtValue(r, c.diffAbs, unitSystem, true)}
                                    {c.diffPct !== null && ` (${fmtPct(c.diffPct)})`}
                                  </div>
                                )}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {warnings.length > 0 && (
                  <div className="callout warning" data-testid="protocol-warnings">
                    <AlertTriangle size={16} />
                    <div className="small">
                      <strong>{tc.protocolsDiffer}</strong>
                      {tc.protocolsDifferRest}
                      <ul style={{ margin: '4px 0 0', paddingLeft: 16 }}>
                        {warnings.map((w) => (
                          <li key={w.id}>
                            {items.find((i) => i.id === w.id)?.alias}: {w.differences.map((d) => d.message).join('; ')}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
                <p className="small faint">{tc.footnote(unit)}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
      {items.length > 0 && (
        <PrintDialog open={printOpen} onClose={() => setPrintOpen(false)} items={items.map((i) => ({ alias: i.alias, meshes: i.data.meshes!, metrics: i.metrics }))} unit={unit} />
      )}
    </>
  );
}
