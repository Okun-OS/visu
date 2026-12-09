/**
 * Statistik-Dashboard: reine Hilfslogik ohne UI (ADR-0003, ADR-0008).
 *
 * - Je Person und Kennzahl den eingegebenen Wert bestimmen (nie aus einem anderen Zustand ableiten).
 * - Penis-Kennzahlen nur bei passendem Messprotokoll einordnen (`datasetCompatibility`); bei „nicht vergleichbar“
 *   wird der Wert gezeigt, aber ohne Anteil. Grundlage: Normalverteilungsannahme der Datensätze.
 * - Körpermaße empirisch aus ANSUR II (Perzentile P0–P100, keine Verteilungsannahme).
 * - Hilfen für die Diagramme (Wertebereich, Dichtekurve, Histogramm, Achsenteilung, Beschriftungszeilen).
 *
 * Alles rein beschreibend: Es gibt keine Bewertung, keine Norm- und keine medizinische Aussage.
 */
import type { Locale } from '../i18n/locale';
import { LOCALE_TAG } from '../i18n/locale';
import { effectiveFootLength, shoeSizeFromFootLength } from '../body/feet';
import type { PenileState, ProfileContent } from '../measurement/schema';
import { withState } from '../measurement/states';
import { fromMm, formatPercent, KG_PER_LB, toMm, type LengthUnit, type UnitSystem } from '../units';
import { BODY_STATS, empiricalFractionBelow, type BodyMeasureId, type BodyMeasureStats } from './anthropometry';
import { datasetById, type DatasetMeasure, type ReferenceDataset } from './datasets';
import { normalCdf, normalPdf } from './descriptive';
import { datasetCompatibility, placement, valueForMeasure, type Compatibility } from './reference';

// ------------------------------------------------------------------ Kennzahlen --

export type PenisMetricId = 'erectLength' | 'erectGirth' | 'flaccidLength' | 'flaccidGirth' | 'stretchedLength';
export type MetricId = PenisMetricId | BodyMeasureId;
/** Wählbare Referenz für Penis-Kennzahlen (Herbenick nur für erigierte Maße). */
export type PenisReference = 'veale2015' | 'herbenick2014';

export interface PenisMetricDef {
  id: PenisMetricId;
  kind: 'penis';
  state: PenileState;
  measure: DatasetMeasure;
  /** Datensatz-IDs je Referenz; Veale ist immer vorhanden. */
  datasets: { veale2015: string; herbenick2014?: string };
}

export interface BodyMetricDef {
  id: BodyMeasureId;
  kind: 'body';
  stats: BodyMeasureStats;
}

export type MetricDef = PenisMetricDef | BodyMetricDef;

export const PENIS_METRICS: readonly PenisMetricDef[] = [
  { id: 'erectLength', kind: 'penis', state: 'erect', measure: 'length', datasets: { veale2015: 'veale2015-erect-length', herbenick2014: 'herbenick2014-erect-length' } },
  { id: 'erectGirth', kind: 'penis', state: 'erect', measure: 'circumference', datasets: { veale2015: 'veale2015-erect-circumference', herbenick2014: 'herbenick2014-erect-circumference' } },
  { id: 'flaccidLength', kind: 'penis', state: 'flaccid', measure: 'length', datasets: { veale2015: 'veale2015-flaccid-length' } },
  { id: 'flaccidGirth', kind: 'penis', state: 'flaccid', measure: 'circumference', datasets: { veale2015: 'veale2015-flaccid-circumference' } },
  { id: 'stretchedLength', kind: 'penis', state: 'stretched', measure: 'length', datasets: { veale2015: 'veale2015-stretched-length' } },
];

export const BODY_METRIC_IDS: readonly BodyMeasureId[] = ['stature', 'inseam', 'hipHeight', 'footLength', 'weight'];

export const BODY_METRICS: readonly BodyMetricDef[] = BODY_METRIC_IDS.map((id) => ({ id, kind: 'body', stats: BODY_STATS[id] }));

export const ALL_METRICS: readonly MetricDef[] = [...PENIS_METRICS, ...BODY_METRICS];

