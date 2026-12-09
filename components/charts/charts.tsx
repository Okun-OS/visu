'use client';
/**
 * Schlanke SVG-Diagramme nach dem Dataviz-Leitfaden: dünne Marken, 2-px-Linien, Flächen als
 * 10-%-Lasur, zurückhaltende Haarlinien-Achsen, Hover-Tooltips, Text in Text-Tokens.
 * Simulierte Daten werden **im Diagramm** als Simulation gekennzeichnet.
 */
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { normalCdf, normalPdf } from '@/domain/statistics/descriptive';
import { formatFraction } from '@/domain/statistics/reference';
import { fromMm, formatLength, formatNumber, formatPercent, type LengthUnit } from '@/domain/units';
import { useLocale, useT } from '@/i18n';
import { currentTheme, seriesColor } from '@/rendering/palette';

export function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => setW(Math.max(260, Math.floor(entries[0]!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

const M = { top: 22, right: 16, bottom: 34, left: 16 };

function niceTicks(min: number, max: number, count = 6): number[] {
  const span = max - min;
  const raw = span / count;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => span / s <= count) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(Number(v.toFixed(10)));
  return out;
}

export function Tooltip({ x, y, width, children }: { x: number; y: number; width: number; children: ReactNode }) {
  const left = Math.min(Math.max(x + 12, 4), width - 190);
  return (
    <div className="chart-tip" style={{ left, top: Math.max(0, y - 10) }} role="presentation">
      {children}
    </div>
  );
}

export function ChartFrame({ title, subtitle, simulated, children }: { title: string; subtitle?: string; simulated?: boolean; children: ReactNode }) {
  const t = useT().statistics.charts;
  return (
    <figure className="chart">
      <figcaption>
        <span className="chart-title">{title}</span>
        {simulated && <span className="badge info">{t.simulation}</span>}
        {subtitle && <span className="chart-sub">{subtitle}</span>}
      </figcaption>
      {children}
    </figure>
  );
}

/** Dichte einer Normalverteilung (Modell aus Mittelwert ± SD) mit optionaler Markierung. */
export function DensityChart({ meanMm, sdMm, valueMm, unit, height = 200, label }: { meanMm: number; sdMm: number; valueMm?: number; unit: LengthUnit; height?: number; label: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const t = useT().statistics.charts;
  const locale = useLocale();
  const color = seriesColor(0, currentTheme());
  const clipId = useId().replace(/:/g, '');
  const lo = Math.min(meanMm - 4 * sdMm, valueMm ?? Infinity);
  const hi = Math.max(meanMm + 4 * sdMm, valueMm ?? -Infinity);
  const pad = (hi - lo) * 0.04;
  const x0 = lo - pad;
  const x1 = hi + pad;
  const iw = width - M.left - M.right;
  const ih = height - M.top - M.bottom;
  const peak = normalPdf(meanMm, meanMm, sdMm);
  const sx = (v: number) => M.left + ((v - x0) / (x1 - x0)) * iw;
  const sy = (d: number) => M.top + ih - (d / peak) * ih * 0.92;
  const path = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 160; i++) {
      const v = x0 + ((x1 - x0) * i) / 160;
      pts.push(`${i === 0 ? 'M' : 'L'}${sx(v).toFixed(1)},${sy(normalPdf(v, meanMm, sdMm)).toFixed(1)}`);
    }
    return pts.join(' ');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [x0, x1, meanMm, sdMm, width, height]);
  const area = `${path} L${sx(x1)},${M.top + ih} L${sx(x0)},${M.top + ih} Z`;
  const ticks = niceTicks(fromMm(x0, unit), fromMm(x1, unit), Math.max(3, Math.floor(iw / 80)));
  const toMmU = (v: number) => (unit === 'cm' ? v * 10 : unit === 'in' ? v * 25.4 : v);

  return (
    <div ref={ref} className="chart-body" style={{ height }}>
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={label}
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const px = e.clientX - r.left;
          if (px < M.left || px > width - M.right) return setHover(null);
          setHover(x0 + ((px - M.left) / iw) * (x1 - x0));
        }}
        onMouseLeave={() => setHover(null)}
      >
        <defs>
          <clipPath id={`below-${clipId}`}>
            <rect x={0} y={0} width={valueMm !== undefined ? sx(valueMm) : 0} height={height} />
          </clipPath>
        </defs>
        <line x1={M.left} x2={width - M.right} y1={M.top + ih} y2={M.top + ih} className="axis" />
        {ticks.map((t) => (
          <g key={t}>
            <line x1={sx(toMmU(t))} x2={sx(toMmU(t))} y1={M.top + ih} y2={M.top + ih + 4} className="axis" />
            <text x={sx(toMmU(t))} y={height - 12} textAnchor="middle" className="tick">
              {formatNumber(t, unit === 'in' ? 1 : 0)}
            </text>
          </g>
        ))}
        <path d={area} fill={color} opacity={0.1} />
        {valueMm !== undefined && <path d={area} fill={color} opacity={0.18} clipPath={`url(#below-${clipId})`} />}
        <path d={path} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        <line x1={sx(meanMm)} x2={sx(meanMm)} y1={sy(peak)} y2={M.top + ih} className="ref-line" />
        <text x={sx(meanMm)} y={M.top - 8} textAnchor="middle" className="tick">
          {t.mean}
        </text>
        {valueMm !== undefined && (
          <g>
            <line x1={sx(valueMm)} x2={sx(valueMm)} y1={M.top} y2={M.top + ih} className="marker-line" />
            <circle cx={sx(valueMm)} cy={sy(normalPdf(valueMm, meanMm, sdMm))} r={5} fill={color} stroke="var(--surface)" strokeWidth={2} />
          </g>
        )}
        {hover !== null && <line x1={sx(hover)} x2={sx(hover)} y1={M.top} y2={M.top + ih} className="crosshair" />}
      </svg>
      {hover !== null && (
        <Tooltip x={sx(hover)} y={M.top} width={width}>
          <strong>{formatLength(hover, unit)}</strong>
          <span>{t.fractionSmaller(formatFraction(normalCdf(hover, meanMm, sdMm), locale))}</span>
        </Tooltip>
      )}
    </div>
  );
}

