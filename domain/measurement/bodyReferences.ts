/**
 * Referenzpersonen **ohne Modell** – nur für den Körpergrößen-Vergleich (Ganzer Körper, Füße): Frauen in drei
 * Größen aus echten Daten.
 *
 * - Mittlere Größe: **Mikrozensus 2025** (Destatis, Erstergebnisse, Selbstauskunft), Frauen 18 bis unter 60 Jahre,
 *   nach Bevölkerung gewichtet: 167,1 cm (alle Altersgruppen: 165,9 cm, Ältere sind kleiner).
 * - „klein“/„groß“: Mittelwert ∓ 1,645 Standardabweichungen (≈ 5./95. Perzentil bei Normalverteilung). Der
 *   Mikrozensus veröffentlicht keine Streuung; verwendet wird die SD der Frauen in ANSUR II (6,42 cm) – eine
 *   gekennzeichnete Annahme: 156,5 cm bzw. 177,7 cm.
 * - Proportionen als mittlere Verhältnisse zur Körpergröße aus ANSUR II Frauen (n = 1 986, selbst aus den Rohdaten
 *   berechnet): Innenbeinlänge 0,480, Schulterbreite 0,224, Hüftbreite 0,217, Fußlänge 0,151. Zum Vergleich Männer:
 *   0,482 / 0,237 / 0,197 / 0,154 – im Verhältnis kaum längere Innenbeine, aber höher liegende, breitere Hüften und
 *   schmalere Schultern.
 * Die Personen sind Konstruktionen aus diesen Kennzahlen (keine realen Personen).
 */
import type { Locale } from '../i18n/locale';
import { defaultContent } from './defaults';
import type { ProfileContent, SkinToneId } from './schema';

export const BODY_REF_PREFIX = 'bodyref:';

export type BodyRefId = 'female-p5' | 'female-mean' | 'female-p95';

/** Mittlere Verhältnisse zur Körpergröße, ANSUR II Frauen. */
export const FEMALE_RATIOS = { inseam: 0.4802, shoulder: 0.2244, hip: 0.2174, foot: 0.1513 } as const;

export interface BodyReference {
  /** Kennung inkl. Präfix (Vergleichsauswahl). */
  id: string;
  key: BodyRefId;
  sex: 'female';
  heightMm: number;
  skin: SkinToneId;
  /** Farbfaktor der langen Haare (Multiplikator auf die Textur). */
  hairTint: string;
}

/** Mikrozensus 2025, Frauen 18–59 Jahre (gewichtet) und Streuung aus ANSUR II (siehe oben). */
export const FEMALE_MEAN_MM = 1671;
export const FEMALE_SD_MM = 64.2;

export const BODY_REFERENCES: BodyReference[] = [
  { id: `${BODY_REF_PREFIX}female-p5`, key: 'female-p5', sex: 'female', heightMm: Math.round(FEMALE_MEAN_MM - 1.645 * FEMALE_SD_MM), skin: 't2', hairTint: '#6b4a32' },
  { id: `${BODY_REF_PREFIX}female-mean`, key: 'female-mean', sex: 'female', heightMm: FEMALE_MEAN_MM, skin: 't3', hairTint: '#ffffff' },
  { id: `${BODY_REF_PREFIX}female-p95`, key: 'female-p95', sex: 'female', heightMm: Math.round(FEMALE_MEAN_MM + 1.645 * FEMALE_SD_MM), skin: 't1', hairTint: '#3a2a20' },
];

export function isBodyRefId(id: string): boolean {
  return id.startsWith(BODY_REF_PREFIX);
}

export function findBodyReference(id: string): BodyReference | undefined {
  return BODY_REFERENCES.find((r) => r.id === id);
}

const TEXT: Record<Locale, { label: Record<BodyRefId, string>; group: string; note: string }> = {
  de: {
    label: { 'female-p5': 'Frau, klein', 'female-mean': 'Frau Ø', 'female-p95': 'Frau, groß' },
    group: 'Frauen zum Größenvergleich',
    note: 'Nur Körper, kein Modell. Ø: Frauen 18–59 Jahre in Deutschland (Mikrozensus 2025, Selbstauskunft); klein/groß ≈ 5./95. Perzentil mit der Streuung aus ANSUR II (Annahme). Proportionen: Mittelwerte der Frauen in ANSUR II.',
  },
  en: {
    label: { 'female-p5': 'Woman, short', 'female-mean': 'Woman, avg.', 'female-p95': 'Woman, tall' },
    group: 'Women for height comparison',
    note: 'Body only, no model. Avg.: women aged 18–59 in Germany (Mikrozensus 2025, self-reported); short/tall ≈ 5th/95th percentile using the spread from ANSUR II (assumption). Proportions: means of women in ANSUR II.',
  },
  fr: {
    label: { 'female-p5': 'Femme, petite', 'female-mean': 'Femme moy.', 'female-p95': 'Femme, grande' },
    group: 'Femmes pour comparer la taille',
    note: 'Corps seul, sans modèle. Moy. : femmes de 18 à 59 ans en Allemagne (Mikrozensus 2025, déclaratif) ; petite/grande ≈ 5e/95e centile avec la dispersion d’ANSUR II (hypothèse). Proportions : moyennes des femmes d’ANSUR II.',
  },
};

/** Anzeigename mit Größe, z. B. „Frau Ø (162,9 cm)“ – Zahl im Format der Sprache. */
export function bodyRefAlias(r: BodyReference, locale: Locale = 'de'): string {
  const cm = (r.heightMm / 10).toLocaleString(locale === 'en' ? 'en-GB' : locale === 'fr' ? 'fr-FR' : 'de-DE', { maximumFractionDigits: 1 });
  return `${TEXT[locale].label[r.key]} (${cm} cm)`;
}

export function bodyRefTexts(locale: Locale = 'de'): { group: string; note: string } {
  return TEXT[locale];
}

/** Körperdaten der Referenzperson (Messwerte des Penis sind Platzhalter und werden nie angezeigt). */
export function bodyRefContent(r: BodyReference): ProfileContent {
  const c = defaultContent();
  const H = r.heightMm;
  c.bodyParameters = {
    heightMm: H,
    legLengthMm: Math.round(H * FEMALE_RATIOS.inseam),
    shoulderWidthMm: Math.round(H * FEMALE_RATIOS.shoulder),
    hipWidthMm: Math.round(H * FEMALE_RATIOS.hip),
    footLengthMm: Math.round(H * FEMALE_RATIOS.foot),
    ageYears: 30,
  };
  c.appearance = { ...c.appearance, skinTone: r.skin, bodyHair: 'none' };
  c.provenance = 'reference';
  return c;
}
