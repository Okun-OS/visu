'use client';
import { AlertTriangle, BookOpen, ExternalLink, FlaskConical, Info, ShieldAlert } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { ANSUR_MALE_SOURCE, BODY_STATS } from '@/domain/statistics/anthropometry';
import { DATASETS, SOURCES, type DatasetMeasure, type ReferenceDataset } from '@/domain/statistics/datasets';
import { pearson, summarize, type Summary } from '@/domain/statistics/descriptive';
import {
  collectionStatistics,
  datasetsFor,
  formatFraction,
  NOMOGRAM_PERCENTILES,
  nomogram,
  placement,
  valueForMeasure,
  type CompatibilityResult,
} from '@/domain/statistics/reference';
import { simulatePopulation } from '@/domain/statistics/synthetic';
import { formatLength, formatNumber, formatPercent, lengthUnitFor, type LengthUnit } from '@/domain/units';
import { PageHeader } from '@/components/shell/PageHeader';
import { NumberField } from '@/components/ui/NumberField';
import { Segmented } from '@/components/ui/Segmented';
import { ProvenanceBadge } from '@/components/ui/ProvenanceBadge';
import { ChartFrame, DensityChart, Histogram, Scatter } from '@/components/charts/charts';
import { useLocale, useT, type Messages } from '@/i18n';
import { useEditor } from '@/state/editor';
import { useSettings } from '@/state/settings';
import { listProfiles } from '@/storage/profiles';
import { StatisticsDashboard } from './StatisticsDashboard';

const COMPAT_CLS = { compatible: 'success', uncertain: 'warning', incompatible: 'danger' } as const;

/** Ganzzahl mit Tausendertrennzeichen der gewählten Sprache (z. B. Stichprobengröße). */
const formatCount = (n: number) => formatNumber(n, 0);

/** Anzahl der im Streudiagramm gezeigten simulierten Fälle. */
const SCATTER_LIMIT = 1500;

