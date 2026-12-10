'use client';
/**
 * Statistik-Dashboard: echte Referenzverteilungen (Veale 2015, Herbenick 2014, ANSUR II) mit der ausgewählten
 * Person hervorgehoben und den übrigen eigenen Personen als kleine Markierungen. Rein beschreibend (ADR-0008).
 */
import Link from 'next/link';
import { ExternalLink } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { PenileState, Profile } from '@/domain/measurement/schema';
import { ANSUR_MALE_SOURCE } from '@/domain/statistics/anthropometry';
import {
  ALL_METRICS,
  approxEuShoeSize,
  BODY_METRICS,
  dashboardPersons,
  displayLengthUnit,
  displayUnitLabel,
  DRAFT_ID,
  fractionPhrase,
  heightLengthPoints,
  metricView,
  PENIS_METRICS,
  penisValue,
  quantityOf,
  ranking,
  toDisplay,
  type DashboardPerson,
  type MetricDef,
  type MetricId,
  type MetricView,
  type PenisReference,
  type Reading,
} from '@/domain/statistics/dashboard';
import { SOURCES } from '@/domain/statistics/datasets';
import { formatFraction } from '@/domain/statistics/reference';
import { formatLength, formatNumber, type UnitSystem } from '@/domain/units';
import { Segmented } from '@/components/ui/Segmented';
import { Switch } from '@/components/ui/Switch';
import { SelectField } from '@/components/ui/SelectField';
import { VerificationPromo } from '@/components/verification/VerificationPromo';
import { useLocale, useT, type Messages } from '@/i18n';
import { useEditor } from '@/state/editor';
import { useSettings } from '@/state/settings';
import { DistributionChart, PersonScatter, RankingChart, type ChartMarker } from './DashboardCharts';

type DT = Messages['statistics']['dashboard'];

/** Anzeige eines Werts mit Einheit (Länge in cm/in, Gewicht in kg/lb). */
function valueFormatter(metric: MetricDef, system: UnitSystem): (v: number) => string {
  if (quantityOf(metric) === 'mass') return (v) => `${formatNumber(toDisplay(v, 'mass', system), 1)} ${displayUnitLabel('mass', system)}`;
  const unit = displayLengthUnit(system);
  return (v) => formatLength(v, unit);
}

/** Schuhgröße ohne überflüssige Nachkommastelle (44 bzw. 44,5). */
const formatShoe = (size: number) => formatNumber(size, Number.isInteger(size) ? 0 : 1);

function shareText(f: number, t: DT, locale: ReturnType<typeof useLocale>): string {
  const p = fractionPhrase(f, locale);
  return p.qualifier === 'lessThan' ? t.shareLess(p.percent) : p.qualifier === 'moreThan' ? t.shareMore(p.percent) : t.shareAbout(p.percent);
}

/** Quellenangabe für Satz und Fußzeile. */
function sourceInfo(view: MetricView, t: DT): { text: string; cite: string; url: string; n: number } {
  const count = (n: number) => formatNumber(n, 0);
  if (view.dataset) {
    const src = SOURCES[view.dataset.source];
    const text = view.dataset.protocol.measuredBy === 'clinician' ? t.sourceClinical(src.shortCitation, count(view.dataset.sampleSize)) : t.sourceSelf(src.shortCitation, count(view.dataset.sampleSize));
    return { text, cite: src.shortCitation, url: src.url, n: view.dataset.sampleSize };
  }
  return { text: t.sourceAnsur(count(view.dist.n)), cite: ANSUR_MALE_SOURCE.shortCitation, url: ANSUR_MALE_SOURCE.url, n: view.dist.n };
}