export function metricById(id: MetricId): MetricDef {
  const m = ALL_METRICS.find((x) => x.id === id);
  if (!m) throw new Error(`Unbekannte Kennzahl: ${id}`);
  return m;
}

/** Größenart einer Kennzahl: Länge (mm) oder Masse (kg). */
export type Quantity = 'length' | 'mass';

export function quantityOf(metric: MetricDef): Quantity {
  return metric.kind === 'body' && metric.stats.unit === 'kg' ? 'mass' : 'length';
}

/** Referenzdatensatz einer Penis-Kennzahl; ohne Herbenick-Daten gilt Veale. */
export function referenceDataset(metric: PenisMetricDef, ref: PenisReference): ReferenceDataset {
  const id = (ref === 'herbenick2014' ? metric.datasets.herbenick2014 : undefined) ?? metric.datasets.veale2015;
  const d = datasetById(id);
  if (!d) throw new Error(`Datensatz fehlt: ${id}`);
  return d;
}

// --------------------------------------------------------------- Referenzverteilung --

export type ReferenceDistribution =
  | { kind: 'normal'; mean: number; sd: number; n: number }
  | { kind: 'empirical'; mean: number; n: number; percentiles: readonly number[]; histogram: BodyMeasureStats['histogram'] };

export function normalReference(d: ReferenceDataset): ReferenceDistribution {
  return { kind: 'normal', mean: d.distribution.meanMm, sd: d.distribution.sdMm, n: d.sampleSize };
}

export function empiricalReference(s: BodyMeasureStats): ReferenceDistribution {
  return { kind: 'empirical', mean: s.mean, n: s.n, percentiles: s.percentiles, histogram: s.histogram };
}

/** Anteil der Referenzgruppe mit kleinerem Wert (0 … 1) – Normalverteilungsannahme bzw. empirisch. */
export function fractionBelow(dist: ReferenceDistribution, value: number): number {
  return dist.kind === 'normal' ? normalCdf(value, dist.mean, dist.sd) : empiricalFractionBelow(dist, value);
}

// ---------------------------------------------------------------------- Personen --

export interface DashboardPerson {
  /** `draft` für den Studio-Entwurf, sonst Profil-ID. */
  id: string;
  name: string;
  isDraft: boolean;
  content: ProfileContent;
}

export const DRAFT_ID = 'draft';

/**
 * Personenliste: Studio-Entwurf zuerst, danach gespeicherte Profile. Ist der Entwurf aus einem gespeicherten
 * Profil geladen, ersetzt er dieses (sonst erschiene dieselbe Person doppelt).
 */
export function dashboardPersons(
  draft: { alias: string; content: ProfileContent; profileId: string | null },
  saved: readonly { id: string; alias: string; content: ProfileContent }[],
  draftFallbackName: string,
): DashboardPerson[] {
  const alias = draft.alias.trim();
  return [
    { id: DRAFT_ID, name: alias || draftFallbackName, isDraft: true, content: draft.content },
    ...saved.filter((p) => p.id !== draft.profileId).map((p) => ({ id: p.id, name: p.alias, isDraft: false, content: p.content })),
  ];
}

/** Einordnung eines Personenwerts für eine Kennzahl. */
export interface Reading {
  personId: string;
  name: string;
  isDraft: boolean;
  /** mm bzw. kg. */
  value: number;
  /** Anteil der Referenzgruppe mit kleinerem Wert; `null`, wenn nicht vergleichbar. */
  fractionBelow: number | null;
  compatibility: Compatibility;
  reasons: string[];
  /** Fußlänge nur aus der Schuhgröße genähert. */
  approximate: boolean;
  /** Eingegebene Schuhgröße (wenn die Fußlänge daraus genähert ist). */
  shoeSize?: { system: 'eu' | 'uk' | 'us'; size: number };
  /** Rand der Normalverteilung (|z| > 2,5) bzw. außerhalb des beobachteten Bereichs (empirisch). */
  edge: 'none' | 'tail' | 'outside';
}

