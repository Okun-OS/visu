/**
 * Eingabe und Anzeige von Werten einer Wettbewerbsmetrik in der gewählten Einheit.
 * Gespeichert wird immer in der Basiseinheit (mm, mm³, Verhältnis oder frei).
 */
import { metricUnit, type Competition } from '@/domain/competition/competition';
import { formatLength, formatNumber, formatPercent, formatVolume, fromMm, lengthUnitFor, parseDecimal, toMm, type UnitSystem } from '@/domain/units';

const CUBIC_INCH_MM3 = 16387.064;

/** Anzeige eines Werts der Metrik in der gewählten Einheit. */
export function formatMetricValue(c: Pick<Competition, 'metric'>, v: number, unitSystem: UnitSystem): string {
  switch (metricUnit(c.metric)) {
    case 'mm':
      return formatLength(v, lengthUnitFor(unitSystem));
    case 'mm3':
      return formatVolume(v, unitSystem);
    case 'ratio':
      return formatPercent(v, 2);
    case 'custom':
      return `${formatNumber(v, 2)}${c.metric.kind === 'custom' && c.metric.unit ? ` ${c.metric.unit}` : ''}`;
  }
}

/** Einheit für die Eingabe eines Werts der Metrik (z. B. „cm“, „ml“, „%“). */
export function metricInputUnit(c: Pick<Competition, 'metric'>, unitSystem: UnitSystem): string {
  switch (metricUnit(c.metric)) {
    case 'mm':
      return lengthUnitFor(unitSystem);
    case 'mm3':
      return unitSystem === 'imperial' ? 'in³' : 'ml';
    case 'ratio':
      return '%';
    case 'custom':
      return c.metric.kind === 'custom' ? c.metric.unit : '';
  }
}

/** Eingabetext → Wert in der Basiseinheit der Metrik; `null` bei leerer oder ungültiger Eingabe. */
export function parseMetricInput(c: Pick<Competition, 'metric'>, text: string, unitSystem: UnitSystem): number | null {
  const n = parseDecimal(text);
  if (n === null) return null;
  switch (metricUnit(c.metric)) {
    case 'mm':
      return toMm(n, lengthUnitFor(unitSystem));
    case 'mm3':
      return n * (unitSystem === 'imperial' ? CUBIC_INCH_MM3 : 1000);
    case 'ratio':
      return n / 100;
    case 'custom':
      return n;
  }
}

/** Datum und Uhrzeit (kurz) in der Schreibweise der gewählten Sprache. */
export function formatDateTimeShort(iso: string, tag: string): string {
  return new Date(iso).toLocaleString(tag, { dateStyle: 'short', timeStyle: 'short' });
}

/** Länge kompakt (ganze Zahl, wenn möglich), z. B. Klassengrenzen „170 cm“. */
export function formatLengthCompact(mm: number, unitSystem: UnitSystem): string {
  const unit = lengthUnitFor(unitSystem);
  const v = fromMm(mm, unit);
  return formatLength(mm, unit, { decimals: Math.abs(v - Math.round(v)) < 1e-9 ? 0 : unit === 'in' ? 2 : 1 });
}

/** Zahl für ein Eingabefeld (ohne Tausendertrennung), Dezimalzeichen nach Sprache. */
export function inputNumber(v: number, sep: string): string {
  return String(Number(v.toFixed(2))).replace('.', sep);
}

/** Text der Klassengrenzen ↔ Grenzen in mm. */
export function boundariesToText(boundariesMm: readonly number[], unitSystem: UnitSystem, sep: string): string {
  return boundariesMm.map((mm) => inputNumber(fromMm(mm, lengthUnitFor(unitSystem)), sep)).join('; ');
}

export function parseBoundaries(text: string, unitSystem: UnitSystem): number[] | null {
  const parts = text.split(/[;\s]+/).filter((p) => p.length > 0);
  const out: number[] = [];
  for (const p of parts) {
    const n = parseDecimal(p);
    if (n === null) return null;
    // auf 0,1 mm runden – nur gegen Gleitkomma-Rauschen der Einheitenumrechnung
    out.push(Math.round(toMm(n, lengthUnitFor(unitSystem)) * 10) / 10);
  }
  return out;
}
