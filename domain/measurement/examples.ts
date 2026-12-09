/**
 * Zehn **synthetische** Beispielpersonen für Bibliothek und Vergleich: fünf Körpergrößen × zwei Penisgrößen.
 *
 * - Körpergrößen: runde Beispielwerte 160 / 170 / 180 / 190 / 200 cm (keine Perzentile, keine Messdaten);
 *   Gewicht über einen BMI von 23,5 (Darstellungsannahme), Körperbau/Hautton/Behaarung variieren nur zur
 *   Unterscheidbarkeit.
 * - Penisgröße (erigiert, Knochen-gedrückt): Mittelwert ± 1,5 Standardabweichungen nach Veale et al. 2015
 *   (Länge 131,2 ± 16,6 mm, Umfang 116,6 ± 11,0 mm; siehe domain/statistics/datasets.ts). „klein“ und „groß“
 *   sind damit gleich weit vom Mittelwert entfernt; es sind konstruierte Werte, keine realen Personen.
 * - Schlaff ebenso: Mittelwert ± 1,5 SD (Länge 91,6 ± 15,7 mm, Umfang 93,1 ± 9,0 mm). Dass „klein erigiert“ mit „klein
 *   schlaff“ kombiniert wird, ist eine Konstruktion für Beispiele, keine Aussage über einen Zusammenhang.
 * - Fußlänge: Körpergröße × 0,154 (mittleres Verhältnis Fußlänge/Körpergröße der Männer in ANSUR II, selbst aus
 *   den Rohdaten berechnet) – eine Konstruktion für den Fußvergleich, keine Messung.
 * Körpermaße und Genitalmaße sind unabhängig gewählt (keine Ableitung des einen aus dem anderen).
 */
import type { Locale } from '../i18n/locale';
import { defaultContent } from './defaults';
import type { Build, ProfileContent, SkinToneId, BodyHair } from './schema';

export const EXAMPLE_PREFIX = 'example:';

export type ExampleHeight = 'xs' | 's' | 'm' | 'l' | 'xl';
export type ExampleSize = 'small' | 'large';

/** Veale et al. 2015, erigiert: Mittelwert und SD (mm). */
export const VEALE_ERECT = { length: { mean: 131.2, sd: 16.6 }, girth: { mean: 116.6, sd: 11.0 } } as const;
/** Veale et al. 2015, schlaff: Mittelwert und SD (mm). */
export const VEALE_FLACCID = { length: { mean: 91.6, sd: 15.7 }, girth: { mean: 93.1, sd: 9.0 } } as const;
export const EXAMPLE_SD_FACTOR = 1.5;
/** Mittleres Verhältnis Fußlänge/Körpergröße, ANSUR II Männer (n = 4 082). */
export const FOOT_TO_HEIGHT_RATIO = 0.154;

const HEIGHTS: Record<ExampleHeight, number> = { xs: 1600, s: 1700, m: 1800, l: 1900, xl: 2000 };
const LOOKS: Record<ExampleHeight, { build: Build; skin: [SkinToneId, SkinToneId]; hair: BodyHair; age: number }> = {
  xs: { build: 'slim', skin: ['t2', 't5'], hair: 'light', age: 27 },
  s: { build: 'average', skin: ['t4', 't1'], hair: 'medium', age: 34 },
  m: { build: 'athletic', skin: ['t3', 't6'], hair: 'light', age: 30 },
  l: { build: 'average', skin: ['t5', 't2'], hair: 'none', age: 41 },
  xl: { build: 'broad', skin: ['t1', 't4'], hair: 'medium', age: 37 },
};

export interface ExamplePerson {
  /** Kennung inkl. Präfix (für die Vergleichsauswahl). */
  id: string;
  height: ExampleHeight;
  size: ExampleSize;
  heightMm: number;
  lengthMm: number;
  girthMm: number;
  /** Schlaff (konstruiert wie erigiert: Mittelwert ± 1,5 SD, Veale 2015). */
  flaccidLengthMm: number;
  flaccidGirthMm: number;
}