/** Eingegebener Penis-Wert im Zustand der Kennzahl samt Inhalt in diesem Zustand, sonst `null`. */
export function penisValue(content: ProfileContent, metric: PenisMetricDef): { valueMm: number; stateContent: ProfileContent } | null {
  const sc = withState(content, metric.state);
  if (!sc) return null;
  const v = valueForMeasure(sc, metric.measure);
  return v === undefined ? null : { valueMm: v, stateContent: sc };
}

export function penisReading(person: DashboardPerson, metric: PenisMetricDef, dataset: ReferenceDataset, locale: Locale = 'de'): Reading | null {
  const pv = penisValue(person.content, metric);
  if (!pv) return null;
  const proto = pv.stateContent.measurementProtocol;
  const compat = datasetCompatibility(dataset, proto, pv.stateContent.shape.curvatureDeg, locale);
  const usable = compat.compatibility !== 'incompatible';
  const pl = usable ? placement(pv.valueMm, dataset) : null;
  return {
    personId: person.id,
    name: person.name,
    isDraft: person.isDraft,
    value: pv.valueMm,
    fractionBelow: pl ? pl.fractionBelow : null,
    compatibility: compat.compatibility,
    reasons: compat.reasons,
    approximate: false,
    edge: pl?.inTail ? 'tail' : 'none',
  };
}

/** Eingegebener Körperwert (mm bzw. kg); Fußlänge notfalls aus der Schuhgröße genähert. */
export function bodyValue(content: ProfileContent, id: BodyMeasureId): { value: number; approximate: boolean } | null {
  const b = content.bodyParameters;
  const plain = (v: number | undefined) => (v === undefined ? null : { value: v, approximate: false });
  switch (id) {
    case 'stature':
      return plain(b.heightMm);
    case 'inseam':
      return plain(b.legLengthMm);
    case 'hipHeight':
      return plain(b.hipHeightMm);
    case 'weight':
      return plain(b.weightKg);
    case 'footLength': {
      const f = effectiveFootLength(b);
      return f ? { value: f.mm, approximate: f.source === 'shoeSize' } : null;
    }
  }
}

export function bodyReading(person: DashboardPerson, metric: BodyMetricDef): Reading | null {
  const bv = bodyValue(person.content, metric.id);
  if (!bv) return null;
  const s = metric.stats;
  const outside = bv.value < s.min || bv.value > s.max;
  const shoe = bv.approximate ? person.content.bodyParameters.shoeSize : undefined;
  return {
    personId: person.id,
    name: person.name,
    isDraft: person.isDraft,
    value: bv.value,
    fractionBelow: empiricalFractionBelow(s, bv.value),
    compatibility: 'compatible',
    reasons: [],
    approximate: bv.approximate,
    ...(shoe ? { shoeSize: { system: shoe.system, size: shoe.size } } : {}),
    edge: outside ? 'outside' : 'none',
  };
}

export interface MetricView {
  metric: MetricDef;
  dist: ReferenceDistribution;
  /** Nur bei Penis-Kennzahlen. */
  dataset?: ReferenceDataset;
  /** Einordnungen aller Personen mit Wert, in Reihenfolge der Personenliste. */
  readings: Reading[];
}

/** Referenzverteilung und Einordnungen aller Personen für eine Kennzahl. */
export function metricView(metric: MetricDef, persons: readonly DashboardPerson[], ref: PenisReference, locale: Locale = 'de'): MetricView {
  if (metric.kind === 'penis') {
    const dataset = referenceDataset(metric, ref);
    const readings = persons.map((p) => penisReading(p, metric, dataset, locale)).filter((r): r is Reading => r !== null);
    return { metric, dist: normalReference(dataset), dataset, readings };
  }
  const readings = persons.map((p) => bodyReading(p, metric)).filter((r): r is Reading => r !== null);
  return { metric, dist: empiricalReference(metric.stats), readings };
}

/** Rangfolge (größter Wert zuerst, bei Gleichstand nach Name). */
export function ranking(readings: readonly Reading[]): Reading[] {
  return [...readings].sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
}

