'use client';
import { AlertTriangle, BookOpen, ExternalLink, FlaskConical, Info, ShieldAlert } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { DATASETS, SOURCES, type DatasetMeasure, type ReferenceDataset } from '@/domain/statistics/datasets';
import { pearson, summarize, type Summary } from '@/domain/statistics/descriptive';
import { collectionStatistics, datasetsFor, formatFraction, nomogram, placement, valueForMeasure, type CompatibilityResult } from '@/domain/statistics/reference';
import { simulatePopulation } from '@/domain/statistics/synthetic';
import { formatLength, formatNumber, formatPercent, lengthUnitFor, type LengthUnit } from '@/domain/units';
import { PageHeader } from '@/components/shell/PageHeader';
import { NumberField } from '@/components/ui/NumberField';
import { Segmented } from '@/components/ui/Segmented';
import { ProvenanceBadge } from '@/components/ui/ProvenanceBadge';
import { ChartFrame, DensityChart, Histogram, Scatter } from '@/components/charts/charts';
import { CIRC_POS_LABEL, STATE_LABEL } from '@/components/model/labels';
import { useEditor } from '@/state/editor';
import { useSettings } from '@/state/settings';
import { listProfiles } from '@/storage/profiles';

const COMPAT = {
  compatible: { label: 'vergleichbar', cls: 'success' },
  uncertain: { label: 'eingeschränkt vergleichbar', cls: 'warning' },
  incompatible: { label: 'nicht vergleichbar', cls: 'danger' },
} as const;

