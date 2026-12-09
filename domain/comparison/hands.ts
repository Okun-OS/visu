/**
 * Durchschnittliche Handmaße für den Vergleich „Wie viele Handbreiten?“.
 *
 * Quelle: ANSUR II (2012 Anthropometric Survey of U.S. Army Personnel), öffentliche Datensätze
 * „ANSUR II FEMALE Public.csv“ (n = 1 986) und „ANSUR II MALE Public.csv“ (n = 4 082),
 * https://www.openlab.psu.edu/ansur2/ – Mittelwert und Standardabweichung am 2026-12-09 selbst aus den
 * Rohdaten berechnet (SHA-256 der Dateien in docs/quellen.md). Methodik: Gordon et al., NATICK/TR-15/007.
 *
 * Maße (Definitionen laut Methodenbericht, rechte Hand): Handbreite = Abstand Metacarpale II – Metacarpale V
 * (über den Fingergrundgelenken, ohne Daumen); Handlänge = Stylion (Handgelenk) bis Spitze des Mittelfingers.
 * Abgleich mit den Zusammenfassungstabellen des Berichts: Handbreite 7,82 / 8,83 cm (SD 0,38 / 0,44).
 *
 * Einschränkung: Militärpersonal der USA, nicht repräsentativ für die Allgemeinbevölkerung. Eine greifende
 * Hand bedeckt näherungsweise eine Handbreite – das ist eine Veranschaulichung, keine Messung.
 */
import type { Locale, LocalizedText } from '../i18n/locale';

export type HandId = 'female' | 'male';

export interface HandReference {
  id: HandId;
  label: LocalizedText;
  sampleSize: number;
  breadthMm: { mean: number; sd: number };
  lengthMm: { mean: number; sd: number };
}

export const HAND_SOURCE = {
  citation:
    'Gordon CC, Blackwell CL, Bradtmiller B, et al. 2012 Anthropometric Survey of U.S. Army Personnel: Methods and Summary Statistics. NATICK/TR-15/007. U.S. Army Natick Soldier RD&E Center; 2014. Öffentliche Daten: ANSUR II (Penn State OPEN Lab).',
  shortCitation: 'ANSUR II (US Army, 2012)',
  url: 'https://www.openlab.psu.edu/ansur2/',
} as const;

export const HANDS: Record<HandId, HandReference> = {
  female: {
    id: 'female',
    label: { de: 'Durchschnittliche Frauenhand', en: 'Average female hand', fr: 'Main féminine moyenne' },
    sampleSize: 1986,
    breadthMm: { mean: 78.2, sd: 3.8 },
    lengthMm: { mean: 181.1, sd: 10.1 },
  },
  male: {
    id: 'male',
    label: { de: 'Durchschnittliche Männerhand', en: 'Average male hand', fr: 'Main masculine moyenne' },
    sampleSize: 4082,
    breadthMm: { mean: 88.3, sd: 4.4 },
    lengthMm: { mean: 193.3, sd: 9.9 },
  },
};

export function handLabel(id: HandId, locale: Locale = 'de'): string {
  return HANDS[id].label[locale];
}

export interface HandCount {
  /** Handbreiten (Dezimalzahl). */
  hands: number;
  /** Vollständig belegte Handbreiten. */
  full: number;
  /** Rest nach den vollen Handbreiten (mm). */
  remainderMm: number;
}

/** Wie viele Handbreiten passen auf die Länge? (Länge ≥ 0, Handbreite > 0) */
export function handCount(lengthMm: number, breadthMm: number): HandCount {
  if (!(breadthMm > 0)) throw new Error('Handbreite muss positiv sein');
  const L = Math.max(0, lengthMm);
  const hands = L / breadthMm;
  // Rundungsrauschen nicht als zusätzliche Hand werten
  const full = Math.floor(hands + 1e-9);
  return { hands, full, remainderMm: Math.max(0, L - full * breadthMm) };
}

/**
 * Anzeigewert mit zwei Nachkommastellen: kaufmännisch gerundet, aber nie auf die nächste ganze Zahl,
 * solange diese Hand nicht vollständig passt (1,996 → 1,99 statt 2,00; 1,359 → 1,36).
 */
export function handsForDisplay(hands: number): number {
  const full = Math.floor(hands + 1e-9);
  const r = Math.round(hands * 100) / 100;
  return r >= full + 1 && hands < full + 1 - 1e-9 ? full + 0.99 : r;
}
