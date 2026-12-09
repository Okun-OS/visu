'use client';
/**
 * SVG-Diagramme des Statistik-Dashboards (Dataviz-Leitfaden): eine Referenzreihe in Serienfarbe 1 (Blau,
 * hell/dunkel getrennt gestuft, per CSS-Variable), Personen in Text-Tinten – hervorgehobene Person kräftig mit
 * Linie, Punkt und fetter Beschriftung, andere Personen klein, hohl und gedämpft (Form + Größe + Beschriftung,
 * nie Farbe allein). Haarlinien-Achsen, Hover-Tooltips, Text nie in Serienfarbe.
 */
import { useId, useMemo, useState, type PointerEvent } from 'react';
import { Tooltip, useWidth } from '@/components/charts/charts';
import { useHydrated } from '@/components/shell/useHydrated';
import { normalPdf } from '@/domain/statistics/descriptive';
import {
  chartDomain,
  densityPoints,
  fractionBelow,
  histogramBars,
  layoutLabels,
  niceTicks,
  toDisplay,
  type Quantity,
  type ReferenceDistribution,
} from '@/domain/statistics/dashboard';
import { formatNumber, type UnitSystem } from '@/domain/units';

// ------------------------------------------------------------------ Hilfen --

let measureCtx: CanvasRenderingContext2D | null | undefined;
let fontFamily = 'system-ui, sans-serif';

/** Breite eines Texts in px (Canvas-Messung im Browser, sonst Schätzung). */
function textWidth(text: string, px: number, bold = false): number {
  if (typeof document !== 'undefined') {
    if (measureCtx === undefined) {
      measureCtx = document.createElement('canvas').getContext('2d');
      fontFamily = getComputedStyle(document.body).fontFamily || fontFamily;
    }
    if (measureCtx) {
      measureCtx.font = `${bold ? 650 : 400} ${px}px ${fontFamily}`;
      return Math.ceil(measureCtx.measureText(text).width);
    }
  }
  return Math.ceil(text.length * px * 0.6);
}

/** Nachkommastellen für Achsenbeschriftungen aus der Schrittweite. */
function tickDecimals(ticks: readonly number[]): number {
  const step = ticks.length > 1 ? Math.abs(ticks[1]! - ticks[0]!) : 1;
  if (Number.isInteger(Math.round(step * 1e6) / 1e6)) return 0;
  return Number.isInteger(Math.round(step * 10 * 1e6) / 1e6) ? 1 : 2;
}

const truncate = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

/** Pfad eines Balkens mit 4-px-Rundung am Datenende, eckig an der Grundlinie (vertikal). */
function columnPath(x: number, y: number, w: number, base: number): string {
  const h = base - y;
  const r = Math.max(0, Math.min(4, w / 2, h));
  return `M${x},${base} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${base} Z`;
}

/** Horizontaler Balken mit 4-px-Rundung rechts. */
function barPath(x0: number, x1: number, y: number, h: number): string {
  const w = x1 - x0;
  const r = Math.max(0, Math.min(4, h / 2, w));
  return `M${x0},${y} H${x1 - r} Q${x1},${y} ${x1},${y + r} V${y + h - r} Q${x1},${y + h} ${x1 - r},${y + h} H${x0} Z`;
}

/** Platzhalter gleicher Höhe bis zur Hydration (Messung und Breite sind nur im Browser bekannt). */
function Placeholder({ height }: { height: number }) {
  return <div className="chart-body sd-chart-placeholder" style={{ height }} aria-hidden />;
}

// ------------------------------------------------------- Verteilungsdiagramm --

export interface ChartMarker {
  key: string;
  name: string;
  value: number;
  selected: boolean;
  /** Anteil kleiner; `null` = nicht vergleichbar (keine Einordnung). */
  fraction: number | null;
}

