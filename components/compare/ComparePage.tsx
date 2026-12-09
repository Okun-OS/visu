'use client';
import { AlertTriangle, Download, FileDown, Save, Trash2 } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { computeDifferences, protocolWarnings, type CameraMode, type ComparisonItem, type DiffRow } from '@/domain/comparison/comparison';
import { referenceObjects } from '@/domain/comparison/references';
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
import { useCompareSelection } from '@/state/compare';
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
  const unit = lengthUnitFor(unitSystem);
  const t = useT();
  const tc = t.compare;
  const locale = useLocale();
  const referenceList = referenceObjects(locale);
  const [view, setView] = useState<CameraMode>('side');
  const [mode, setMode] = useState<'sideBySide' | 'overlay'>('sideBySide');
  const [uniformPose, setUniformPose] = useState(true);
  const [refs, setRefs] = useState<string[]>([]);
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
  const viewerModels: ViewerModel[] = items.map((it, i) => ({
    key: it.id,
    meshes: it.data.meshes!,
    metrics: it.metrics,
    skin: it.content.appearance.skinTone,
    elevationRad: uniformPose ? 0 : it.data.model!.elevationRad,
    offset: mode === 'overlay' ? [0, 0, 0] : view === 'top' ? [0, 0, i * spacing] : [0, -i * spacing, 0],
    ...(mode === 'overlay' ? { tint: it.color, opacity: 0.5, showDimensions: it.id === baselineId } : { compactLabels: true }),
  }));

  const refBaseY = mode === 'overlay' ? -spacing : -items.length * spacing;
  const placedRefs: PlacedReference[] = useMemo(() => {
    const objs = refs.map((id) => referenceList.find((r) => r.id === id)).filter((o) => o !== undefined);
    const xs = objs.map((_, i) => objs.slice(0, i).reduce((sum, o) => sum + o.dimensionsMm[0]! + 20, 0));
    return objs.map((obj, i) => ({ obj, position: [xs[i]!, refBaseY - 10, 0] as [number, number, number] }));
  }, [refs, refBaseY, referenceList]);

  const nameLabels =
    mode === 'sideBySide' ? (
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
              <hr className="divider" />
              <div className="field">
                <span className="field-label">{tc.display}</span>
                <Segmented
                  label={tc.displayAria}
                  full
                  value={mode}
                  onChange={setMode}
                  options={[
                    { value: 'sideBySide', label: tc.sideBySide },
                    { value: 'overlay', label: tc.overlay },
                  ]}
                />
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
              <fieldset className="field refs">
                <legend className="field-label">{tc.references}</legend>
                {referenceList.map((r) => (
                  <label key={r.id} className="check-row" title={r.source}>
                    <input type="checkbox" checked={refs.includes(r.id)} onChange={() => setRefs((x) => (x.includes(r.id) ? x.filter((y) => y !== r.id) : [...x, r.id]))} />
                    <span>{r.label}</span>
                  </label>
                ))}
              </fieldset>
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
                          setMode(c.displayMode);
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
              height="min(64dvh, 640px)"
              fallback={<p className="muted">{tc.fallback}</p>}
            />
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