/** Punkte „Körpergröße gegen Länge“ – nur Personen mit beiden Werten im gewählten Zustand. */
export function heightLengthPoints(persons: readonly DashboardPerson[], state: PenileState): { points: { personId: string; name: string; isDraft: boolean; heightMm: number; lengthMm: number }[]; missing: number } {
  const metric = PENIS_METRICS.find((m) => m.state === state && m.measure === 'length');
  const points: { personId: string; name: string; isDraft: boolean; heightMm: number; lengthMm: number }[] = [];
  let missing = 0;
  for (const p of persons) {
    const h = p.content.bodyParameters.heightMm;
    const l = metric ? penisValue(p.content, metric) : null;
    if (h === undefined || !l) missing++;
    else points.push({ personId: p.id, name: p.name, isDraft: p.isDraft, heightMm: h, lengthMm: l.valueMm });
  }
  return { points, missing };
}

// ------------------------------------------------------------------- Darstellung --

/** Anteil als Formulierung ohne Scheingenauigkeit: ganze Prozent, an den Rändern eine Nachkommastelle bzw. Grenze. */
export function fractionPhrase(f: number, locale: Locale = 'de'): { qualifier: 'about' | 'lessThan' | 'moreThan'; percent: string } {
  const tag = LOCALE_TAG[locale];
  if (f < 0.001) return { qualifier: 'lessThan', percent: formatPercent(0.001, 1, tag) };
  if (f > 0.999) return { qualifier: 'moreThan', percent: formatPercent(0.999, 1, tag) };
  const decimals = f < 0.01 || f > 0.99 ? 1 : 0;
  return { qualifier: 'about', percent: formatPercent(f, decimals, tag) };
}

/** Anzeigewert (cm/in bzw. kg/lb) aus dem gespeicherten Wert (mm bzw. kg). */
export function toDisplay(value: number, quantity: Quantity, system: UnitSystem): number {
  if (quantity === 'mass') return system === 'imperial' ? value / KG_PER_LB : value;
  return fromMm(value, displayLengthUnit(system));
}

/** Umkehrung von `toDisplay`. */
export function fromDisplay(value: number, quantity: Quantity, system: UnitSystem): number {
  if (quantity === 'mass') return system === 'imperial' ? value * KG_PER_LB : value;
  return toMm(value, displayLengthUnit(system));
}

export function displayLengthUnit(system: UnitSystem): LengthUnit {
  return system === 'imperial' ? 'in' : 'cm';
}

export function displayUnitLabel(quantity: Quantity, system: UnitSystem): string {
  if (quantity === 'mass') return system === 'imperial' ? 'lb' : 'kg';
  return displayLengthUnit(system);
}

/** Ungefähre EU-Schuhgröße zu einer Fußlänge (Näherung, siehe domain/body/feet.ts). */
export function approxEuShoeSize(footMm: number): number {
  return shoeSizeFromFootLength('eu', footMm);
}

/** Gerundete, „schöne“ Achsenteilung im Bereich [min, max]. */
export function niceTicks(min: number, max: number, count = 5): number[] {
  const span = max - min;
  if (!(span > 0) || !Number.isFinite(span)) return [];
  const raw = span / Math.max(1, count);
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => span / s <= count) ?? raw * 2;
  const out: number[] = [];
  for (let v = Math.ceil(min / step - 1e-9) * step; v <= max + 1e-9; v += step) out.push(Number(v.toFixed(10)));
  return out;
}

/** Sichtbarer Wertebereich eines Verteilungsdiagramms; schließt alle Personenwerte ein. */
export function chartDomain(dist: ReferenceDistribution, values: readonly number[]): [number, number] {
  let lo: number;
  let hi: number;
  if (dist.kind === 'normal') {
    lo = dist.mean - 3.5 * dist.sd;
    hi = dist.mean + 3.5 * dist.sd;
  } else {
    lo = dist.histogram.start;
    hi = dist.histogram.start + dist.histogram.width * dist.histogram.counts.length;
  }
  for (const v of values) {
    if (!Number.isFinite(v)) continue;
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  const pad = (hi - lo) * 0.03;
  return [Math.max(0, lo - pad), hi + pad];
}

/** Stützpunkte der Dichtekurve (x, Dichte) im Bereich [x0, x1]. */
export function densityPoints(mean: number, sd: number, x0: number, x1: number, steps = 120): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const x = x0 + ((x1 - x0) * i) / steps;
    out.push([x, normalPdf(x, mean, sd)]);
  }
  return out;
}

