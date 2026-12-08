/**
 * Proportionsmodell für den neutralen Körperavatar (Body Studio).
 *
 * WICHTIG: Fehlende Körpermaße werden aus **künstlerischen Proportionsregeln** ergänzt
 * (z. B. Kopfhöhe ≈ 1/7,5 der Körpergröße). Das sind Darstellungsannahmen, keine
 * anthropometrischen Referenzdaten. Sie werden in der Oberfläche als Annahme gekennzeichnet.
 * Genitalmaße werden **nie** aus Körperdaten abgeleitet (Briefing).
 */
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

export function avatarDimensions(b: BodyParameters): AvatarDimensions {
  const assumptions: AvatarDimensions['assumptions'] = [];
  const H = b.heightMm ?? DEFAULT_HEIGHT_MM;
  if (b.heightMm === undefined) assumptions.push({ field: 'heightMm', label: 'Körpergröße', value: H, reason: 'nicht angegeben – Darstellungsannahme' });
  const shoulder = b.shoulderWidthMm ?? 0.23 * H;
  if (b.shoulderWidthMm === undefined) assumptions.push({ field: 'shoulderWidthMm', label: 'Schulterbreite', value: shoulder, reason: 'Proportionsregel 0,23 × Körpergröße' });
  const hip = b.hipWidthMm ?? 0.19 * H;
  if (b.hipWidthMm === undefined) assumptions.push({ field: 'hipWidthMm', label: 'Hüftbreite', value: hip, reason: 'Proportionsregel 0,19 × Körpergröße' });
  const leg = b.legLengthMm ?? 0.45 * H;
  if (b.legLengthMm === undefined) assumptions.push({ field: 'legLengthMm', label: 'Beinlänge (Schritt)', value: leg, reason: 'Proportionsregel 0,45 × Körpergröße' });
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
