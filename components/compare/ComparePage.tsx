'use client';
import { AlertTriangle, Download, FileDown, Save, Trash2 } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { computeDifferences, protocolWarnings, type CameraMode, type ComparisonItem, type DiffRow } from '@/domain/comparison/comparison';
import { REFERENCE_OBJECTS } from '@/domain/comparison/references';
import type { ProfileContent } from '@/domain/measurement/schema';
import { formatLength, formatNumber, formatPercent, formatVolume, lengthUnitFor, type UnitSystem } from '@/domain/units';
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
  const r = formatNumber(p * 100, 1);
  return /^-?0([.,]0+)?$/.test(r) ? '±0,0 %' : `${p > 0 ? '+' : ''}${r} %`;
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
      sources.push({ id: DRAFT_ID, alias: `${draftAlias} (Entwurf)`, content: draftContent });
    }
    for (const id of sel.ids) {
      const p = profiles?.find((x) => x.id === id);
      if (p) sources.push({ id: p.id, alias: p.alias, content: p });
    }
    return sources.slice(0, 8).flatMap((s, i) => {
      const data = computeModelData(s.content, 'low');
      if (!data.metrics || !data.meshes) return [];
      return [{ id: s.id, alias: s.alias, content: s.content, metrics: data.metrics, data, color: seriesColor(i, theme), provenance: s.content.provenance }];
    });
  }, [sel.ids, sel.includeDraft, profiles, draftContent, draftAlias, draftProfileId, theme]);

  const baselineId = items.some((i) => i.id === baseline) ? baseline : (items[0]?.id ?? '');
  const diffs = useMemo(() => computeDifferences(items, baselineId), [items, baselineId]);
  const warnings = useMemo(() => protocolWarnings(items, baselineId), [items, baselineId]);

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
    const objs = refs.map((id) => REFERENCE_OBJECTS.find((r) => r.id === id)).filter((o) => o !== undefined);
    const xs = objs.map((_, i) => objs.slice(0, i).reduce((sum, o) => sum + o.dimensionsMm[0]! + 20, 0));
    return objs.map((obj, i) => ({ obj, position: [xs[i]!, refBaseY - 10, 0] as [number, number, number] }));
  }, [refs, refBaseY]);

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
    const header = ['Kennzahl', 'Einheit', ...items.flatMap((i) => [i.alias, `Δ ${i.alias}`, `Δ% ${i.alias}`])];
    const rows = diffs.map((r) => [
      r.label,
      r.unit === 'mm' ? 'mm' : r.unit === 'mm3' ? 'mm³' : 'Verhältnis',
      ...r.cells.flatMap((c) => [c.value?.toFixed(3) ?? '', c.diffAbs?.toFixed(3) ?? '', c.diffPct === null ? '' : (c.diffPct * 100).toFixed(2)]),
    ]);
    const csv = [header, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\n');
    downloadText(`visu-vergleich-${new Date().toISOString().slice(0, 10)}.csv`, '﻿' + csv, 'text/csv');
  };

  const overlayTooMany = mode === 'overlay' && items.length > OVERLAY_SAFE_COUNT;

  return (
    <>
      <PageHeader title="Comparison Lab" subtitle="Modelle maßstabsgleich nebeneinander oder überlagert">
        <button type="button" className="btn hide-mobile" onClick={exportCsv} disabled={items.length === 0}>
          <FileDown size={15} /> CSV
        </button>
        <button type="button" className="btn hide-mobile" onClick={() => setPrintOpen(true)} disabled={items.length === 0}>
          <Download size={15} /> SVG/Druck
        </button>
      </PageHeader>
      <div className="page">
        <div className="compare-layout">
          <aside className="card" aria-label="Auswahl">
            <div className="card-head">
              <h2>Modelle</h2>
              <span className="spacer" />
              <span className="small faint">max. 8</span>
            </div>
            <div className="card-body">
              <label className="check-row">
                <input type="checkbox" checked={sel.includeDraft} onChange={(e) => sel.setIncludeDraft(e.target.checked)} />
                <span>Aktueller Studio-Entwurf</span>
              </label>
              {(profiles ?? []).map((p) => (
                <label key={p.id} className="check-row">
                  <input type="checkbox" checked={sel.ids.includes(p.id)} onChange={() => sel.toggle(p.id)} />
                  <span>{p.alias}</span>
                  <ProvenanceBadge provenance={p.provenance} />
                </label>
              ))}
              {profiles && profiles.length === 0 && <p className="small muted">Speichere Profile im Studio, um sie hier zu vergleichen.</p>}
              <hr className="divider" />
              <div className="field">
                <span className="field-label">Darstellung</span>
                <Segmented
                  label="Vergleichsdarstellung"
                  full
                  value={mode}
                  onChange={setMode}
                  options={[
                    { value: 'sideBySide', label: 'Nebeneinander' },
                    { value: 'overlay', label: 'Überlagert' },
                  ]}
                />
              </div>
              <Switch label="Einheitliche Pose (horizontal)" checked={uniformPose} onChange={setUniformPose} />
              <div className="field">
                <label className="field-label" htmlFor="baseline">
                  Basis für Differenzen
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
                <legend className="field-label">Referenzobjekte (genormte Maße)</legend>
                {REFERENCE_OBJECTS.map((r) => (
                  <label key={r.id} className="check-row" title={r.source}>
                    <input type="checkbox" checked={refs.includes(r.id)} onChange={() => setRefs((x) => (x.includes(r.id) ? x.filter((y) => y !== r.id) : [...x, r.id]))} />
                    <span>{r.label}</span>
                  </label>
                ))}
              </fieldset>
              <hr className="divider" />
              <div className="field">
                <label className="field-label" htmlFor="cmp-name">
                  Vergleich speichern
                </label>
                <div className="row" style={{ flexWrap: 'nowrap' }}>
                  <input id="cmp-name" className="input" placeholder="Name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
                  <button
                    type="button"
                    className="btn btn-icon"
                    aria-label="Vergleich speichern"
                    disabled={!name.trim() || sel.ids.length === 0}
                    title={sel.ids.length === 0 ? 'Nur gespeicherte Profile können Teil eines gespeicherten Vergleichs sein' : 'Speichern'}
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
                      toast.success('Vergleich gespeichert.');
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
                      <span className="small faint">{c.profileIds.length} Modelle</span>
                      <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`${c.name} löschen`} onClick={() => deleteComparison(c.id)}>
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
              ariaLabel={`Vergleich von ${items.length} Modellen`}
              extra={nameLabels}
              height="min(64dvh, 640px)"
              fallback={<p className="muted">Siehe Tabelle unten.</p>}
            />
            {overlayTooMany && (
              <div className="callout warning">
                <AlertTriangle size={16} />
                <span className="small">Mehr als {OVERLAY_SAFE_COUNT} überlagerte Modelle sind farblich schwer zu unterscheiden – nutze die Legende oder „Nebeneinander“.</span>
              </div>
            )}
            <div className="card">
              <div className="card-head">
                <h2>Differenzen</h2>
                <span className="spacer" />
                <div className="legend" aria-label="Legende">
                  {items.map((i) => (
                    <span key={i.id} className="legend-item">
                      <span className="legend-swatch" style={{ background: i.color }} aria-hidden />
                      {i.alias}
                      {i.id === baselineId && <span className="badge">Basis</span>}
                    </span>
                  ))}
                </div>
              </div>
              <div className="card-body">
                {items.length === 0 ? (
                  <p className="muted">Wähle mindestens ein Modell aus.</p>
                ) : (
                  <div className="table-wrap">
                    <table className="table" data-testid="diff-table">
                      <thead>
                        <tr>
                          <th>Kennzahl</th>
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
                              {r.basis === 'model' && r.unit === 'mm3' && <span className="badge info" style={{ marginLeft: 6 }}>Schätzung</span>}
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
                      <strong>Unterschiedliche Messprotokolle</strong> – Werte nicht direkt vergleichbar:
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
                <p className="small faint">
                  Alle Modelle werden im selben Maßstab und aus derselben Kamera gezeigt. Längenangaben „Eingabe“ entsprechen dem jeweiligen
                  Protokoll; „Bogen“ und „gerade Strecke“ beziehen sich auf den sichtbaren Teil des Modells. Einheit: {unit}.
                </p>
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