function DatasetCard({ d, unit }: { d: ReferenceDataset; unit: LengthUnit }) {
  const t = useT().statistics;
  const locale = useLocale();
  const src = SOURCES[d.source];
  return (
    <article className="dataset">
      <header>
        <strong>{d.title[locale]}</strong>
        <span className={`badge ${d.verification === 'primary-fulltext' ? 'success' : 'warning'}`}>
          {d.verification === 'primary-fulltext' ? t.verifiedFullText : t.secondarySource}
        </span>
      </header>
      <dl className="kv small">
        <dt>{t.meanSd}</dt>
        <dd>
          {formatLength(d.distribution.meanMm, unit, { decimals: 2 })} ± {formatLength(d.distribution.sdMm, unit, { decimals: 2 })}
        </dd>
        <dt>{t.sample}</dt>
        <dd>n = {formatCount(d.sampleSize)}</dd>
        <dt>{t.measuredBy}</dt>
        <dd>{d.protocol.measuredBy === 'clinician' ? t.byClinician : t.bySelf}</dd>
      </dl>
      {d.sampleSizeNote && <p className="small faint">{d.sampleSizeNote[locale]}</p>}
      <p className="small muted">{d.protocol.description[locale]}</p>
      <details className="small">
        <summary>{t.populationLimitations}</summary>
        <p className="muted">{d.population[locale]}</p>
        <ul>
          {d.limitations.map((l) => (
            <li key={l.de}>{l[locale]}</li>
          ))}
        </ul>
        <p className="faint">{t.distribution(d.distribution.assumption[locale])}</p>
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
  const t = useT().statistics;
  const locale = useLocale();
  const d = result.dataset;
  const label = d.title[locale];
  const usable = result.compatibility !== 'incompatible' && valueMm !== undefined;
  const pl = usable ? placement(valueMm, d) : null;
  return (
    <div className="placement">
      <div className="row">
        <strong>{label}</strong>
        <span className="small faint">{SOURCES[d.source].shortCitation}</span>
        <span className="spacer" />
        <span className={`badge ${COMPAT_CLS[result.compatibility]}`}>{t.compat[result.compatibility]}</span>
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
          <ChartFrame title={t.densityTitle} subtitle={t.densitySubtitle(formatCount(d.sampleSize), unit)}>
            <DensityChart meanMm={d.distribution.meanMm} sdMm={d.distribution.sdMm} valueMm={valueMm} unit={unit} label={t.densityLabel(label)} />
          </ChartFrame>
          <dl className="kv">
            <dt>{t.yourValue}</dt>
            <dd>{formatLength(valueMm!, unit)}</dd>
            <dt>{t.fractionBelow}</dt>
            <dd data-testid={`fraction-${d.id}`}>{formatFraction(pl.fractionBelow, locale)}</dd>
            <dt>{t.distanceToMean}</dt>
            <dd>
              {formatLength(valueMm! - d.distribution.meanMm, unit)} ({formatNumber(pl.z, 2)} {t.table.sd})
            </dd>
          </dl>
          {pl.inTail && (
            <p className="field-msg warning">
              <AlertTriangle size={14} /> {t.inTail}
            </p>
          )}
        </>
      ) : (
        <p className="small muted">{valueMm === undefined ? t.noValue : t.noPlacement}</p>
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

/** Kopfzeile der Kennzahlentabellen (erste Spalte je nach Tabelle). */
function SummaryHead({ first, t }: { first: string; t: Messages['statistics'] }) {
  return (
    <thead>
      <tr>
        <th>{first}</th>
        <th className="num">n</th>
        <th className="num">{t.table.mean}</th>
        <th className="num">{t.table.median}</th>
        <th className="num">{t.table.sd}</th>
        <th className="num">{t.table.p5}</th>
        <th className="num">{t.table.p95}</th>
        <th className="num">{t.table.range}</th>
      </tr>
    </thead>
  );
}

/** Perzentil-Spaltenkopf, z. B. „2,5 %“ (de) bzw. „2.5%“ (en). */
const percentileHead = (p: number) => formatPercent(p, Number.isInteger(Math.round(p * 1000) / 10) ? 0 : 1);

export function StatisticsPage() {
  const T = useT();
  const t = T.statistics;
  const locale = useLocale();
  const content = useEditor((s) => s.content);
  const alias = useEditor((s) => s.alias);
  const unit = lengthUnitFor(useSettings((s) => s.unitSystem));
  const profiles = useLiveQuery(() => listProfiles(), []);
  const [measure, setMeasure] = useState<DatasetMeasure>('length');
  const [simState, setSimState] = useState<'erect' | 'flaccid' | 'stretched'>('erect');
  const [size, setSize] = useState(5000);
  const [seed, setSeed] = useState(20261208);
  const [rho, setRho] = useState(0);
  // Standardmäßig geöffnet: Quellen, Vergleichbarkeit und Simulation bleiben ohne Klick sichtbar (einklappbar).
  const [methodsOpen, setMethodsOpen] = useState(true);

  const proto = content.measurementProtocol;
  const results = useMemo(
    () => datasetsFor(measure, proto, content.shape.curvatureDeg, locale),
    [measure, proto, content.shape.curvatureDeg, locale],
  );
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
  const scatterPts = useMemo(() => pop.slice(0, SCATTER_LIMIT).map((p) => [p.lengthMm, p.circumferenceMm] as [number, number]), [pop]);
  const curLen = content.measurements.lengthMm;
  const curCirc = valueForMeasure(content, 'circumference');
  const sameState = proto.state === simState;
  const joint = sameState && curCirc !== undefined ? pop.filter((p) => p.lengthMm < curLen && p.circumferenceMm < curCirc).length / pop.length : null;

  return (
    <>
      <PageHeader title={t.title} subtitle={t.subtitle} />
      <div className="page">
        <div className="callout">
          <ShieldAlert size={16} />
          <div className="small">
            {t.disclaimer.before}
            <strong>{t.disclaimer.strong}</strong>
            {t.disclaimer.after}
          </div>
        </div>

        <StatisticsDashboard profiles={profiles} />

        <details className="sd-methods" open={methodsOpen} onToggle={(e) => setMethodsOpen(e.currentTarget.open)} data-testid="statistics-methods">
          <summary>
            <BookOpen size={16} aria-hidden />
            <h2>{t.dashboard.methodsHeading}</h2>
            <span className="small muted sd-methods-hint">{t.dashboard.methodsHint}</span>
          </summary>
          <div className="stack sd-methods-body">
            <section className="card" aria-labelledby="st-place">
              <div className="card-head">
                <h2 id="st-place">{t.placeHeading}</h2>
                <span className="spacer" />
                <Segmented
                  label={t.measureLabel}
                  value={measure}
                  onChange={setMeasure}
                  options={[
                    { value: 'length', label: T.fields.length },
                    { value: 'circumference', label: t.circumference },
                  ]}
                />
              </div>
              <div className="card-body">
                <p className="small muted">
                  {t.quoted(alias)} · <ProvenanceBadge provenance={content.provenance} /> · {t.protocol(T.enums.state[proto.state])}
                  {measure === 'circumference' && t.circumferenceAt(T.enums.circPos[proto.primaryCircumference])}. {t.onlyEntered}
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
                    {t.notComparableState}{' '}
                    {results
                      .filter((res) => res.dataset.protocol.state !== proto.state)
                      .map((res) => `${res.dataset.title[locale]} – ${SOURCES[res.dataset.source].shortCitation}`)
                      .join(' · ')}
                  </p>
                )}
              </div>
            </section>

            <section className="card" aria-labelledby="st-ref">
              <div className="card-head">
                <BookOpen size={14} />
                <h2 id="st-ref">{t.referenceHeading}</h2>
              </div>
              <div className="card-body">
                <div className="datasets">
                  {DATASETS.map((d) => (
                    <DatasetCard key={d.id} d={d} unit={unit} />
                  ))}
                </div>
                <details>
                  <summary className="small">{t.nomogramSummary}</summary>
                  <div className="table-wrap" style={{ marginTop: 8 }}>
                    <table className="table" data-testid="nomogram-table">
                      <thead>
                        <tr>
                          <th>{t.dataset}</th>
                          {NOMOGRAM_PERCENTILES.map((p) => (
                            <th key={p} className="num">
                              P {percentileHead(p)}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {DATASETS.map((d) => (
                          <tr key={d.id}>
                            <td>{d.title[locale]}</td>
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
                  <strong>{t.sources}</strong>
                  <ul>
                    {Object.values(SOURCES).map((src) => (
                      <li key={src.id}>
                        {src.citation} {src.doi && <>DOI {src.doi}. </>}
                        <a href={src.url} target="_blank" rel="noopener noreferrer">
                          PubMed {src.pmid}
                        </a>
                        <span className="faint"> – {src.verificationNote[locale]}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <p className="small faint">{t.correlations}</p>
              </div>
            </section>

            <section className="card" aria-labelledby="st-ansur" data-testid="ansur-source">
              <div className="card-head">
                <BookOpen size={14} />
                <h2 id="st-ansur">{t.dashboard.ansurHeading}</h2>
              </div>
              <div className="card-body">
                <p className="small muted">{ANSUR_MALE_SOURCE.population[locale]}</p>
                <p className="small muted">{ANSUR_MALE_SOURCE.limitation[locale]}</p>
                <p className="small faint">{t.dashboard.ansurMethod}</p>
                {/* Scrollbereich per Tastatur erreichbar (bei schmaler Ansicht) */}
                <div className="table-wrap sd-ansur-table" tabIndex={0} role="region" aria-labelledby="st-ansur">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>{t.table.measure}</th>
                        <th className="num">n</th>
                        <th className="num">{t.meanSd}</th>
                        <th className="num">{t.table.p5}</th>
                        <th className="num">{t.table.median}</th>
                        <th className="num">{t.table.p95}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.values(BODY_STATS).map((s) => {
                        const f = (v: number) => (s.unit === 'kg' ? `${formatNumber(v, 1)} kg` : formatLength(v, unit));
                        return (
                          <tr key={s.id}>
                            <td>
                              {s.title[locale]}
                              <span className="faint small sd-ansur-def">{s.definition[locale]}</span>
                            </td>
                            <td className="num">{formatCount(s.n)}</td>
                            <td className="num">
                              {f(s.mean)} ± {f(s.sd)}
                            </td>
                            <td className="num">{f(s.percentiles[5]!)}</td>
                            <td className="num">{f(s.percentiles[50]!)}</td>
                            <td className="num">{f(s.percentiles[95]!)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <p className="small faint cite">
                  {ANSUR_MALE_SOURCE.citation}{' '}
                  <a href={ANSUR_MALE_SOURCE.url} target="_blank" rel="noopener noreferrer">
                    {ANSUR_MALE_SOURCE.shortCitation} <ExternalLink size={11} />
                  </a>
                </p>
              </div>
            </section>

            <section className="card" aria-labelledby="st-own">
              <div className="card-head">
                <h2 id="st-own">{t.ownHeading}</h2>
              </div>
              <div className="card-body">
                {groups.length === 0 ? (
                  <p className="small muted">{t.noProfiles}</p>
                ) : (
                  groups.map((g) => (
                    <div key={`${g.provenance}${g.state}`} className="stack" style={{ gap: 6 }}>
                      <div className="row">
                        <ProvenanceBadge provenance={g.provenance} />
                        <strong className="small">{T.enums.state[g.state]}</strong>
                        <span className="small faint">n = {g.n}</span>
                        {g.mixedProtocols && (
                          <span className="badge warning" title={t.mixedProtocolsTitle}>
                            {t.mixedProtocols}
                          </span>
                        )}
                      </div>
                      <div className="table-wrap">
                        <table className="table">
                          <SummaryHead first={t.table.measure} t={t} />
                          <tbody>
                            <tr>
                              <td>{T.fields.length}</td>
                              <SummaryCells s={g.length} unit={unit} />
                            </tr>
                            {g.circumference && (
                              <tr>
                                <td>{t.circumferencePrimary}</td>
                                <SummaryCells s={g.circumference} unit={unit} />
                              </tr>
                            )}
                            {g.heightRatio && (
                              <tr>
                                <td>{t.lengthToHeight}</td>
                                <SummaryCells s={g.heightRatio} unit={unit} ratio />
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))
                )}
                <p className="small faint">{t.smallCollections}</p>
              </div>
            </section>

            <section className="card" aria-labelledby="st-sim">
              <div className="card-head">
                <FlaskConical size={14} />
                <h2 id="st-sim">{t.simHeading}</h2>
                <span className="badge info">{t.simBadge}</span>
              </div>
              <div className="card-body">
                <div className="callout info">
                  <Info size={16} />
                  <div className="small">
                    {t.simInfo.before}
                    <strong>{t.simInfo.strong}</strong>
                    {t.simInfo.after}
                  </div>
                </div>
                <div className="sim-controls">
                  <div className="field">
                    <span className="field-label">{T.fields.state}</span>
                    <Segmented
                      label={t.simStateLabel}
                      full
                      value={simState}
                      onChange={setSimState}
                      options={[
                        { value: 'erect', label: T.enums.stateShort.erect },
                        { value: 'flaccid', label: T.enums.stateShort.flaccid },
                        { value: 'stretched', label: T.enums.stateShort.stretched },
                      ]}
                    />
                  </div>
                  <NumberField label={t.populationSize} value={size} min={100} max={20000} step={100} decimals={0} onChange={(v) => v !== undefined && setSize(Math.round(Math.min(20000, Math.max(100, v))))} />
                  <NumberField label={t.seed} value={seed} min={1} max={99999999} step={1} decimals={0} slider={false} onChange={(v) => v !== undefined && setSeed(Math.round(v))} />
                  <NumberField label={t.correlationAssumption} value={rho} min={-0.9} max={0.9} step={0.05} decimals={2} onChange={(v) => v !== undefined && setRho(Math.max(-0.95, Math.min(0.95, v)))} />
                </div>
                <div className="sim-grid">
                  <ChartFrame title={T.fields.length} subtitle={t.simSubtitle(formatCount(pop.length), String(seed), unit)} simulated>
                    <Histogram values={L} binWidthMm={unit === 'in' ? 6.35 : 5} unit={unit} {...(sameState ? { highlightMm: curLen } : {})} label={t.histogramLength} />
                  </ChartFrame>
                  <ChartFrame title={t.circumference} subtitle={t.simSubtitle(formatCount(pop.length), String(seed), unit)} simulated>
                    <Histogram values={C} binWidthMm={unit === 'in' ? 6.35 : 5} unit={unit} {...(sameState && curCirc !== undefined ? { highlightMm: curCirc } : {})} label={t.histogramCircumference} />
                  </ChartFrame>
                </div>
                <ChartFrame title={t.scatterTitle} subtitle={t.scatterSubtitle(formatCount(SCATTER_LIMIT), formatNumber(rho, 2), unit)} simulated>
                  <Scatter points={scatterPts} unit={unit} {...(sameState && curCirc !== undefined ? { highlight: [curLen, curCirc] as [number, number] } : {})} label={t.scatterLabel} />
                </ChartFrame>
                <div className="table-wrap">
                  <table className="table" data-testid="sim-summary">
                    <SummaryHead first={t.table.simulated} t={t} />
                    <tbody>
                      <tr>
                        <td>{T.fields.length}</td>
                        <SummaryCells s={sL} unit={unit} />
                      </tr>
                      <tr>
                        <td>{t.circumference}</td>
                        <SummaryCells s={sC} unit={unit} />
                      </tr>
                    </tbody>
                  </table>
                </div>
                <dl className="kv">
                  <dt>{t.empiricalCorrelation}</dt>
                  <dd>r = {formatNumber(r, 3)}</dd>
                  <dt>{t.jointBelow}</dt>
                  <dd>{joint === null ? <span className="faint">{t.jointUnavailable}</span> : formatFraction(joint, locale)}</dd>
                </dl>
              </div>
            </section>
          </div>
        </details>
      </div>
    </>
  );
}
