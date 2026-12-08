/**
 * Einheiten und Umrechnung.
 *
 * Grundregel (ADR-0005): Intern wird ausschließlich in Millimetern (Länge),
 * Kubikmillimetern (Volumen) und Kilogramm (Masse) gerechnet und gespeichert.
 * Umrechnungen betreffen nur Ein- und Ausgabe. Gespeicherte Werte werden nie gerundet.
 */

/** 1 inch = 25,4 mm (exakt, internationale Yard-and-Pound-Vereinbarung 1959). */
export const MM_PER_INCH = 25.4;
export const MM_PER_CM = 10;
export const MM3_PER_ML = 1000;
export const MM3_PER_CUBIC_INCH = MM_PER_INCH ** 3;
export const KG_PER_LB = 0.45359237; // exakt (Definition)

export type LengthUnit = 'mm' | 'cm' | 'in';
export type UnitSystem = 'metric' | 'imperial';

export const LENGTH_UNIT_LABEL: Record<LengthUnit, string> = {
  mm: 'mm',
  cm: 'cm',
  in: 'in',
};

/** Bevorzugte Längeneinheit eines Einheitensystems für Körpermaße am Modell. */
export function lengthUnitFor(system: UnitSystem): LengthUnit {
  return system === 'imperial' ? 'in' : 'cm';
}

export function toMm(value: number, unit: LengthUnit): number {
  switch (unit) {
    case 'mm':
      return value;
    case 'cm':
      return value * MM_PER_CM;
    case 'in':
      return value * MM_PER_INCH;
  }
}

export function fromMm(mm: number, unit: LengthUnit): number {
  switch (unit) {
    case 'mm':
      return mm;
    case 'cm':
      return mm / MM_PER_CM;
    case 'in':
      return mm / MM_PER_INCH;
  }
}

/** Standard-Nachkommastellen für die Anzeige (nur Darstellung). */
export const DISPLAY_DECIMALS: Record<LengthUnit, number> = { mm: 0, cm: 1, in: 2 };

/** Schrittweite für Eingabeelemente je Einheit (nur Bedienung, keine Rundung der Daten). */
export const INPUT_STEP: Record<LengthUnit, number> = { mm: 1, cm: 0.1, in: 0.05 };

/**
 * Standard-Zahlenformat (BCP-47), wird von der Oberfläche bei Sprachwechsel gesetzt.
 * Betrifft nur die Darstellung, nie gespeicherte Werte.
 */
let defaultNumberLocale = 'de-DE';
export function setDefaultNumberLocale(tag: string): void {
  defaultNumberLocale = tag;
}
export function getDefaultNumberLocale(): string {
  return defaultNumberLocale;
}

const numberFormatCache = new Map<string, Intl.NumberFormat>();
function nf(decimals: number, locale: string): Intl.NumberFormat {
  const key = `${locale}|${decimals}`;
  let f = numberFormatCache.get(key);
  if (!f) {
    f = new Intl.NumberFormat(locale, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    numberFormatCache.set(key, f);
  }
  return f;
}

export interface FormatOptions {
  decimals?: number;
  withUnit?: boolean;
  locale?: string;
}

export function formatNumber(value: number, decimals = 1, locale = defaultNumberLocale): string {
  if (!Number.isFinite(value)) return '–';
  return nf(decimals, locale).format(value);
}

export function formatLength(mm: number, unit: LengthUnit, opts: FormatOptions = {}): string {
  const { decimals = DISPLAY_DECIMALS[unit], withUnit = true, locale = defaultNumberLocale } = opts;
  const v = formatNumber(fromMm(mm, unit), decimals, locale);
  return withUnit ? `${v} ${LENGTH_UNIT_LABEL[unit]}` : v;
}

export function formatVolume(mm3: number, system: UnitSystem, opts: FormatOptions = {}): string {
  const { locale = defaultNumberLocale, withUnit = true } = opts;
  if (system === 'imperial') {
    const v = formatNumber(mm3 / MM3_PER_CUBIC_INCH, opts.decimals ?? 2, locale);
    return withUnit ? `${v} in³` : v;
  }
  const v = formatNumber(mm3 / MM3_PER_ML, opts.decimals ?? 0, locale);
  return withUnit ? `${v} ml` : v;
}

export function formatPercent(fraction: number, decimals = 1, locale = defaultNumberLocale): string {
  if (!Number.isFinite(fraction)) return '–';
  // Englisch ohne Leerzeichen vor %, Deutsch/Französisch mit
  return locale.startsWith('en') ? `${formatNumber(fraction * 100, decimals, locale)}%` : `${formatNumber(fraction * 100, decimals, locale)} %`;
}

/**
 * Parst eine vom Menschen eingegebene Dezimalzahl.
 * Akzeptiert Dezimalkomma oder Dezimalpunkt sowie Leerzeichen am Rand.
 * Tausendertrennzeichen werden **nicht** geraten: Bei mehr als einem Trennzeichen
 * oder anderen Zeichen ist das Ergebnis `null` (kein stilles Umdeuten).
 */
export function parseDecimal(input: string): number | null {
  const s = input.trim().replace(/−/g, '-');
  if (s === '') return null;
  if (!/^[-+]?(\d+([.,]\d*)?|[.,]\d+)$/.test(s)) return null;
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}