function DatasetCard({ d, unit }: { d: ReferenceDataset; unit: LengthUnit }) {
  const src = SOURCES[d.source];
  return (
    <article className="dataset">
      <header>
        <strong>{d.label}</strong>
        <span className={`badge ${d.verification === 'primary-fulltext' ? 'success' : 'warning'}`}>
          {d.verification === 'primary-fulltext' ? 'Volltext geprüft' : 'Sekundärquelle'}
        </span>
      </header>
      <dl className="kv small">
        <dt>Mittelwert ± SD</dt>
        <dd>
          {formatLength(d.distribution.meanMm, unit, { decimals: unit === 'in' ? 2 : 2 })} ± {formatLength(d.distribution.sdMm, unit, { decimals: 2 })}
        </dd>
        <dt>Stichprobe</dt>
        <dd>n = {d.sampleSize.toLocaleString('de-DE')}</dd>
        <dt>Messung durch</dt>
        <dd>{d.protocol.measuredBy === 'clinician' ? 'Fachpersonal' : 'Selbstmessung'}</dd>
      </dl>
      {d.sampleSizeNote && <p className="small faint">{d.sampleSizeNote}</p>}
      <p className="small muted">{d.protocol.description}</p>
      <details className="small">
        <summary>Population & Limitationen</summary>
        <p className="muted">{d.population}</p>
        <ul>
          {d.limitations.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        <p className="faint">Verteilung: {d.distribution.assumption}.</p>
      </details>
      <p className="small faint cite">
        {src.shortCitation} ·{' '}
        <a href={src.url} target="_blank" rel="noopener noreferrer">
          PubMed <ExternalLink size={11} />
        </a>
      </p>
    </article>
  );
}

function PlacementBlock({ result, valueMm, unit }: { result: CompatibilityResult; valueMm: number | undefined; unit: LengthUnit }) {
  const d = result.dataset;
  const c = COMPAT[result.compatibility];
  const usable = result.compatibility !== 'incompatible' && valueMm !== undefined;
  const pl = usable ? placement(valueMm, d) : null;
  return (
    <div className="placement">
      <div className="row">
        <strong>{d.label}</strong>
        <span className="small faint">{SOURCES[d.source].shortCitation}</span>
        <span className="spacer" />
        <span className={`badge ${c.cls}`}>{c.label}</span>
      </div>
      {result.reasons.length > 0 && (
        <ul className="small muted reasons">
          {result.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
      {usable && pl ? (
        <>
          <ChartFrame title="Modellverteilung aus Mittelwert ± SD" subtitle={`Normalverteilungsannahme · n = ${d.sampleSize.toLocaleString('de-DE')} · Achse in ${unit}`}>
            <DensityChart meanMm={d.distribution.meanMm} sdMm={d.distribution.sdMm} valueMm={valueMm} unit={unit} label={`Verteilung ${d.label} mit Markierung des eingegebenen Werts`} />
          </ChartFrame>
          <dl className="kv">
            <dt>Dein Wert</dt>
            <dd>{formatLength(valueMm!, unit)}</dd>
            <dt>Anteil der Referenzpopulation mit kleinerem Wert</dt>
            <dd data-testid={`fraction-${d.id}`}>{formatFraction(pl.fractionBelow)}</dd>
            <dt>Abstand zum Mittelwert</dt>
            <dd>
              {formatLength(valueMm! - d.distribution.meanMm, unit)} ({formatNumber(pl.z, 2)} SD)
            </dd>
          </dl>
          {pl.inTail && (
            <p className="field-msg warning">
              <AlertTriangle size={14} /> Wert liegt am Rand der Verteilung – hier ist die Normalverteilungsannahme besonders unsicher.
            </p>
          )}
        </>
      ) : (
        <p className="small muted">
          {valueMm === undefined ? 'Kein Wert für diese Messgröße eingegeben.' : 'Keine Einordnung: Messprotokoll passt nicht zur Referenz.'}
        </p>
      )}
    </div>
  );
}

/** Zellen einer Kennzahlenzeile (wird in eine bestehende <tr> eingesetzt). */
function SummaryCells({ s, unit, ratio }: { s: Summary; unit: LengthUnit; ratio?: boolean }) {
  const f = (v: number) => (ratio ? formatPercent(v, 2) : formatLength(v, unit));
  return (
    <>
      <td className="num">{s.n}</td>
      <td className="num">{f(s.mean)}</td>
      <td className="num">{f(s.median)}</td>
      <td className="num">{Number.isNaN(s.sd) ? '–' : f(s.sd)}</td>
      <td className="num">{f(s.p5)}</td>
      <td className="num">{f(s.p95)}</td>
      <td className="num">
        {f(s.min)} – {f(s.max)}
      </td>
    </>
  );
}

export function StatisticsPage() {
  const content = useEditor((s) => s.content);
  const alias = useEditor((s) => s.alias);
  const unit = lengthUnitFor(useSettings((s) => s.unitSystem));
  const profiles = useLiveQuery(() => listProfiles(), []);
  const [measure, setMeasure] = useState<DatasetMeasure>('length');
  const [simState, setSimState] = useState<'erect' | 'flaccid' | 'stretched'>('erect');
  const [size, setSize] = useState(5000);
  const [seed, setSeed] = useState(20261208);
  const [rho, setRho] = useState(0);

  const proto = content.measurementProtocol;
  const results = useMemo(() => datasetsFor(measure, proto, content.shape.curvatureDeg), [measure, proto, content.shape.curvatureDeg]);
  const value = valueForMeasure(content, measure);
  const groups = useMemo(() => collectionStatistics(profiles ?? []), [profiles]);

  const simIds =
    simState === 'erect'
      ? ['veale2015-erect-length', 'veale2015-erect-circumference']
      : simState === 'flaccid'
        ? ['veale2015-flaccid-length', 'veale2015-flaccid-circumference']
        : ['veale2015-stretched-length', 'veale2015-flaccid-circumference'];
  const pop = useMemo(
    () => simulatePopulation({ lengthDatasetId: simIds[0]!, circumferenceDatasetId: simIds[1]!, size, seed, correlation: rho }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [simState, size, seed, rho],
  );
  const L = useMemo(() => pop.map((p) => p.lengthMm), [pop]);
  const C = useMemo(() => pop.map((p) => p.circumferenceMm), [pop]);
  const sL = useMemo(() => summarize(L), [L]);
  const sC = useMemo(() => summarize(C), [C]);
  const r = useMemo(() => pearson(L, C), [L, C]);
  const scatterPts = useMemo(() => pop.slice(0, 1500).map((p) => [p.lengthMm, p.circumferenceMm] as [number, number]), [pop]);
  const curLen = content.measurements.lengthMm;
  const curCirc = valueForMeasure(content, 'circumference');
  const sameState = proto.state === simState;
  const joint = sameState && curCirc !== undefined ? pop.filter((p) => p.lengthMm < curLen && p.circumferenceMm < curCirc).length / pop.length : null;

  return (
    <>
      <PageHeader title="Statistics Lab" subtitle="Belegte Referenzdaten, eigene Sammlung und klar gekennzeichnete Simulationen" />
      <div className="page">
        <div className="callout">
          <ShieldAlert size={16} />
          <div className="small">
            Statistik beschreibt nur Verteilungen in bestimmten Stichproben. Sie ist <strong>keine</strong> medizinische Bewertung und keine
            Aussage über Normalität, Attraktivität oder den Wert eines Menschen. Klinische Messungen, Selbstauskünfte und Simulationen werden
            getrennt ausgewiesen.
          </div>
        </div>

        <section className="card" aria-labelledby="st-place">
          <div className="card-head">
            <h2 id="st-place">Einordnung des aktuellen Modells</h2>
            <span className="spacer" />
            <Segmented
              label="Messgröße"
              value={measure}
              onChange={setMeasure}
              options={[
                { value: 'length', label: 'Länge' },
                { value: 'circumference', label: 'Umfang' },
              ]}
            />
          </div>
          <div className="card-body">
            <p className="small muted">
              „{alias}“ · <ProvenanceBadge provenance={content.provenance} /> · Protokoll: {STATE_LABEL[proto.state]}
              {measure === 'circumference' && <> · Umfang {CIRC_POS_LABEL[proto.primaryCircumference]}</>}. Es werden nur eingegebene Werte
              verwendet, keine Modellannahmen.
            </p>
            <div className="placements">
              {results
                .filter((res) => res.dataset.protocol.state === proto.state)
                .map((res) => (
                  <PlacementBlock key={res.dataset.id} result={res} valueMm={value} unit={unit} />
                ))}
            </div>
            {results.some((res) => res.dataset.protocol.state !== proto.state) && (
              <p className="small faint">
                Nicht vergleichbar (anderer Zustand):{' '}
                {results
                  .filter((res) => res.dataset.protocol.state !== proto.state)
                  .map((res) => `${res.dataset.label} – ${SOURCES[res.dataset.source].shortCitation}`)
                  .join(' · ')}
              </p>
            )}
          </div>
        </section>

        <section className="card" aria-labelledby="st-ref">
          <div className="card-head">
            <BookOpen size={14} />
            <h2 id="st-ref">Referenzdatensätze</h2>
          </div>
          <div className="card-body">
            <div className="datasets">
              {DATASETS.map((d) => (
                <DatasetCard key={d.id} d={d} unit={unit} />
              ))}
            </div>
            <details>
              <summary className="small">Tabellenansicht: Perzentile (Normalverteilungsmodell)</summary>
              <div className="table-wrap" style={{ marginTop: 8 }}>
                <table className="table" data-testid="nomogram-table">
                  <thead>
                    <tr>
                      <th>Datensatz</th>
                      {['2,5 %', '5 %', '25 %', '50 %', '75 %', '95 %', '97,5 %'].map((p) => (
                        <th key={p} className="num">
                          P {p}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {DATASETS.map((d) => (
                      <tr key={d.id}>
                        <td>{d.label}</td>
                        {nomogram(d).map((n) => (
                          <td key={n.p} className="num">
                            {formatLength(n.valueMm, unit)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
            <div className="sources small">
              <strong>Quellen</strong>
              <ul>
                {Object.values(SOURCES).map((src) => (
                  <li key={src.id}>
                    {src.citation} {src.doi && <>DOI {src.doi}. </>}
                    <a href={src.url} target="_blank" rel="noopener noreferrer">
                      PubMed {src.pmid}
                    </a>
                    <span className="faint"> – {src.verificationNote}</span>
                  </li>
                ))}
              </ul>
            </div>
            <p className="small faint">
              Korrelationen: Veale et al. berichten schwache bis moderate Zusammenhänge zwischen gestreckter/erigierter Länge und Körpergröße
              (r = 0,2–0,6), mit anderen Körpermaßen inkonsistent oder schwach. Eine Korrelation zwischen Länge und Umfang ist in den
              hinterlegten Quellen nicht belegt.
            </p>
          </div>
        </section>

        <section className="card" aria-labelledby="st-own">
          <div className="card-head">
            <h2 id="st-own">Eigene Sammlung (deskriptiv)</h2>
          </div>
          <div className="card-body">
            {groups.length === 0 ? (
              <p className="small muted">Noch keine gespeicherten Profile.</p>
            ) : (
              groups.map((g) => (
                <div key={`${g.provenance}${g.state}`} className="stack" style={{ gap: 6 }}>
                  <div className="row">
                    <ProvenanceBadge provenance={g.provenance} />
                    <strong className="small">{STATE_LABEL[g.state]}</strong>
                    <span className="small faint">n = {g.n}</span>
                    {g.mixedProtocols && (
                      <span className="badge warning" title="Unterschiedliche Längenbezüge in dieser Gruppe">
                        gemischte Protokolle
                      </span>
                    )}
                  </div>
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Größe</th>
                          <th className="num">n</th>
                          <th className="num">Mittelwert</th>
                          <th className="num">Median</th>
                          <th className="num">SD</th>
                          <th className="num">P5</th>
                          <th className="num">P95</th>
                          <th className="num">Spannweite</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td>Länge</td>
                          <SummaryCells s={g.length} unit={unit} />
                        </tr>
                        {g.circumference && (
                          <tr>
                            <td>Umfang (primär)</td>
                            <SummaryCells s={g.circumference} unit={unit} />
                          </tr>
                        )}
                        {g.heightRatio && (
                          <tr>
                            <td>Länge / Körpergröße</td>
                            <SummaryCells s={g.heightRatio} unit={unit} ratio />
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))
            )}
            <p className="small faint">Kleine Sammlungen sind nicht repräsentativ. Herkunftsgruppen werden nie gemischt.</p>
          </div>
        </section>

        <section className="card" aria-labelledby="st-sim">
          <div className="card-head">
            <FlaskConical size={14} />
            <h2 id="st-sim">Population Simulator</h2>
            <span className="badge info">Simulation</span>
          </div>
          <div className="card-body">
            <div className="callout info">
              <Info size={16} />
              <div className="small">
                Synthetische Population aus den klinischen Mittelwerten und Standardabweichungen (Veale et al. 2015) unter
                Normalverteilungsannahme. Der Zufallsgenerator ist deterministisch (Seed), Ergebnisse sind reproduzierbar. Die{' '}
                <strong>Korrelation Länge/Umfang ist eine frei gewählte Annahme</strong> (in den Quellen nicht belegt). Werte ≤ 0 werden
                verworfen.
              </div>
            </div>
            <div className="sim-controls">
              <div className="field">
                <span className="field-label">Zustand</span>
                <Segmented
                  label="Zustand der Simulation"
                  full
                  value={simState}
                  onChange={setSimState}
                  options={[
                    { value: 'erect', label: 'erigiert' },
                    { value: 'flaccid', label: 'schlaff' },
                    { value: 'stretched', label: 'gestreckt' },
                  ]}
                />
              </div>
              <NumberField label="Größe der Population" value={size} min={100} max={20000} step={100} decimals={0} onChange={(v) => v !== undefined && setSize(Math.round(Math.min(20000, Math.max(100, v))))} />
              <NumberField label="Seed" value={seed} min={1} max={99999999} step={1} decimals={0} slider={false} onChange={(v) => v !== undefined && setSeed(Math.round(v))} />
              <NumberField label="Korrelation (Annahme)" value={rho} min={-0.9} max={0.9} step={0.05} decimals={2} onChange={(v) => v !== undefined && setRho(Math.max(-0.95, Math.min(0.95, v)))} />
            </div>
            <div className="sim-grid">
              <ChartFrame title="Länge" subtitle={`n = ${pop.length.toLocaleString('de-DE')} · Seed ${seed} · Achse in ${unit}`} simulated>
                <Histogram values={L} binWidthMm={unit === 'in' ? 6.35 : 5} unit={unit} {...(sameState ? { highlightMm: curLen } : {})} label="Histogramm der simulierten Längen" />
              </ChartFrame>
              <ChartFrame title="Umfang" subtitle={`n = ${pop.length.toLocaleString('de-DE')} · Seed ${seed} · Achse in ${unit}`} simulated>
                <Histogram values={C} binWidthMm={unit === 'in' ? 6.35 : 5} unit={unit} {...(sameState && curCirc !== undefined ? { highlightMm: curCirc } : {})} label="Histogramm der simulierten Umfänge" />
              </ChartFrame>
            </div>
            <ChartFrame title="Länge × Umfang" subtitle={`erste 1.500 Fälle · ρ = ${formatNumber(rho, 2)} (Annahme) · x: Länge, y: Umfang in ${unit}`} simulated>
              <Scatter points={scatterPts} unit={unit} {...(sameState && curCirc !== undefined ? { highlight: [curLen, curCirc] as [number, number] } : {})} label="Streudiagramm Länge gegen Umfang der simulierten Population" />
            </ChartFrame>
            <div className="table-wrap">
              <table className="table" data-testid="sim-summary">
                <thead>
                  <tr>
                    <th>Simuliert</th>
                    <th className="num">n</th>
                    <th className="num">Mittelwert</th>
                    <th className="num">Median</th>
                    <th className="num">SD</th>
                    <th className="num">P5</th>
                    <th className="num">P95</th>
                    <th className="num">Spannweite</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Länge</td>
                    <SummaryCells s={sL} unit={unit} />
                  </tr>
                  <tr>
                    <td>Umfang</td>
                    <SummaryCells s={sC} unit={unit} />
                  </tr>
                </tbody>
              </table>
            </div>
            <dl className="kv">
              <dt>Empirische Korrelation der Simulation</dt>
              <dd>r = {formatNumber(r, 3)}</dd>
              <dt>Simulierte Fälle mit kleinerer Länge und kleinerem Umfang als das aktuelle Modell</dt>
              <dd>{joint === null ? <span className="faint">nur bei gleichem Zustand und angegebenem Umfang</span> : formatFraction(joint)}</dd>
            </dl>
          </div>
        </section>
      </div>
    </>
  );
}
