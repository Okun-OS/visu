/**
 * Proportionsmodell für den neutralen Körperavatar (Body Studio).
 *
 * WICHTIG: Fehlende Körpermaße werden aus **künstlerischen Proportionsregeln** ergänzt
 * (z. B. Kopfhöhe ≈ 1/7,5 der Körpergröße). Das sind Darstellungsannahmen, keine
 * anthropometrischen Referenzdaten. Sie werden in der Oberfläche als Annahme gekennzeichnet.
 * Genitalmaße werden **nie** aus Körperdaten abgeleitet (Briefing).
 */
import { LOCALE_TAG, type Locale } from '../i18n/locale';
import type { BodyParameters, Build } from '../measurement/schema';

export const DEFAULT_HEIGHT_MM = 1780;

export interface AvatarDimensions {
  heightMm: number;
  headHeightMm: number;
  shoulderWidthMm: number;
  hipWidthMm: number;
  legLengthMm: number;
  /** Höhe der Basis (Symphyse) über dem Boden. */
  pubicHeightMm: number;
  shoulderHeightMm: number;
  /** Umfangsfaktor aus Gewicht/Körperbau (1 = Referenzfigur). */
  girth: number;
  /** Muskelbetonung 0..1 (Schultern/Arme). */
  muscle: number;
  /** Zusätzliche Bauchtiefe in mm (aus Körperfett, sofern angegeben). */
  bellyMm: number;
  assumptions: { field: keyof BodyParameters | 'heightMm'; label: string; value: number; reason: string }[];
}

/** Texte der Darstellungsannahmen (Deutsch = Quellsprache; en/fr mit demselben Aufbau). */
const de = {
  label: {
    heightMm: 'Körpergröße',
    shoulderWidthMm: 'Schulterbreite',
    hipWidthMm: 'Hüftbreite',
    legLengthMm: 'Innenbeinlänge (Schritthöhe)',
  },
  notGiven: 'nicht angegeben – Darstellungsannahme',
  /** `factor` kommt bereits in der Zahlenformatierung der Sprache an. */
  rule: (factor: string) => `Proportionsregel ${factor} × Körpergröße`,
};
type ProportionMessages = typeof de;
const en: ProportionMessages = {
  label: {
    heightMm: 'Body height',
    shoulderWidthMm: 'Shoulder width',
    hipWidthMm: 'Hip width',
    legLengthMm: 'Inside leg length (inseam)',
  },
  notGiven: 'not given – display assumption',
  rule: (factor) => `proportion rule ${factor} × body height`,
};
const fr: ProportionMessages = {
  label: {
    heightMm: 'Taille',
    shoulderWidthMm: 'Largeur des épaules',
    hipWidthMm: 'Largeur des hanches',
    legLengthMm: 'Longueur d’entrejambe',
  },
  notGiven: 'non indiquée – hypothèse de représentation',
  rule: (factor) => `règle de proportion ${factor} × taille`,
};
const PROPORTION_MESSAGES: Record<Locale, ProportionMessages> = { de, en, fr };

/** Künstlerische Proportionsregeln (Anteil der Körpergröße). */
const SHOULDER_RATIO = 0.23;
const HIP_RATIO = 0.19;
const LEG_RATIO = 0.45;

const BUILD_FACTOR: Record<Build, { girth: number; muscle: number }> = {
  slim: { girth: 0.92, muscle: 0.2 },
  average: { girth: 1, muscle: 0.35 },
  athletic: { girth: 1.02, muscle: 0.75 },
  broad: { girth: 1.12, muscle: 0.5 },
};

export function bmi(weightKg: number | undefined, heightMm: number | undefined): number | null {
  if (!weightKg || !heightMm) return null;
  const m = heightMm / 1000;
  return weightKg / (m * m);
}

export function avatarDimensions(b: BodyParameters, locale: Locale = 'de'): AvatarDimensions {
  const msg = PROPORTION_MESSAGES[locale];
  const rule = (factor: number) => msg.rule(factor.toLocaleString(LOCALE_TAG[locale]));
  const assumptions: AvatarDimensions['assumptions'] = [];
  const H = b.heightMm ?? DEFAULT_HEIGHT_MM;
  if (b.heightMm === undefined) assumptions.push({ field: 'heightMm', label: msg.label.heightMm, value: H, reason: msg.notGiven });
  const shoulder = b.shoulderWidthMm ?? SHOULDER_RATIO * H;
  if (b.shoulderWidthMm === undefined) assumptions.push({ field: 'shoulderWidthMm', label: msg.label.shoulderWidthMm, value: shoulder, reason: rule(SHOULDER_RATIO) });
  const hip = b.hipWidthMm ?? HIP_RATIO * H;
  if (b.hipWidthMm === undefined) assumptions.push({ field: 'hipWidthMm', label: msg.label.hipWidthMm, value: hip, reason: rule(HIP_RATIO) });
  const leg = b.legLengthMm ?? LEG_RATIO * H;
  if (b.legLengthMm === undefined) assumptions.push({ field: 'legLengthMm', label: msg.label.legLengthMm, value: leg, reason: rule(LEG_RATIO) });
  const headH = H / 7.5;
  const build = BUILD_FACTOR[b.build ?? 'average'];
  const index = bmi(b.weightKg, H);
  const girthFromWeight = index === null ? 1 : Math.min(1.5, Math.max(0.8, Math.sqrt(index / 22.5)));
  const muscleFromMass = b.muscleMassKg !== undefined && b.weightKg ? Math.min(1, Math.max(0, (b.muscleMassKg / b.weightKg - 0.3) / 0.25)) : null;
  const bellyMm = b.bodyFatPct !== undefined ? Math.max(0, (b.bodyFatPct - 15) * 0.012 * H * 0.12) : 0;
  return {
    heightMm: H,
    headHeightMm: headH,
    shoulderWidthMm: shoulder,
    hipWidthMm: hip,
    legLengthMm: leg,
    pubicHeightMm: leg + 0.05 * H,
    shoulderHeightMm: H - headH - 0.035 * H,
    girth: girthFromWeight * build.girth,
    muscle: muscleFromMass ?? build.muscle,
    bellyMm,
    assumptions,
  };
}