function MetricCard({ view, selectedId, selectedName, showOthers, system }: { view: MetricView; selectedId: string; selectedName: string; showOthers: boolean; system: UnitSystem }) {
  const T = useT();
  const t = T.statistics.dashboard;
  const locale = useLocale();
  const { metric } = view;
  const fmt = valueFormatter(metric, system);
  const quantity = quantityOf(metric);
  const sel = view.readings.find((r) => r.personId === selectedId);
  const others = showOthers ? view.readings.filter((r) => r.personId !== selectedId) : [];
  const src = sourceInfo(view, t);
  const normal = view.dist.kind === 'normal';
  const title = t.metric[metric.id];
  const definition = view.dataset ? view.dataset.protocol.description[locale] : metric.kind === 'body' ? metric.stats.definition[locale] : '';
  const shown = sel ? [sel, ...others] : others;
  const markers: ChartMarker[] = shown.map((r) => ({ key: r.personId, name: r.name, value: r.value, selected: r === sel, fraction: r.fractionBelow }));
  const marks = shown.map((r) => `${r.name} ${fmt(r.value)}`).join(', ');
  const sentence = (r: Reading) => {
    if (r.fractionBelow === null) return null;
    const v = `${r.approximate ? '≈ ' : ''}${fmt(r.value)}`;
    // Ganz unten: als „kleiner/leichter als mehr als 99,9 %“ formulieren statt „größer als weniger als 0,1 %“
    if (r.fractionBelow < 0.001) return (quantity === 'mass' ? t.sentenceLighter : t.sentenceSmaller)(r.name, v, shareText(1 - r.fractionBelow, t, locale), src.text);
    return (quantity === 'mass' ? t.sentenceWeight : t.sentence)(r.name, v, shareText(r.fractionBelow, t, locale), src.text);
  };
  // Körper- und Penisdaten liegen im selben Studio; Ansicht und Eingabegruppe passend vorwählen
  const openStudio = () => {
    const st = useSettings.getState();
    st.setStudioFilter(metric.kind === 'penis' ? 'penis' : 'body');
    if (metric.kind !== 'penis') st.setStudioView('body');
  };

  return (
    <article className="sd-card" data-testid={`metric-${metric.id}`} aria-labelledby={`sd-h-${metric.id}`}>
      <header className="sd-card-head">
        <h3 id={`sd-h-${metric.id}`}>{title}</h3>
        <span className="badge" title={normal ? t.normalApproxTitle : t.empiricalTitle}>
          {normal ? t.normalApprox : t.empirical}
        </span>
      </header>

      {sel ? (
        <div className="sd-figure">
          <div className="sd-value-row">
            <span className="sd-value">
              {sel.approximate && '≈ '}
              {fmt(sel.value)}
            </span>
            {metric.id === 'footLength' && !sel.approximate && <span className="sd-sub">{t.approxShoe(formatShoe(approxEuShoeSize(sel.value)))}</span>}
            {sel.compatibility === 'incompatible' && <span className="badge danger">{t.notComparableShort}</span>}
            {sel.compatibility === 'uncertain' && <span className="badge warning">{t.partlyComparable}</span>}
          </div>
          {sel.fractionBelow !== null ? (
            <p className="sd-sentence" data-testid={`sentence-${metric.id}`}>
              {sentence(sel)}
            </p>
          ) : (
            <div className="sd-sentence">
              <p>{t.noPlacement(sel.name, fmt(sel.value))}</p>
              <ul className="sd-reasons">
                {sel.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>
          )}
          {sel.compatibility === 'uncertain' && sel.reasons.length > 0 && (
            <details className="sd-why small">
              <summary>{t.why}</summary>
              <ul className="sd-reasons">
                {sel.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </details>
          )}
          {sel.edge === 'tail' && <p className="small muted">{t.tailNote}</p>}
          {sel.edge === 'outside' && metric.kind === 'body' && <p className="small muted">{t.outsideNote(fmt(metric.stats.min), fmt(metric.stats.max))}</p>}
          {sel.shoeSize && <p className="small muted">{t.footFromShoe(`${sel.shoeSize.system.toUpperCase()} ${formatShoe(sel.shoeSize.size)}`)}</p>}
        </div>
      ) : (
        <div className="sd-figure">
          <div className="sd-value-row">
            <span className="sd-value sd-missing">{t.notGiven}</span>
          </div>
          <p className="sd-sentence muted">
            {selectedName}: {t.notGiven} ·{' '}
            <Link href="/" onClick={openStudio}>
              {metric.kind === 'penis' ? t.enterInStudio : t.enterInBody}
            </Link>
          </p>
        </div>
      )}

      <DistributionChart
        dist={view.dist}
        markers={markers}
        quantity={quantity}
        system={system}
        unitLabel={displayUnitLabel(quantity, system)}
        formatValue={fmt}
        formatFraction={(f) => formatFraction(f, locale)}
        title={t.chartTitle(title, normal ? t.normalApprox : t.empirical)}
        desc={t.chartDesc(fmt(view.dist.mean), marks)}
        meanTick={t.meanTick}
        tipShare={t.tipShare}
        tipBin={t.tipBin}
        notComparable={t.notComparableShort}
      />

      {shown.length > 0 && (
        <details className="sd-table small">
          <summary>{t.tableView}</summary>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t.tablePerson}</th>
                  <th className="num">{t.tableValue}</th>
                  <th className="num">{t.tableShare}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.personId}>
                    <td>{r === sel ? <strong>{r.name}</strong> : r.name}</td>
                    <td className="num">
                      {r.approximate && '≈ '}
                      {fmt(r.value)}
                    </td>
                    <td className="num">{r.fractionBelow === null ? t.notComparableShort : formatFraction(r.fractionBelow, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}

      <footer className="sd-card-foot">
        <p>
          <strong>{t.definition}:</strong> {definition}
        </p>
        <p className="faint">
          <a href={src.url} target="_blank" rel="noopener noreferrer">
            {src.cite} <ExternalLink size={11} aria-hidden />
          </a>{' '}
          · {t.sample(formatNumber(src.n, 0))}
        </p>
      </footer>
    </article>
  );
}

export function StatisticsDashboard({ profiles }: { profiles: readonly Profile[] | undefined }) {
  const T = useT();
  const t = T.statistics.dashboard;
  const locale = useLocale();
  const system = useSettings((s) => s.unitSystem);
  const content = useEditor((s) => s.content);
  const alias = useEditor((s) => s.alias);
  const profileId = useEditor((s) => s.profileId);
  const [selectedId, setSelectedId] = useState<string>(DRAFT_ID);
  const [showOthers, setShowOthers] = useState(true);
  const [ref, setRef] = useState<PenisReference>('veale2015');
  const [rankMetric, setRankMetric] = useState<MetricId>('erectLength');
  const [scatterState, setScatterState] = useState<PenileState>('erect');

  const persons: DashboardPerson[] = useMemo(
    () =>
      dashboardPersons(
        { alias, content, profileId },
        (profiles ?? []).map((p) => ({ id: p.id, alias: p.alias, content: p })),
        t.you,
      ),
    [alias, content, profileId, profiles, t.you],
  );
  const selected = persons.find((p) => p.id === selectedId) ?? persons[0]!;
  const stretchedDef = PENIS_METRICS.find((m) => m.id === 'stretchedLength')!;
  const hasStretched = persons.some((p) => penisValue(p.content, stretchedDef) !== null);
  const penisMetrics = PENIS_METRICS.filter((m) => m.id !== 'stretchedLength' || hasStretched);

  const views = useMemo(() => new Map(ALL_METRICS.map((m) => [m.id, metricView(m, persons, ref, locale)])), [persons, ref, locale]);
  const viewOf = (id: MetricId) => views.get(id)!;

  // Vergleich der eigenen Personen
  const rankView = viewOf(rankMetric);
  const rankFmt = valueFormatter(rankView.metric, system);
  const ranked = ranking(rankView.readings);
  const rankSource = sourceInfo(rankView, t);
  const scatter = useMemo(() => heightLengthPoints(persons, scatterState), [persons, scatterState]);
  const lengthUnit = displayLengthUnit(system);
  const stateOptions = (['erect', 'flaccid', 'stretched'] as const).map((s) => ({ value: s, label: T.enums.stateShort[s] }));

  const cardProps = { selectedId: selected.id, selectedName: selected.name, showOthers, system };

  return (
    <div className="sd-root stack">
      <section className="card sd-who" aria-labelledby="sd-who">
        <div className="card-body">
          <div className="sd-who-row">
            <h2 id="sd-who" className="sd-who-title">
              {t.whoHeading}
            </h2>
            <div className="sd-chips" role="group" aria-labelledby="sd-who">
              {persons.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="sd-chip"
                  aria-pressed={p.id === selected.id}
                  onClick={() => setSelectedId(p.id)}
                  title={p.isDraft ? t.draftTitle : undefined}
                  data-testid={`person-chip-${p.isDraft ? 'draft' : p.id}`}
                >
                  <span className="sd-chip-dot" aria-hidden />
                  {p.name}
                  {p.isDraft && <span className="sd-chip-tag">{t.draftBadge}</span>}
                </button>
              ))}
            </div>
            <span className="spacer" />
            {persons.length > 1 && <Switch checked={showOthers} onChange={setShowOthers} label={t.showOthers} />}
          </div>
          {persons.length === 1 && <p className="small muted">{t.noSaved}</p>}
        </div>
      </section>
      {/* Neben „Du“: verifizierte Werte zählen in den Ranglisten „nur verifizierte“ */}
      <VerificationPromo variant="inline" place="statistics" />

      <section className="sd-section" aria-labelledby="sd-penis">
        <div className="sd-section-head">
          <h2 id="sd-penis">{t.penisHeading}</h2>
          <span className="spacer" />
          <span className="small muted">{t.referenceLabel}</span>
          <Segmented
            label={t.referenceLabel}
            size="sm"
            value={ref}
            onChange={setRef}
            options={[
              { value: 'veale2015', label: t.refVeale },
              { value: 'herbenick2014', label: t.refHerbenick },
            ]}
          />
        </div>
        <p className="small muted">{t.penisIntro}</p>
        <div className="sd-grid sd-grid-penis">
          {penisMetrics.map((m) => (
            <MetricCard key={m.id} view={viewOf(m.id)} {...cardProps} />
          ))}
        </div>
      </section>

      <section className="sd-section" aria-labelledby="sd-body">
        <div className="sd-section-head">
          <h2 id="sd-body">{t.bodyHeading}</h2>
        </div>
        <p className="small muted">
          {t.bodyIntro(formatNumber(BODY_METRICS[0]!.stats.n, 0))} {ANSUR_MALE_SOURCE.limitation[locale]}
        </p>
        <div className="sd-grid">
          {BODY_METRICS.map((m) => (
            <MetricCard key={m.id} view={viewOf(m.id)} {...cardProps} />
          ))}
        </div>
      </section>

      <section className="card" aria-labelledby="sd-compare">
        <div className="card-head">
          <h2 id="sd-compare">{t.compareHeading}</h2>
        </div>
        <div className="card-body sd-compare">
          <div className="sd-compare-block">
            <div className="sd-compare-head">
              <h3>{t.rankingTitle}</h3>
              <span className="spacer" />
              <div className="sd-compare-select">
                <SelectField
                  label={t.compareMetric}
                  value={rankMetric}
                  onChange={setRankMetric}
                  options={ALL_METRICS.map((m) => ({ value: m.id, label: t.metric[m.id] }))}
                />
              </div>
            </div>
            {ranked.length === 0 ? (
              <p className="small muted">{t.rankingEmpty}</p>
            ) : (
              <RankingChart
                items={ranked.map((r) => ({ key: r.personId, name: r.name, value: r.value, selected: r.personId === selected.id, approximate: r.approximate }))}
                refMean={rankView.dist.mean}
                refMeanLabel={t.refMean(rankFmt(rankView.dist.mean))}
                formatValue={rankFmt}
                label={t.rankingLabel(t.metric[rankMetric])}
              />
            )}
            <p className="small faint">{t.rankingNote(rankSource.text)}</p>
          </div>

          <div className="sd-compare-block">
            <div className="sd-compare-head">
              <h3>{t.scatterTitle}</h3>
              <span className="spacer" />
              <Segmented label={t.scatterState} size="sm" value={scatterState} onChange={setScatterState} options={stateOptions} />
            </div>
            {scatter.points.length === 0 ? (
              <p className="small muted">{t.scatterEmpty}</p>
            ) : (
              <PersonScatter
                points={scatter.points.map((p) => ({ key: p.personId, name: p.name, x: p.heightMm, y: p.lengthMm, selected: p.personId === selected.id }))}
                display={(mm) => toDisplay(mm, 'length', system)}
                formatValue={(mm) => formatLength(mm, lengthUnit)}
                xLabel={t.xHeight(lengthUnit)}
                yLabel={t.yLength(lengthUnit)}
                label={t.scatterLabel(T.enums.stateShort[scatterState])}
              />
            )}
            {scatter.missing > 0 && scatter.points.length > 0 && <p className="small faint">{t.scatterMissing(formatNumber(scatter.missing, 0))}</p>}
            <p className="small faint">{t.scatterNote}</p>
          </div>
        </div>
      </section>
    </div>
  );
}