export interface HistogramBar {
  from: number;
  to: number;
  count: number;
  /** Anteil an allen Messwerten (0 … 1). */
  share: number;
}

export function histogramBars(h: BodyMeasureStats['histogram']): HistogramBar[] {
  const total = h.counts.reduce((a, b) => a + b, 0);
  return h.counts.map((count, i) => ({ from: h.start + i * h.width, to: h.start + (i + 1) * h.width, count, share: total > 0 ? count / total : 0 }));
}

export interface LabelItem {
  key: string;
  /** Ankerposition (px), Beschriftung wird darüber zentriert. */
  x: number;
  /** Breite der Beschriftung (px). */
  width: number;
  /** Kleinere Zahl = wichtiger (bekommt zuerst einen Platz). */
  priority: number;
}

export interface PlacedLabel {
  key: string;
  /** Zeile (0 = oberste) oder `null`, wenn kein Platz – dann nur Tooltip/Tabelle. */
  row: number | null;
  /** Linke Kante der Beschriftung (px), in [minX, maxX − width] gehalten. */
  left: number;
}

/**
 * Verteilt Beschriftungen ohne Überlappung auf höchstens `rows` Zeilen über dem Diagramm (gierig, nach Priorität,
 * dann von links). Von jeder Beschriftung führt eine senkrechte Linie bei `x` nach unten durch alle tieferen Zeilen;
 * Beschriftungen tieferer Zeilen dürfen diese Linien nicht überdecken (und umgekehrt).
 * Beschriftungen, die nirgends passen, erhalten `row: null`.
 */
export function layoutLabels(items: readonly LabelItem[], opts: { rows: number; minX: number; maxX: number; gap?: number }): PlacedLabel[] {
  const gap = opts.gap ?? 6;
  const lineGap = 3;
  const n = Math.max(0, opts.rows);
  const labels: [number, number][][] = Array.from({ length: n }, () => []);
  const leaders: number[][] = Array.from({ length: n }, () => []);
  const order = [...items].sort((a, b) => a.priority - b.priority || a.x - b.x);
  const placed = new Map<string, PlacedLabel>();
  const clamp = (left: number, w: number) => Math.min(Math.max(left, opts.minX), Math.max(opts.minX, opts.maxX - w));
  for (const it of order) {
    // Kandidaten: zentriert über der Linie, sonst links- bzw. rechtsbündig an der Linie
    const candidates = [it.x - it.width / 2, it.x - 4, it.x - it.width + 4].map((l) => clamp(l, it.width));
    let row: number | null = null;
    let left = candidates[0]!;
    for (let r = 0; r < n && row === null; r++) {
      let ownLeaderFree = true;
      for (let q = r + 1; q < n && ownLeaderFree; q++) ownLeaderFree = labels[q]!.every(([a, b]) => it.x < a - lineGap || it.x > b + lineGap);
      if (!ownLeaderFree) continue;
      for (const l of candidates) {
        const right = l + it.width;
        const freeOfLabels = labels[r]!.every(([a, b]) => right + gap <= a || l >= b + gap);
        const freeOfLeaders = leaders[r]!.every((x) => x < l - lineGap || x > right + lineGap);
        if (freeOfLabels && freeOfLeaders) {
          row = r;
          left = l;
          labels[r]!.push([l, right]);
          for (let q = r + 1; q < n; q++) leaders[q]!.push(it.x);
          break;
        }
      }
    }
    placed.set(it.key, { key: it.key, row, left });
  }
  return items.map((it) => placed.get(it.key)!);
}