const round1 = (x: number) => Math.round(x * 10) / 10;

export const EXAMPLE_PEOPLE: ExamplePerson[] = (Object.keys(HEIGHTS) as ExampleHeight[]).flatMap((height) =>
  (['small', 'large'] as const).map((size) => {
    const k = size === 'small' ? -EXAMPLE_SD_FACTOR : EXAMPLE_SD_FACTOR;
    return {
      id: `${EXAMPLE_PREFIX}${HEIGHTS[height] / 10}-${size}`,
      height,
      size,
      heightMm: HEIGHTS[height],
      lengthMm: round1(VEALE_ERECT.length.mean + k * VEALE_ERECT.length.sd),
      girthMm: round1(VEALE_ERECT.girth.mean + k * VEALE_ERECT.girth.sd),
      flaccidLengthMm: round1(VEALE_FLACCID.length.mean + k * VEALE_FLACCID.length.sd),
      flaccidGirthMm: round1(VEALE_FLACCID.girth.mean + k * VEALE_FLACCID.girth.sd),
    };
  }),
);

export function isExampleId(id: string): boolean {
  return id.startsWith(EXAMPLE_PREFIX);
}

export function findExample(id: string): ExamplePerson | undefined {
  return EXAMPLE_PEOPLE.find((e) => e.id === id);
}

const TEXT = {
  de: {
    height: { xs: 'sehr klein', s: 'klein', m: 'mittel', l: 'groß', xl: 'sehr groß' },
    size: { small: 'kleiner Penis', large: 'großer Penis' },
    prefix: 'Beispiel',
  },
  en: {
    height: { xs: 'very short', s: 'short', m: 'average', l: 'tall', xl: 'very tall' },
    size: { small: 'small penis', large: 'large penis' },
    prefix: 'Example',
  },
  fr: {
    height: { xs: 'très petit', s: 'petit', m: 'moyen', l: 'grand', xl: 'très grand' },
    size: { small: 'petit pénis', large: 'grand pénis' },
    prefix: 'Exemple',
  },
} satisfies Record<Locale, unknown>;

export function exampleHeightLabel(h: ExampleHeight, locale: Locale = 'de'): string {
  return TEXT[locale].height[h];
}
export function exampleSizeLabel(s: ExampleSize, locale: Locale = 'de'): string {
  return TEXT[locale].size[s];
}

/** Anzeigename, z. B. „Beispiel: sehr groß (200 cm) · kleiner Penis“. */
export function exampleAlias(e: ExamplePerson, locale: Locale = 'de'): string {
  const t = TEXT[locale];
  return `${t.prefix}: ${t.height[e.height]} (${e.heightMm / 10} cm) · ${t.size[e.size]}`;
}

/** Vollständiger, gültiger Profilinhalt (Herkunft: synthetisch). */
export function exampleContent(e: ExamplePerson): ProfileContent {
  const c = defaultContent();
  const look = LOOKS[e.height];
  c.measurements = {
    lengthMm: e.lengthMm,
    circumferenceMidMm: e.girthMm,
    otherState: { state: 'flaccid', lengthMm: e.flaccidLengthMm, circumferenceMidMm: e.flaccidGirthMm },
  };
  c.bodyParameters = {
    heightMm: e.heightMm,
    weightKg: Math.round(23.5 * (e.heightMm / 1000) ** 2 * 10) / 10,
    footLengthMm: Math.round(e.heightMm * FOOT_TO_HEIGHT_RATIO),
    build: look.build,
    ageYears: look.age,
  };
  c.appearance = { ...c.appearance, skinTone: look.skin[e.size === 'small' ? 0 : 1], bodyHair: look.hair };
  // Unbeschnitten (Vorhaut zurückgezogen): passt zur fotorealistischen Vorlage (ADR-0013), die es nur in dieser Variante gibt
  c.shape = { ...c.shape, circumcision: 'uncircumcised', foreskinCoverage: 0.2 };
  c.provenance = 'synthetic';
  return c;
}
