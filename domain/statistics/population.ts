/**
 * Körpergröße der Bevölkerung in Deutschland: **Mikrozensus 2025** (Statistisches Bundesamt, Erstergebnisse,
 * Unterstichprobe MZ-LFS), mittlere Körpergröße nach Altersgruppe und Geschlecht – **Selbstauskunft**.
 *
 * - Quellen (abgerufen am 2026-12-10):
 *   https://www.destatis.de/DE/Themen/Gesellschaft-Umwelt/Gesundheit/Gesundheitszustand-Relevantes-Verhalten/Tabellen/koerpermasse-maenner.html
 *   https://www.destatis.de/DE/Themen/Gesellschaft-Umwelt/Gesundheit/Gesundheitszustand-Relevantes-Verhalten/Tabellen/koerpermasse-frauen.html
 * - Je Altersgruppe: Mittelwert in cm und Bevölkerung in 1 000 (Gewichte für zusammengefasste Gruppen).
 * - Der Mikrozensus veröffentlicht **keine Streuung**. Für die Einordnung wird die Standardabweichung aus ANSUR II
 *   angenommen (Männer 68,6 mm, Frauen 64,2 mm; US-Armee, gemessen) und eine Normalverteilung um den Mittelwert der
 *   Gruppe – eine gekennzeichnete Annahme, keine Messung der Streuung in Deutschland.
 * - Standardgruppe: 18 bis unter 60 Jahre, nach Bevölkerung gewichtet (Männer 180,3 cm, Frauen 167,1 cm); mit
 *   Altersangabe die passende Altersgruppe (ältere Menschen sind im Mittel kleiner).
 *
 * Die Einordnung beschreibt Häufigkeiten in der Bevölkerung, keine Bewertung.
 */
import type { Locale, LocalizedText } from '../i18n/locale';
import { normalCdf } from './descriptive';

export type PopulationSex = 'male' | 'female';

export interface AgeGroup {
  /** Untergrenze in Jahren (einschließlich). */
  minAge: number;
  /** Obergrenze in Jahren (ausschließlich); null = offen („75 und älter“). */
  maxAge: number | null;
  /** Mittlere Körpergröße in cm (Selbstauskunft). */
  meanCm: number;
  /** Bevölkerung in 1 000. */
  populationK: number;
}

const groups = (rows: readonly (readonly [number, number | null, number, number])[]): AgeGroup[] =>
  rows.map(([minAge, maxAge, meanCm, populationK]) => ({ minAge, maxAge, meanCm, populationK }));

/** Mikrozensus 2025, Körpergröße nach Altersgruppe (Tabellen „Altersgruppen: Männer/Frauen“). */
export const MIKROZENSUS_2025: Record<PopulationSex, { groups: readonly AgeGroup[]; totalMeanCm: number }> = {
  male: {
    groups: groups([
      [18, 20, 181.1, 824],
      [20, 25, 181.5, 2202],
      [25, 30, 180.6, 2576],
      [30, 35, 180.2, 2655],
      [35, 40, 180.1, 2925],
      [40, 45, 180.2, 2739],
      [45, 50, 180.1, 2506],
      [50, 55, 179.9, 2551],
      [55, 60, 179.7, 3217],
      [60, 65, 179.1, 3222],
      [65, 70, 178.1, 2640],
      [70, 75, 176.9, 2088],
      [75, null, 174.9, 3783],
    ]),
    totalMeanCm: 179.1,
  },
  female: {
    groups: groups([
      [18, 20, 166.9, 744],
      [20, 25, 167.3, 2106],
      [25, 30, 167.0, 2335],
      [30, 35, 167.1, 2501],
      [35, 40, 167.1, 2790],
      [40, 45, 167.1, 2709],
      [45, 50, 167.2, 2526],
      [50, 55, 167.1, 2558],
      [55, 60, 167.0, 3217],
      [60, 65, 166.2, 3297],
      [65, 70, 165.2, 2851],
      [70, 75, 164.0, 2393],
      [75, null, 162.4, 5280],
    ]),
    totalMeanCm: 165.9,
  },
};

/** Angenommene Standardabweichung der Körpergröße (mm): ANSUR II, Männer n = 4 082, Frauen n = 1 986. */
export const HEIGHT_SD_MM: Record<PopulationSex, number> = { male: 68.6, female: 64.2 };

/** Standard-Altersbereich: 18 bis unter 60 Jahre. */
export const DEFAULT_AGE_RANGE = { minAge: 18, maxAge: 60 } as const;

/** Nach Bevölkerung gewichteter Mittelwert (mm) aller Altersgruppen, die ganz in [minAge, maxAge) liegen. */
export function weightedMeanHeightMm(sex: PopulationSex, minAge: number = DEFAULT_AGE_RANGE.minAge, maxAge: number | null = DEFAULT_AGE_RANGE.maxAge): number {
  let sum = 0;
  let n = 0;
  for (const g of MIKROZENSUS_2025[sex].groups) {
    if (g.minAge < minAge) continue;
    if (maxAge !== null && (g.maxAge === null || g.maxAge > maxAge)) continue;
    sum += g.meanCm * 10 * g.populationK;
    n += g.populationK;
  }
  if (n === 0) throw new Error('Keine Altersgruppe im Bereich');
  return sum / n;
}