export interface DistributionChartProps {
  dist: ReferenceDistribution;
  markers: readonly ChartMarker[];
  quantity: Quantity;
  system: UnitSystem;
  unitLabel: string;
  /** Wert mit Einheit (z. B. „13,1 cm“). */
  formatValue: (v: number) => string;
  formatFraction: (f: number) => string;
  title: string;
  desc: string;
  meanTick: (v: string) => string;
  tipShare: (fraction: string) => string;
  tipBin: (count: string, share: string) => string;
  notComparable: string;
}

const ROW_H = 14;
const PLOT_H = 96;
const AXIS_H = 22;
const SIDE = 10;

export function DistributionChart(props: DistributionChartProps) {
  const { markers } = props;
  const others = markers.filter((m) => !m.selected).length;
  const rows = others > 0 ? 3 : 1;
  const height = rows * ROW_H + 8 + PLOT_H + AXIS_H;
  const hydrated = useHydrated();
  return hydrated ? <DistributionSvg {...props} rows={rows} height={height} /> : <Placeholder height={height} />;
}

function DistributionSvg({
  dist,
  markers,
  quantity,
  system,
  unitLabel,
  formatValue,
  formatFraction,
  title,
  desc,
  meanTick,
  tipShare,
  tipBin,
  notComparable,
  rows,
  height,
}: DistributionChartProps & { rows: number; height: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<{ kind: 'x'; x: number } | { kind: 'marker'; key: string } | { kind: 'bin'; i: number } | null>(null);
  const uid = useId().replace(/:/g, '');
  const laneH = rows * ROW_H + 8;
  const top = laneH;
  const base = top + PLOT_H;
  const [x0, x1] = useMemo(() => chartDomain(dist, markers.map((m) => m.value)), [dist, markers]);
  const iw = width - 2 * SIDE;
  const sx = (v: number) => SIDE + ((v - x0) / (x1 - x0)) * iw;
  const vx = (px: number) => x0 + ((px - SIDE) / iw) * (x1 - x0);
  const disp = (v: number) => toDisplay(v, quantity, system);

  // Referenz: Dichte (Normal-Näherung) oder Histogramm (empirisch)
  const peakH = PLOT_H * 0.92;
  const bars = useMemo(() => (dist.kind === 'empirical' ? histogramBars(dist.histogram) : []), [dist]);
  const maxCount = Math.max(1, ...bars.map((b) => b.count));
  const yAt = (v: number): number => {
    if (dist.kind === 'normal') return base - (normalPdf(v, dist.mean, dist.sd) / normalPdf(dist.mean, dist.mean, dist.sd)) * peakH;
    const b = bars.find((bb) => v >= bb.from && v < bb.to);
    return base - ((b?.count ?? 0) / maxCount) * peakH;
  };
  const curve = useMemo(() => {
    if (dist.kind !== 'normal') return '';
    const peak = normalPdf(dist.mean, dist.mean, dist.sd);
    return densityPoints(dist.mean, dist.sd, x0, x1, 140)
      .map(([x, d], i) => `${i === 0 ? 'M' : 'L'}${(SIDE + ((x - x0) / (x1 - x0)) * iw).toFixed(1)},${(base - (d / peak) * peakH).toFixed(1)}`)
      .join(' ');
  }, [dist, x0, x1, iw, base, peakH]);
  const area = curve ? `${curve} L${sx(x1).toFixed(1)},${base} L${sx(x0).toFixed(1)},${base} Z` : '';

  const selected = markers.find((m) => m.selected);
  const shade = selected && selected.fraction !== null ? selected.value : null;

  // Beschriftungen: ausgewählte Person in Zeile 0, andere darunter, ohne Überlappung
  const selLabel = selected ? `${selected.name} · ${formatValue(selected.value)}` : '';
  const placed = useMemo(
    () =>
      layoutLabels(
        markers.map((m) => ({
          key: m.key,
          x: sx(m.value),
          width: m.selected ? textWidth(selLabel, 12, true) : textWidth(truncate(m.name, 14), 11),
          priority: m.selected ? 0 : 1,
        })),
        { rows, minX: 0, maxX: width },
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [markers, rows, width, x0, x1, selLabel],
  );
  const rowY = (r: number) => 4 + (r + 1) * ROW_H - 3;

  // Achse: runde Schritte in Anzeigeeinheit; Mittelwert als eigene Marke, nahe Ticks entfallen
  const dx0 = disp(x0);
  const dx1 = disp(x1);
  const ticks = niceTicks(Math.min(dx0, dx1), Math.max(dx0, dx1), Math.max(3, Math.floor(iw / 64)));
  const decimals = tickDecimals(ticks);
  const toPx = (d: number) => SIDE + ((d - dx0) / (dx1 - dx0)) * iw;
  const meanPx = sx(dist.mean);
  const meanText = meanTick(formatNumber(disp(dist.mean), quantity === 'length' && system === 'imperial' ? 2 : 1));
  const meanW = textWidth(meanText, 11, true);
  const unitW = textWidth(unitLabel, 11);
  // Tick-Beschriftungen nur, wenn sie weder Mittelwert- noch Einheitenmarke noch einander überdecken
  const taken: [number, number][] = [
    [meanPx - meanW / 2, meanPx + meanW / 2],
    [width - SIDE - unitW, width - SIDE],
  ];
  const visibleTicks = ticks.filter((tk) => {
    const px = toPx(tk);
    const half = textWidth(formatNumber(tk, decimals), 11) / 2;
    const box: [number, number] = [px - half, px + half];
    if (box[0] < 0 || box[1] > width || taken.some(([a, b]) => box[1] + 8 > a && box[0] - 8 < b)) return false;
    taken.push(box);
    return true;
  });

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    if (px < SIDE || px > width - SIDE) return setHover(null);
    let best: string | null = null;
    let bd = 8;
    for (const m of markers) {
      const d = Math.abs(sx(m.value) - px);
      if (d < bd || (m.selected && d <= bd)) {
        bd = d;
        best = m.key;
      }
    }
    if (best) return setHover({ kind: 'marker', key: best });
    if (dist.kind === 'normal') return setHover({ kind: 'x', x: vx(px) });
    const v = vx(px);
    const i = bars.findIndex((b) => v >= b.from && v < b.to);
    setHover(i >= 0 ? { kind: 'bin', i } : null);
  };

  const hoverMarker = hover?.kind === 'marker' ? markers.find((m) => m.key === hover.key) : undefined;
  const hoverBin = hover?.kind === 'bin' ? bars[hover.i] : undefined;
  const barW = (b: { from: number; to: number }) => Math.max(1, Math.min(24, sx(b.to) - sx(b.from) - 2));

  return (
    <div ref={ref} className="chart-body sd-dist" style={{ height }}>
      <svg width={width} height={height} role="img" aria-labelledby={`${uid}-t`} aria-describedby={`${uid}-d`} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
        <title id={`${uid}-t`}>{title}</title>
        <desc id={`${uid}-d`}>{desc}</desc>
        <defs>
          <clipPath id={`${uid}-below`}>
            <rect x={0} y={0} width={shade !== null ? Math.max(0, sx(shade)) : 0} height={height} />
          </clipPath>
        </defs>

        {dist.kind === 'normal' ? (
          <g>
            <path d={area} className="sd-wash" />
            {shade !== null && <path d={area} className="sd-wash-strong" clipPath={`url(#${uid}-below)`} />}
            <path d={curve} className="sd-curve" />
          </g>
        ) : (
          <g>
            {bars.map((b, i) => {
              if (b.count === 0) return null;
              const w = barW(b);
              const x = (sx(b.from) + sx(b.to)) / 2 - w / 2;
              const y = base - (b.count / maxCount) * peakH;
              const below = shade === null || b.to <= shade;
              return <path key={i} d={columnPath(x, y, w, base)} className={below ? 'sd-bar' : 'sd-bar sd-bar-above'} data-active={hover?.kind === 'bin' && hover.i === i ? '' : undefined} />;
            })}
          </g>
        )}

        <line x1={SIDE} x2={width - SIDE} y1={base} y2={base} className="axis" />
        {/* Mittelwert */}
        <line x1={meanPx} x2={meanPx} y1={yAt(dist.mean)} y2={base} className="sd-mean-line" />
        <line x1={meanPx} x2={meanPx} y1={base} y2={base + 4} className="axis" />
        <text x={meanPx} y={height - 6} textAnchor="middle" className="tick strong">
          {meanText}
        </text>
        {visibleTicks.map((tk) => (
          <g key={tk}>
            <line x1={toPx(tk)} x2={toPx(tk)} y1={base} y2={base + 3} className="axis" />
            <text x={toPx(tk)} y={height - 6} textAnchor="middle" className="tick">
              {formatNumber(tk, decimals)}
            </text>
          </g>
        ))}
        <text x={width - SIDE} y={height - 6} textAnchor="end" className="tick">
          {unitLabel}
        </text>

        {/* Andere Personen: klein, hohl, gedämpft, mit Führungslinie zur Beschriftung */}
        {markers.map((m, i) => {
          if (m.selected) return null;
          const p = placed[i]!;
          const x = sx(m.value);
          const y = yAt(m.value);
          return (
            <g key={m.key} className="sd-other">
              {p.row !== null && (
                <>
                  <line x1={x} x2={x} y1={rowY(p.row) + 3} y2={y - 4} className="sd-leader" />
                  <text x={p.left} y={rowY(p.row)} className="sd-other-label">
                    {truncate(m.name, 14)}
                  </text>
                </>
              )}
              <circle cx={x} cy={y} r={3.5} className="sd-other-dot" />
            </g>
          );
        })}

        {/* Hervorgehobene Person */}
        {selected &&
          (() => {
            const i = markers.indexOf(selected);
            const p = placed[i]!;
            const x = sx(selected.value);
            const y = yAt(selected.value);
            return (
              <g className="sd-selected">
                <line x1={x} x2={x} y1={rowY(p.row ?? 0) + 3} y2={base} className="sd-selected-line" />
                <circle cx={x} cy={y} r={5} className={selected.fraction === null ? 'sd-selected-dot hollow' : 'sd-selected-dot'} />
                <text x={p.left} y={rowY(p.row ?? 0)} className="sd-selected-label">
                  {selLabel}
                </text>
              </g>
            );
          })()}

        {hover?.kind === 'x' && <line x1={sx(hover.x)} x2={sx(hover.x)} y1={top} y2={base} className="crosshair" />}
        <rect x={0} y={0} width={width} height={height} fill="transparent" />
      </svg>
      {hover?.kind === 'x' && (
        <Tooltip x={sx(hover.x)} y={top} width={width}>
          <strong>{formatValue(hover.x)}</strong>
          <span>{tipShare(formatFraction(fractionBelow(dist, hover.x)))}</span>
        </Tooltip>
      )}
      {hoverBin && (
        <Tooltip x={sx((hoverBin.from + hoverBin.to) / 2)} y={top} width={width}>
          <strong>
            {formatValue(hoverBin.from)} – {formatValue(hoverBin.to)}
          </strong>
          <span>{tipBin(formatNumber(hoverBin.count, 0), formatFraction(hoverBin.share))}</span>
        </Tooltip>
      )}
      {hoverMarker && (
        <Tooltip x={sx(hoverMarker.value)} y={top} width={width}>
          <strong>{formatValue(hoverMarker.value)}</strong>
          <span>{hoverMarker.name}</span>
          <span>{hoverMarker.fraction === null ? notComparable : tipShare(formatFraction(hoverMarker.fraction))}</span>
        </Tooltip>
      )}
    </div>
  );
}

// ------------------------------------------------------------- Rangfolge --

export interface RankingItem {
  key: string;
  name: string;
  value: number;
  selected: boolean;
  /** Wert nur genähert (z. B. Fußlänge aus Schuhgröße). */
  approximate: boolean;
}

const RANK_ROW = 28;
const RANK_BAR = 14;
const RANK_TOP = 22;

export function RankingChart(props: {
  items: readonly RankingItem[];
  refMean: number;
  refMeanLabel: string;
  formatValue: (v: number) => string;
  label: string;
}) {
  const height = RANK_TOP + props.items.length * RANK_ROW + 6;
  return useHydrated() ? <RankingSvg {...props} height={height} /> : <Placeholder height={height} />;
}

function RankingSvg({ items, refMean, refMeanLabel, formatValue, label, height }: { items: readonly RankingItem[]; refMean: number; refMeanLabel: string; formatValue: (v: number) => string; label: string; height: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const names = items.map((it) => truncate(it.name, 18));
  const nameW = Math.min(Math.max(...names.map((n, i) => textWidth(n, 12, items[i]!.selected)), 40) + 10, Math.round(width * 0.36));
  const valueTexts = items.map((it) => `${it.approximate ? '≈ ' : ''}${formatValue(it.value)}`);
  const valueW = Math.max(...valueTexts.map((v) => textWidth(v, 12, true)), 40) + 10;
  const x0 = nameW;
  const x1 = width - valueW;
  const max = Math.max(refMean, ...items.map((it) => it.value)) * 1.04;
  const sx = (v: number) => x0 + (v / max) * (x1 - x0);
  const meanX = sx(refMean);
  const meanLabelW = textWidth(refMeanLabel, 11);
  const meanAnchor = meanX + meanLabelW / 2 > width ? 'end' : meanX - meanLabelW / 2 < 0 ? 'start' : 'middle';
  return (
    <div ref={ref} className="chart-body sd-ranking" style={{ height }}>
      <svg width={width} height={height} role="img" aria-label={label}>
        <line x1={x0} x2={x0} y1={RANK_TOP - 4} y2={height - 4} className="axis" />
        {/* Referenz-Mittelwert unter den Balken; Wertebeschriftungen erhalten einen Hof in Flächenfarbe */}
        <line x1={meanX} x2={meanX} y1={RANK_TOP - 4} y2={height - 4} className="sd-mean-line" />
        <text x={meanX} y={RANK_TOP - 9} textAnchor={meanAnchor} className="tick">
          {refMeanLabel}
        </text>
        {items.map((it, i) => {
          const y = RANK_TOP + i * RANK_ROW + (RANK_ROW - RANK_BAR) / 2;
          const xe = Math.max(x0 + 1, sx(it.value));
          return (
            <g key={it.key} className={it.selected ? 'sd-rank-row selected' : 'sd-rank-row'}>
              <title>{`${it.name}: ${valueTexts[i]}`}</title>
              <text x={x0 - 8} y={y + RANK_BAR / 2 + 4} textAnchor="end" className={it.selected ? 'sd-rank-name strong' : 'sd-rank-name'}>
                {names[i]}
              </text>
              <path d={barPath(x0, xe, y, RANK_BAR)} className={it.selected ? 'sd-rank-bar selected' : 'sd-rank-bar'} />
              <text x={xe + 6} y={y + RANK_BAR / 2 + 4} className="sd-rank-value">
                {valueTexts[i]}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// ------------------------------------------------- Körpergröße vs. Länge --

export interface ScatterPoint {
  key: string;
  name: string;
  x: number;
  y: number;
  selected: boolean;
}

const SC_H = 260;

export function PersonScatter(props: {
  points: readonly ScatterPoint[];
  /** Achsen in Anzeigeeinheit. */
  display: (mm: number) => number;
  formatValue: (mm: number) => string;
  xLabel: string;
  yLabel: string;
  label: string;
}) {
  return useHydrated() ? <ScatterSvg {...props} /> : <Placeholder height={SC_H} />;
}

function ScatterSvg({ points, display, formatValue, xLabel, yLabel, label }: { points: readonly ScatterPoint[]; display: (mm: number) => number; formatValue: (mm: number) => string; xLabel: string; yLabel: string; label: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<string | null>(null);
  const ml = 44;
  const mr = 16;
  const mt = 24;
  const mb = 40;
  const span = (vs: number[]): [number, number] => {
    const lo = Math.min(...vs);
    const hi = Math.max(...vs);
    const pad = Math.max((hi - lo) * 0.12, lo * 0.04);
    return [lo - pad, hi + pad];
  };
  const [xa, xb] = span(points.map((p) => display(p.x)));
  const [ya, yb] = span(points.map((p) => display(p.y)));
  const iw = width - ml - mr;
  const ih = SC_H - mt - mb;
  const sx = (d: number) => ml + ((d - xa) / (xb - xa)) * iw;
  const sy = (d: number) => mt + ih - ((d - ya) / (yb - ya)) * ih;
  const xt = niceTicks(xa, xb, Math.max(3, Math.floor(iw / 70)));
  const yt = niceTicks(ya, yb, 5);
  const xd = tickDecimals(xt);
  const yd = tickDecimals(yt);
  const showAll = points.length <= 8;
  const hp = points.find((p) => p.key === hover);
  return (
    <div ref={ref} className="chart-body sd-scatter" style={{ height: SC_H }}>
      <svg
        width={width}
        height={SC_H}
        role="img"
        aria-label={label}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const mx = e.clientX - r.left;
          const my = e.clientY - r.top;
          let best: string | null = null;
          let bd = 16 * 16;
          for (const p of points) {
            const d = (sx(display(p.x)) - mx) ** 2 + (sy(display(p.y)) - my) ** 2;
            if (d < bd) {
              bd = d;
              best = p.key;
            }
          }
          setHover(best);
        }}
        onPointerLeave={() => setHover(null)}
      >
        {yt.map((v) => (
          <g key={`y${v}`}>
            <line x1={ml} x2={width - mr} y1={sy(v)} y2={sy(v)} className="grid" />
            <text x={ml - 6} y={sy(v) + 4} textAnchor="end" className="tick">
              {formatNumber(v, yd)}
            </text>
          </g>
        ))}
        <line x1={ml} x2={width - mr} y1={mt + ih} y2={mt + ih} className="axis" />
        {xt.map((v) => (
          <text key={`x${v}`} x={sx(v)} y={mt + ih + 16} textAnchor="middle" className="tick">
            {formatNumber(v, xd)}
          </text>
        ))}
        <text x={4} y={mt - 10} className="tick">
          {yLabel}
        </text>
        <text x={width - mr} y={SC_H - 4} textAnchor="end" className="tick">
          {xLabel}
        </text>
        {[...points]
          .sort((a, b) => Number(a.selected) - Number(b.selected))
          .map((p) => {
            const cx = sx(display(p.x));
            const cy = sy(display(p.y));
            const right = cx < width - 90;
            return (
              <g key={p.key}>
                <circle cx={cx} cy={cy} r={p.selected ? 5.5 : 4} className={p.selected ? 'sd-selected-dot' : 'sd-other-dot'} />
                {(showAll || p.selected) && (
                  <text x={right ? cx + 9 : cx - 9} y={cy + 4} textAnchor={right ? 'start' : 'end'} className={p.selected ? 'sd-selected-label' : 'sd-other-label'}>
                    {truncate(p.name, 16)}
                  </text>
                )}
              </g>
            );
          })}
      </svg>
      {hp && (
        <Tooltip x={sx(display(hp.x))} y={sy(display(hp.y))} width={width}>
          <strong>{hp.name}</strong>
          <span>
            {formatValue(hp.x)} · {formatValue(hp.y)}
          </span>
        </Tooltip>
      )}
    </div>
  );
}
