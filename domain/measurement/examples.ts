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
 *
 * Dazu drei **Männer zum Größenvergleich** (Kennungen `example:ref-male-…`, Herkunft „Referenz“), aus echten Daten
 * konstruiert – Gegenstück zu den Referenzfrauen in `bodyReferences.ts`, aber mit Modell:
 * - Mittlere Größe: **Mikrozensus 2025** (Destatis, Erstergebnisse, Selbstauskunft), Männer 18 bis unter 60 Jahre,
 *   nach Bevölkerung gewichtet: 180,3 cm (alle Altersgruppen: 179,1 cm; Tabelle in `domain/statistics/population.ts`).
 * - „klein“/„groß“: Mittelwert ∓ 1,645 Standardabweichungen (≈ 5./95. Perzentil bei Normalverteilung). Der Mikrozensus
 *   veröffentlicht keine Streuung; verwendet wird die SD der Männer in ANSUR II (6,86 cm) – eine gekennzeichnete
 *   Annahme: 169,0 cm bzw. 191,6 cm.
 * - Penis: Mittelwerte nach Veale et al. 2015 (erigiert Länge 13,12 cm / Umfang 11,66 cm, schlaff 9,16 cm / 9,31 cm) –
 *   bei allen drei gleich, weil Körper- und Genitalmaße unabhängig gewählt sind.
 * - Proportionen als mittlere Verhältnisse zur Körpergröße aus ANSUR II Männer (n = 4 082, selbst aus den Rohdaten
 *   berechnet): Innenbeinlänge 0,4815, Schulterbreite 0,2368, Hüftbreite 0,1970, Fußlänge 0,1544. Gewicht offen
 *   (Körperbau Standard, Darstellungsannahme).
 * Auch diese Personen sind Konstruktionen aus Kennzahlen (keine realen Personen).
 */
import type { Locale } from '../i18n/locale';
import { HEIGHT_SD_MM, weightedMeanHeightMm } from '../statistics/population';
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

interface ExampleBase {
  /** Kennung inkl. Präfix (für die Vergleichsauswahl). */
  id: string;
  heightMm: number;
  lengthMm: number;
  girthMm: number;
  /** Schlaff (Veale 2015; Beispiele Mittelwert ± 1,5 SD, Referenzmänner Mittelwert). */
  flaccidLengthMm: number;
  flaccidGirthMm: number;
}

/** Synthetische Beispielperson (fünf Größen × zwei Penisgrößen). */
export interface SyntheticExample extends ExampleBase {
  kind: 'synthetic';
  height: ExampleHeight;
  size: ExampleSize;
}

export type ReferenceManKey = 'male-p5' | 'male-mean' | 'male-p95';

/** Mann zum Größenvergleich (Mikrozensus 2025, Proportionen ANSUR II, Penis Mittelwerte Veale 2015). */
export interface ReferenceMan extends ExampleBase {
  kind: 'reference';
  key: ReferenceManKey;
  skin: SkinToneId;
}

/** Alles, was unter dem Präfix `example:` ausgewählt werden kann. */
export type ExamplePerson = SyntheticExample | ReferenceMan;

const round1 = (x: number) => Math.round(x * 10) / 10;