export interface Bin {
  from: number;
  to: number;
  count: number;
}

export function binValues(values: readonly number[], binWidth: number): Bin[] {
  if (values.length === 0) return [];
  const min = Math.floor(Math.min(...values) / binWidth) * binWidth;
  const max = Math.ceil(Math.max(...values) / binWidth) * binWidth;
  const n = Math.max(1, Math.round((max - min) / binWidth));
  const bins: Bin[] = Array.from({ length: n }, (_, i) => ({ from: min + i * binWidth, to: min + (i + 1) * binWidth, count: 0 }));
  for (const v of values) bins[Math.min(n - 1, Math.floor((v - min) / binWidth))]!.count++;
  return bins;
}

export function Histogram({ values, binWidthMm, unit, highlightMm, height = 220, label }: { values: readonly number[]; binWidthMm: number; unit: LengthUnit; highlightMm?: number; height?: number; label: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const bins = useMemo(() => binValues(values, binWidthMm), [values, binWidthMm]);
  const t = useT().statistics.charts;
  const color = seriesColor(0, currentTheme());
  if (bins.length === 0) return <div ref={ref} className="chart-body empty small">{t.noData}</div>;
  const x0 = bins[0]!.from;
  const x1 = bins[bins.length - 1]!.to;
  const maxC = Math.max(...bins.map((b) => b.count));
  const iw = width - M.left - M.right;
  const ih = height - M.top - M.bottom;
  const sx = (v: number) => M.left + ((v - x0) / (x1 - x0)) * iw;
  const bw = iw / bins.length;
  const barW = Math.min(24, Math.max(1, bw - 2));
  const ticks = niceTicks(fromMm(x0, unit), fromMm(x1, unit), Math.max(3, Math.floor(iw / 80)));
  const toMmU = (v: number) => (unit === 'cm' ? v * 10 : unit === 'in' ? v * 25.4 : v);
  const r = Math.min(4, barW / 2);
  return (
    <div ref={ref} className="chart-body" style={{ height }}>
      <svg width={width} height={height} role="img" aria-label={label} onMouseLeave={() => setHover(null)}>
        <line x1={M.left} x2={width - M.right} y1={M.top + ih} y2={M.top + ih} className="axis" />
        {bins.map((b, i) => {
          const h = (b.count / maxC) * ih;
          const x = sx(b.from) + (bw - barW) / 2;
          const y = M.top + ih - h;
          const rr = Math.min(r, h);
          return (
            <g key={i} onMouseEnter={() => setHover(i)}>
              <rect x={sx(b.from)} y={M.top} width={bw} height={ih} fill="transparent" />
              {h > 0 && (
                <path
                  d={`M${x},${M.top + ih} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + barW - rr} Q${x + barW},${y} ${x + barW},${y + rr} V${M.top + ih} Z`}
                  fill={color}
                  opacity={hover === null || hover === i ? 0.9 : 0.55}
                />
              )}
            </g>
          );
        })}
        {ticks.map((t) => (
          <text key={t} x={sx(toMmU(t))} y={height - 12} textAnchor="middle" className="tick">
            {formatNumber(t, unit === 'in' ? 1 : 0)}
          </text>
        ))}
        {highlightMm !== undefined && highlightMm >= x0 && highlightMm <= x1 && (
          <g>
            <line x1={sx(highlightMm)} x2={sx(highlightMm)} y1={M.top} y2={M.top + ih} className="marker-line" />
            <text x={sx(highlightMm)} y={M.top - 8} textAnchor="middle" className="tick strong">
              {t.currentModel}
            </text>
          </g>
        )}
      </svg>
      {hover !== null && bins[hover] && (
        <Tooltip x={sx(bins[hover]!.from + binWidthMm / 2)} y={M.top} width={width}>
          <strong>
            {formatLength(bins[hover]!.from, unit)} – {formatLength(bins[hover]!.to, unit)}
          </strong>
          <span>{t.simulatedCases(formatNumber(bins[hover]!.count, 0), formatPercent(bins[hover]!.count / values.length, 1))}</span>
        </Tooltip>
      )}
    </div>
  );
}

export function Scatter({ points, unit, highlight, height = 280, label }: { points: readonly [number, number][]; unit: LengthUnit; highlight?: [number, number]; height?: number; label: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const t = useT().statistics.charts;
  const color = seriesColor(0, currentTheme());
  const ml = 44;
  const all = highlight ? [...points, highlight] : points;
  if (all.length === 0) return <div ref={ref} className="chart-body empty small">{t.noData}</div>;
  const xs = all.map((p) => p[0]);
  const ys = all.map((p) => p[1]);
  const [x0, x1] = [Math.min(...xs) - 5, Math.max(...xs) + 5];
  const [y0, y1] = [Math.min(...ys) - 5, Math.max(...ys) + 5];
  const iw = width - ml - M.right;
  const ih = height - M.top - M.bottom;
  const sx = (v: number) => ml + ((v - x0) / (x1 - x0)) * iw;
  const sy = (v: number) => M.top + ih - ((v - y0) / (y1 - y0)) * ih;
  const xt = niceTicks(fromMm(x0, unit), fromMm(x1, unit), Math.max(3, Math.floor(iw / 80)));
  const yt = niceTicks(fromMm(y0, unit), fromMm(y1, unit), 5);
  const toMmU = (v: number) => (unit === 'cm' ? v * 10 : unit === 'in' ? v * 25.4 : v);
  return (
    <div ref={ref} className="chart-body" style={{ height }}>
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={label}
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const mx = e.clientX - r.left;
          const my = e.clientY - r.top;
          let best = -1;
          let bd = 144; // 12 px Trefferradius
          points.forEach((p, i) => {
            const d = (sx(p[0]) - mx) ** 2 + (sy(p[1]) - my) ** 2;
            if (d < bd) {
              bd = d;
              best = i;
            }
          });
          setHover(best >= 0 ? best : null);
        }}
        onMouseLeave={() => setHover(null)}
      >
        {yt.map((t) => (
          <g key={`y${t}`}>
            <line x1={ml} x2={width - M.right} y1={sy(toMmU(t))} y2={sy(toMmU(t))} className="grid" />
            <text x={ml - 6} y={sy(toMmU(t)) + 4} textAnchor="end" className="tick">
              {formatNumber(t, unit === 'in' ? 1 : 0)}
            </text>
          </g>
        ))}
        {xt.map((t) => (
          <text key={`x${t}`} x={sx(toMmU(t))} y={height - 12} textAnchor="middle" className="tick">
            {formatNumber(t, unit === 'in' ? 1 : 0)}
          </text>
        ))}
        <text x={4} y={M.top - 8} className="tick">
          {t.circumferenceAxis(unit)}
        </text>
        {points.map((p, i) => (
          <circle key={i} cx={sx(p[0])} cy={sy(p[1])} r={2.2} fill={color} opacity={0.35} />
        ))}
        {hover !== null && points[hover] && <circle cx={sx(points[hover]![0])} cy={sy(points[hover]![1])} r={5} fill={color} stroke="var(--surface)" strokeWidth={2} />}
        {highlight && (
          <g>
            <circle cx={sx(highlight[0])} cy={sy(highlight[1])} r={6} className="highlight-dot" />
            <text x={sx(highlight[0]) + 10} y={sy(highlight[1]) - 8} className="tick strong">
              {t.currentModel}
            </text>
          </g>
        )}
      </svg>
      {hover !== null && points[hover] && (
        <Tooltip x={sx(points[hover]![0])} y={sy(points[hover]![1])} width={width}>
          <strong>{t.simulatedCase}</strong>
          <span>{t.lengthAndCircumference(formatLength(points[hover]![0], unit), formatLength(points[hover]![1], unit))}</span>
        </Tooltip>
      )}
    </div>
  );
}
