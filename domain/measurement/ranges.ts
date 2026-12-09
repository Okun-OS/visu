/**
 * Plausibilitäts- und Darstellungsbereiche.
 *
 * - `hard`: technische/physikalische Grenzen der Anwendung → Fehler, Modell wird nicht erzeugt.
 * - `soft`: dokumentierte Plausibilitätsbereiche → nur Warnung, Wert bleibt unverändert.
 *
 * Herleitung der weichen Bereiche (siehe docs/messprotokoll.md):
 * - Erigiert: berichtete Spannweite der Selbstmessungen bei Herbenick et al. 2014
 *   (Länge 4–26 cm, Umfang 3–19 cm).
 * - Schlaff / gestreckt: Mittelwert ± 4 SD der klinischen Daten von Veale et al. 2015,
 *   auf 5 mm gerundet.
 * Das sind keine medizinischen Normbereiche und keine Bewertungen.
 */
import type { LocalizedText } from '../i18n/locale';
import type { PenileState } from './schema';

export interface Range {
  min: number;
  max: number;
}

export interface FieldRange {
  hard: Range;
  soft: Range;
  rationale: LocalizedText;
}

export const LENGTH_RANGES: Record<PenileState, FieldRange> = {
  erect: {
    hard: { min: 10, max: 400 },
    soft: { min: 40, max: 260 },
    rationale: { de: 'Spannweite Selbstmessung Herbenick et al. 2014 (4–26 cm)', en: 'self-measured range, Herbenick et al. 2014 (4–26 cm)', fr: 'étendue en automesure, Herbenick et al. 2014 (4–26 cm)' },
  },
  flaccid: {
    hard: { min: 10, max: 400 },
    soft: { min: 30, max: 155 },
    rationale: { de: 'Mittelwert ± 4 SD, Veale et al. 2015 (9,16 ± 1,57 cm)', en: 'mean ± 4 SD, Veale et al. 2015 (9.16 ± 1.57 cm)', fr: 'moyenne ± 4 ET, Veale et al. 2015 (9,16 ± 1,57 cm)' },
  },
  stretched: {
    hard: { min: 10, max: 400 },
    soft: { min: 55, max: 210 },
    rationale: { de: 'Mittelwert ± 4 SD, Veale et al. 2015 (13,24 ± 1,89 cm)', en: 'mean ± 4 SD, Veale et al. 2015 (13.24 ± 1.89 cm)', fr: 'moyenne ± 4 ET, Veale et al. 2015 (13,24 ± 1,89 cm)' },
  },
};

export const CIRCUMFERENCE_RANGES: Record<PenileState, FieldRange> = {
  erect: {
    hard: { min: 15, max: 400 },
    soft: { min: 30, max: 190 },
    rationale: { de: 'Spannweite Selbstmessung Herbenick et al. 2014 (3–19 cm)', en: 'self-measured range, Herbenick et al. 2014 (3–19 cm)', fr: 'étendue en automesure, Herbenick et al. 2014 (3–19 cm)' },
  },
  flaccid: {
    hard: { min: 15, max: 400 },
    soft: { min: 55, max: 130 },
    rationale: { de: 'Mittelwert ± 4 SD, Veale et al. 2015 (9,31 ± 0,90 cm)', en: 'mean ± 4 SD, Veale et al. 2015 (9.31 ± 0.90 cm)', fr: 'moyenne ± 4 ET, Veale et al. 2015 (9,31 ± 0,90 cm)' },
  },
  stretched: {
    hard: { min: 15, max: 400 },
    soft: { min: 55, max: 130 },
    rationale: { de: 'wie schlaff (Umfang wird gestreckt nicht gesondert berichtet)', en: 'as flaccid (girth is not reported separately when stretched)', fr: 'comme au repos (la circonférence n’est pas rapportée séparément en étirement)' },
  },
};

export const SHAPE_RANGES = {
  curvatureDeg: { hard: { min: 0, max: 120 }, soft: { min: 0, max: 60 } },
  curvatureDirectionDeg: { hard: { min: 0, max: 360 } },
  crossSectionRatio: { hard: { min: 0.5, max: 2 }, soft: { min: 0.8, max: 1.3 } },
  foreskinCoverage: { hard: { min: 0, max: 1 } },
  elevationDeg: { hard: { min: -90, max: 90 } },
  glansScale: { hard: { min: 0.5, max: 1.6 }, soft: { min: 0.7, max: 1.3 } },
  coronaProminence: { hard: { min: 0, max: 1 } },
  ventralRidge: { hard: { min: 0, max: 1 } },
  /** Eichellänge relativ zur Gesamtlänge. */
  glansLengthRatio: { soft: { min: 0.08, max: 0.45 } },
  /** Eichelumfang relativ zum distalen Schaftumfang. */
  glansCircumferenceRatio: { soft: { min: 0.8, max: 1.4 } },
  /** Max/Min-Verhältnis der Schaftumfänge. */
  shaftCircumferenceSpread: { soft: { min: 1, max: 1.6 } },
} as const;

export const BODY_RANGES = {
  /** Weich: auch sehr kleine und sehr große Erwachsene ohne Warnung (z. B. Kleinwuchs ab ≈ 1,00 m). */
  heightMm: { hard: { min: 500, max: 2800 }, soft: { min: 1000, max: 2300 } },
  weightKg: { hard: { min: 10, max: 400 }, soft: { min: 40, max: 200 } },
  bodyFatPct: { hard: { min: 0, max: 100 }, soft: { min: 3, max: 60 } },
  muscleMassKg: { hard: { min: 1, max: 150 }, soft: { min: 15, max: 80 } },
  shoulderWidthMm: { hard: { min: 150, max: 900 }, soft: { min: 220, max: 600 } },
  hipWidthMm: { hard: { min: 150, max: 900 }, soft: { min: 180, max: 550 } },
  legLengthMm: { hard: { min: 200, max: 1600 }, soft: { min: 350, max: 1200 } },
  /** Weich: großzügig um ANSUR II (Trochanterhöhe 731–1 095 mm), damit auch sehr kleine/große Erwachsene passen. */
  hipHeightMm: { hard: { min: 250, max: 1700 }, soft: { min: 400, max: 1250 } },
  /** Weich: großzügig um ANSUR II (Fußlänge 216–323 mm). */
  footLengthMm: { hard: { min: 100, max: 450 }, soft: { min: 150, max: 350 } },
  pubicFatPadMm: { hard: { min: 0, max: 150 }, soft: { min: 0, max: 60 } },
  ageYears: { hard: { min: 18, max: 120 }, soft: { min: 18, max: 90 } },
} as const;

export const APPEARANCE_RANGES = {
  scrotumScale: { hard: { min: 0.5, max: 1.6 }, soft: { min: 0.7, max: 1.3 } },
  scrotumHang: { hard: { min: 0, max: 1 } },
  veinProminence: { hard: { min: 0, max: 1 } },
  glansTone: { hard: { min: -1, max: 1 } },
} as const;
