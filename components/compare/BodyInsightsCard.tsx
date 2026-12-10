'use client';
/**
 * Karte „Proportionen und Einordnung“ im Ganzkörper-Vergleich: je Messgröße (Innenbein, Hüfthöhe, Schulterbreite,
 * Hüftbreite, Fußlänge im Verhältnis zur Körpergröße) eine Skala mit einem Punkt je Person und Strichen für die
 * Mittelwerte in ANSUR II (Männer durchgezogen, Frauen gestrichelt), darüber ein sachlicher Satz; darunter die
 * Einordnung der Körpergröße in die Bevölkerung (Mikrozensus 2025).
 *
 * Berechnungen und Texte: `domain/comparison/proportions.ts`. Barrierefreiheit: Sätze und Werte stehen als Text
 * daneben, die Skalen sind dekorativ (aria-hidden), dazu eine aufklappbare Tabelle mit allen Werten.
 * Die Skala beginnt nicht bei null (Verhältnisse liegen eng beieinander) – deshalb Punkte statt Balken und
 * beschriftete Skalenenden.
 */
import { useId, useMemo, type CSSProperties } from 'react';
import { PROPORTION_METRICS, PROPORTION_TEXTS, placementText, proportionSentence, proportionViews, type BodyMeasuresMm, type ProportionMetricId, type ProportionValue } from '@/domain/comparison/proportions';
import type { HeightPlacement, PopulationSex } from '@/domain/statistics/population';
import { LOCALE_TAG } from '@/domain/i18n/locale';
import { formatLength, formatPercent, type LengthUnit } from '@/domain/units';
import { useLocale } from '@/i18n';

export interface InsightPerson {
  id: string;
  alias: string;
  color: string;
  sex: PopulationSex;
  /** Maße des angepassten Körpers (mm). */
  body: BodyMeasuresMm;
  /** Selbst angegebene Maße (sonst Wert des Körpermodells). */
  entered: Record<ProportionMetricId, boolean>;
  /** Einordnung der angegebenen Körpergröße; null ohne Angabe. */
  placement: HeightPlacement | null;
}

const NBSP = ' ';

export function BodyInsightsCard({ persons, unit }: { persons: InsightPerson[]; unit: LengthUnit }) {
  const locale = useLocale();
  const t = PROPORTION_TEXTS[locale];
  const tag = LOCALE_TAG[locale];
  const titleId = useId();
  const views = useMemo(() => proportionViews(persons), [persons]);
  const color = useMemo(() => new Map(persons.map((p) => [p.id, p.color])), [persons]);
  // Prozent im Format der Sprache, geschütztes Leerzeichen vor „%“
  const pct = (ratio: number, decimals = 1) => formatPercent(ratio, decimals, tag).replace(' %', `${NBSP}%`);
  const value = (v: ProportionValue) => `${v.model ? '≈ ' : ''}${pct(v.ratio)}`;
  const anyModel = views.some((v) => v.values.some((x) => x.model));
  const missing = persons.filter((p) => !p.placement).map((p) => p.alias);

  return (
    <section className="card insights-card" data-testid="insights-card" aria-labelledby={titleId}>
      <div className="card-head">
        <h2 id={titleId}>{t.title}</h2>
      </div>
      <div className="card-body">
        <p className="small muted">{t.intro}</p>
        <div className="insights-legend small" aria-hidden>
          <span className="insights-legend-item">
            <span className="insights-ref-sample is-male" />
            {t.refMale}
          </span>
          <span className="insights-legend-item">
            <span className="insights-ref-sample is-female" />
            {t.refFemale}
          </span>
        </div>
        <div className="insights-metrics">
          {views.map((v) => {
            const m = t.metric[v.metric];
            const [lo, hi] = v.domain;
            const x = (r: number) => `${(((r - lo) / (hi - lo)) * 100).toFixed(2)}%`;
            return (
              <figure key={v.metric} className="insights-metric" data-testid={`insights-metric-${v.metric}`}>
                <figcaption>
                  <span className="insights-metric-title">{m.title}</span>
                  <span className="insights-sentence" data-testid="insights-sentence">
                    {proportionSentence(v, locale, (r) => pct(r))}
                  </span>
                </figcaption>
                <div className="insights-plot" aria-hidden>
                  {v.values.map((val) => (
                    <div key={val.id} className="insights-row" title={`${val.alias}: ${value(val)}`}>
                      <span className="insights-name">{val.alias}</span>
                      <span className="insights-track">
                        <span className="insights-ref is-male" style={{ left: x(v.refs.male) }} />
                        <span className="insights-ref is-female" style={{ left: x(v.refs.female) }} />
                        <span className={`insights-dot${val.model ? ' is-model' : ''}`} style={{ left: x(val.ratio), '--dot': color.get(val.id) } as CSSProperties} />
                      </span>
                      <span className="insights-value">{value(val)}</span>
                    </div>
                  ))}
                  <div className="insights-row insights-axis">
                    <span />
                    <span className="insights-axis-labels">
                      <span>{pct(lo, 0)}</span>
                      <span>{pct(hi, 0)}</span>
                    </span>
                    <span />
                  </div>
                </div>
                <span className="sr-only">{t.scale(pct(lo, 0), pct(hi, 0))}</span>
              </figure>
            );
          })}
        </div>
        {anyModel && <p className="small muted">{t.modelNote}</p>}
        <p className="small muted">{t.refsNote}</p>
        <details className="insights-table">
          <summary className="small">{t.tableToggle}</summary>
          <div className="table-wrap">
            <table className="table" data-testid="insights-table">
              <caption className="sr-only">{t.tableCaption}</caption>
              <thead>
                <tr>
                  <th scope="col">{t.person}</th>
                  {PROPORTION_METRICS.map((id) => (
                    <th key={id} scope="col" className="num">
                      {t.metric[id].title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {persons.map((p) => (
                  <tr key={p.id}>
                    <th scope="row">{p.alias}</th>
                    {views.map((v) => {
                      const val = v.values.find((x) => x.id === p.id);
                      return (
                        <td key={v.metric} className="num">
                          {val ? value(val) : '–'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
                {(['male', 'female'] as const).map((sex) => (
                  <tr key={sex} className="insights-table-ref">
                    <th scope="row">{sex === 'male' ? t.refRowMale : t.refRowFemale}</th>
                    {views.map((v) => (
                      <td key={v.metric} className="num">
                        {pct(v.refs[sex])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>

        <h3 className="insights-subtitle">{t.placementTitle}</h3>
        <ul className="insights-placement" data-testid="insights-placement">
          {persons.map((p) => {
            const text = p.placement ? placementText(p.placement, formatLength(p.body.heightMm, unit, { locale: tag }), locale, (n, d) => pct(n / 100, d)) : null;
            if (!p.placement || !text) return null;
            return (
              <li key={p.id} data-testid={`insights-placement-${p.id}`}>
                <span className="legend-swatch" style={{ background: p.color }} aria-hidden />
                <span className="insights-placement-text">
                  <strong>{p.alias}</strong>
                  {t.nameSep}
                  {text}
                </span>
                <span className="insights-meter" aria-hidden>
                  <span className="insights-dot" style={{ left: `${(p.placement.fractionBelow * 100).toFixed(2)}%`, '--dot': p.color } as CSSProperties} />
                </span>
              </li>
            );
          })}
        </ul>
        {missing.length > 0 && <p className="small muted">{t.placementNone(t.list(missing))}</p>}
        <p className="small muted">{t.placementNote}</p>
      </div>
    </section>
  );
}