export const EXAMPLE_PEOPLE: SyntheticExample[] = (Object.keys(HEIGHTS) as ExampleHeight[]).flatMap((height) =>
  (['small', 'large'] as const).map((size): SyntheticExample => {
    const k = size === 'small' ? -EXAMPLE_SD_FACTOR : EXAMPLE_SD_FACTOR;
    return {
      kind: 'synthetic',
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

/** Mittlere Verhältnisse zur Körpergröße, ANSUR II Männer (n = 4 082). */
export const MALE_RATIOS = { inseam: 0.4815, shoulder: 0.2368, hip: 0.197, foot: 0.1544 } as const;
/** Mikrozensus 2025, Männer 18–59 Jahre (nach Bevölkerung gewichtet, auf mm gerundet). */
export const MALE_MEAN_MM = Math.round(weightedMeanHeightMm('male'));
/** Streuung aus ANSUR II (Annahme, der Mikrozensus veröffentlicht keine). */
export const MALE_SD_MM = HEIGHT_SD_MM.male;
/** z-Wert des 95. Perzentils der Normalverteilung. */
const Z_P95 = 1.645;

const referenceMan = (key: ReferenceManKey, heightMm: number, skin: SkinToneId): ReferenceMan => ({
  kind: 'reference',
  id: `${EXAMPLE_PREFIX}ref-${key}`,
  key,
  heightMm,
  skin,
  lengthMm: VEALE_ERECT.length.mean,
  girthMm: VEALE_ERECT.girth.mean,
  flaccidLengthMm: VEALE_FLACCID.length.mean,
  flaccidGirthMm: VEALE_FLACCID.girth.mean,
});

/** Männer zum Größenvergleich: klein, Ø, groß (Reihenfolge wie bei den Referenzfrauen). */
export const REFERENCE_MEN: ReferenceMan[] = [
  referenceMan('male-p5', Math.round(MALE_MEAN_MM - Z_P95 * MALE_SD_MM), 't4'),
  referenceMan('male-mean', MALE_MEAN_MM, 't2'),
  referenceMan('male-p95', Math.round(MALE_MEAN_MM + Z_P95 * MALE_SD_MM), 't5'),
];

export function isExampleId(id: string): boolean {
  return id.startsWith(EXAMPLE_PREFIX);
}

/** Beispielperson oder Referenzmann zur Kennung. */
export function findExample(id: string): ExamplePerson | undefined {
  return EXAMPLE_PEOPLE.find((e) => e.id === id) ?? REFERENCE_MEN.find((e) => e.id === id);
}

const TEXT = {
  de: {
    height: { xs: 'sehr klein', s: 'klein', m: 'mittel', l: 'groß', xl: 'sehr groß' },
    size: { small: 'kleiner Penis', large: 'großer Penis' },
    prefix: 'Beispiel',
    ref: { 'male-p5': 'Mann, klein', 'male-mean': 'Mann Ø', 'male-p95': 'Mann, groß' },
    refGroup: 'Männer zum Größenvergleich',
    refNote:
      'Mit Modell. Ø: Männer 18–59 Jahre in Deutschland (Mikrozensus 2025, Selbstauskunft); klein/groß ≈ 5./95. Perzentil mit der Streuung aus ANSUR II (Annahme). Penis: Mittelwerte nach Veale et al. 2015 (erigiert und schlaff). Proportionen: Mittelwerte der Männer in ANSUR II.',
  },
  en: {
    height: { xs: 'very short', s: 'short', m: 'average', l: 'tall', xl: 'very tall' },
    size: { small: 'small penis', large: 'large penis' },
    prefix: 'Example',
    ref: { 'male-p5': 'Man, short', 'male-mean': 'Man, avg.', 'male-p95': 'Man, tall' },
    refGroup: 'Men for height comparison',
    refNote:
      'With model. Avg.: men aged 18–59 in Germany (Mikrozensus 2025, self-reported); short/tall ≈ 5th/95th percentile using the spread from ANSUR II (assumption). Penis: means from Veale et al. 2015 (erect and flaccid). Proportions: means of men in ANSUR II.',
  },
  fr: {
    height: { xs: 'très petit', s: 'petit', m: 'moyen', l: 'grand', xl: 'très grand' },
    size: { small: 'petit pénis', large: 'grand pénis' },
    prefix: 'Exemple',
    ref: { 'male-p5': 'Homme, petit', 'male-mean': 'Homme moy.', 'male-p95': 'Homme, grand' },
    refGroup: 'Hommes pour comparer la taille',
    refNote:
      'Avec modèle. Moy. : hommes de 18 à 59 ans en Allemagne (Mikrozensus 2025, déclaratif) ; petit/grand ≈ 5e/95e centile avec la dispersion d’ANSUR II (hypothèse). Pénis : moyennes de Veale et al. 2015 (en érection et au repos). Proportions : moyennes des hommes d’ANSUR II.',
  },
} satisfies Record<Locale, unknown>;

export function exampleHeightLabel(h: ExampleHeight, locale: Locale = 'de'): string {
  return TEXT[locale].height[h];
}
export function exampleSizeLabel(s: ExampleSize, locale: Locale = 'de'): string {
  return TEXT[locale].size[s];
}

/**
 * Anzeigename, z. B. „Beispiel: sehr groß (200 cm) · kleiner Penis“; Referenzmänner mit Größe im Zahlenformat der
 * Sprache, z. B. „Mann Ø (180,3 cm)“.
 */
export function exampleAlias(e: ExamplePerson, locale: Locale = 'de'): string {
  const t = TEXT[locale];
  if (e.kind === 'reference') {
    const cm = (e.heightMm / 10).toLocaleString(locale === 'en' ? 'en-GB' : locale === 'fr' ? 'fr-FR' : 'de-DE', { maximumFractionDigits: 1 });
    return `${t.ref[e.key]} (${cm} cm)`;
  }
  return `${t.prefix}: ${t.height[e.height]} (${e.heightMm / 10} cm) · ${t.size[e.size]}`;
}

/** Gruppenname und Hinweis für die Auswahl der Referenzmänner. */
export function referenceMenTexts(locale: Locale = 'de'): { group: string; note: string } {
  return { group: TEXT[locale].refGroup, note: TEXT[locale].refNote };
}

/** Vollständiger, gültiger Profilinhalt (Herkunft: synthetisch bzw. Referenz). */
export function exampleContent(e: ExamplePerson): ProfileContent {
  return e.kind === 'reference' ? referenceManContent(e) : syntheticContent(e);
}

function penisMeasurements(e: ExamplePerson): ProfileContent['measurements'] {
  return {
    lengthMm: e.lengthMm,
    circumferenceMidMm: e.girthMm,
    otherState: { state: 'flaccid', lengthMm: e.flaccidLengthMm, circumferenceMidMm: e.flaccidGirthMm },
  };
}

/** Synthetische Beispielperson (Herkunft: synthetisch). */
function syntheticContent(e: SyntheticExample): ProfileContent {
  const c = defaultContent();
  const look = LOOKS[e.height];
  c.measurements = penisMeasurements(e);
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

/** Referenzmann: Größe und Proportionen (ANSUR II), Penis Mittelwerte (Veale 2015); Gewicht offen (Körperbau Standard). */
function referenceManContent(e: ReferenceMan): ProfileContent {
  const c = defaultContent();
  const H = e.heightMm;
  c.measurements = penisMeasurements(e);
  c.bodyParameters = {
    heightMm: H,
    legLengthMm: Math.round(H * MALE_RATIOS.inseam),
    shoulderWidthMm: Math.round(H * MALE_RATIOS.shoulder),
    hipWidthMm: Math.round(H * MALE_RATIOS.hip),
    footLengthMm: Math.round(H * MALE_RATIOS.foot),
    ageYears: 30,
  };
  c.appearance = { ...c.appearance, skinTone: e.skin, bodyHair: 'light' };
  c.shape = { ...c.shape, circumcision: 'uncircumcised', foreskinCoverage: 0.2 };
  c.provenance = 'reference';
  return c;
}