/** Altersgruppe zu einem Alter in Jahren; null unter 18 Jahren oder bei ungültigem Wert. */
export function ageGroupFor(sex: PopulationSex, ageYears: number): AgeGroup | null {
  if (!Number.isFinite(ageYears)) return null;
  return MIKROZENSUS_2025[sex].groups.find((g) => ageYears >= g.minAge && (g.maxAge === null || ageYears < g.maxAge)) ?? null;
}

/** Bezeichnung des Altersbereichs in ganzen Jahren, z. B. „30–34 Jahre“, „ab 75 Jahre“. */
export function ageRangeLabel(minAge: number, maxAge: number | null, locale: Locale): string {
  if (maxAge === null) return { de: `ab ${minAge} Jahre`, en: `aged ${minAge}+`, fr: `${minAge} ans et plus` }[locale];
  const r = `${minAge}–${maxAge - 1}`;
  return { de: `${r} Jahre`, en: `aged ${r}`, fr: `${r} ans` }[locale];
}

export interface HeightPlacement {
  /** Anteil der Gruppe mit kleinerer Körpergröße (0…1), Normalverteilungs-Näherung. */
  fractionBelow: number;
  /** Bezugsgruppe für Sätze („der Männer in Deutschland“). */
  group: 'men' | 'women';
  sex: PopulationSex;
  /** Mittelwert (mm) und angenommene SD (mm) der Bezugsgruppe. */
  meanMm: number;
  sdMm: number;
  /** Altersbereich der Bezugsgruppe (Standard 18 bis unter 60). */
  minAge: number;
  maxAge: number | null;
  /** true = Altersgruppe aus der Altersangabe, false = Standardbereich. */
  byAge: boolean;
  /** Quelle mit Altersbereich und Annahme, z. B. „Mikrozensus 2025, 18–59 Jahre, Selbstauskunft; Streuung angenommen“. */
  source: LocalizedText;
}

const NNBSP = ' ';

/** Quellenangabe für Sätze (je Sprache). */
export function placementSource(minAge: number, maxAge: number | null): LocalizedText {
  return {
    de: `Mikrozensus 2025, ${ageRangeLabel(minAge, maxAge, 'de')}, Selbstauskunft; Streuung angenommen`,
    en: `Mikrozensus 2025, ${ageRangeLabel(minAge, maxAge, 'en')}, self-reported; spread assumed`,
    fr: `Mikrozensus 2025, ${ageRangeLabel(minAge, maxAge, 'fr')}, déclaratif${NNBSP}; dispersion supposée`,
  };
}

/**
 * Einordnung einer Körpergröße in die Bevölkerung in Deutschland (Mikrozensus 2025): Anteil der Männer bzw. Frauen
 * mit kleinerer Körpergröße. Mit `ageYears` (ab 18) die passende Altersgruppe, sonst 18 bis unter 60 Jahre.
 * Ungültige Körpergröße → null.
 */
export function heightPlacement(sex: PopulationSex, heightMm: number, opts: { ageYears?: number } = {}): HeightPlacement | null {
  if (!Number.isFinite(heightMm) || heightMm <= 0) return null;
  const g = opts.ageYears !== undefined ? ageGroupFor(sex, opts.ageYears) : null;
  const minAge = g ? g.minAge : DEFAULT_AGE_RANGE.minAge;
  const maxAge = g ? g.maxAge : DEFAULT_AGE_RANGE.maxAge;
  const meanMm = g ? g.meanCm * 10 : weightedMeanHeightMm(sex);
  const sdMm = HEIGHT_SD_MM[sex];
  return {
    fractionBelow: normalCdf(heightMm, meanMm, sdMm),
    group: sex === 'male' ? 'men' : 'women',
    sex,
    meanMm,
    sdMm,
    minAge,
    maxAge,
    byAge: !!g,
    source: placementSource(minAge, maxAge),
  };
}

/** Grenze für „über 99,9 %“ (wie bei der Einordnung des Penis im „Vergleich in Worten“). */
export const PLACEMENT_EXTREME = 0.001;

/**
 * Darstellung eines Anteils für Sätze: Richtung (größer/kleiner als die größere Hälfte), Prozentzahl (ganze Prozent,
 * ab 99 % eine Nachkommastelle) und „über 99,9 %“ an den Rändern. Ungültig → null.
 */
export function placementShare(fractionBelow: number): { above: boolean; over: boolean; percent: number; decimals: 0 | 1 } | null {
  if (!Number.isFinite(fractionBelow) || fractionBelow < 0 || fractionBelow > 1) return null;
  const above = fractionBelow >= 0.5;
  const share = above ? fractionBelow : 1 - fractionBelow;
  if (share > 1 - PLACEMENT_EXTREME) return { above, over: true, percent: 100 * (1 - PLACEMENT_EXTREME), decimals: 1 };
  const pct = share * 100;
  return pct < 99 ? { above, over: false, percent: Math.round(pct), decimals: 0 } : { above, over: false, percent: Math.round(pct * 10) / 10, decimals: 1 };
}
