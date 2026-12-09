/**
 * Fußlänge und Schuhgröße.
 *
 * Schuhgrößen beschreiben die **Leistenlänge** (Schuhinnenform), nicht den Fuß. Die Umrechnung ist daher eine
 * Näherung und wird in der Oberfläche als solche gekennzeichnet:
 *
 * - EU (Pariser Stich, 2/3 cm): Größe = 1,5 × Leistenlänge in cm.
 * - UK (Herren, Barleycorn = 1/3 Zoll): Leistenlänge in Zoll = (Größe + 25) / 3.
 * - US (Herren): US = UK + 1.
 * - Zugabe Leiste − Fuß: pauschal 15 mm (typische Zehenfreiheit). Hersteller weichen davon ab.
 *
 * Gemessene Fußlänge hat immer Vorrang vor einer Schuhgröße (keine stille Überschreibung).
 */
import type { BodyParameters, ShoeSizeSystem } from '../measurement/schema';

/** Pauschale Zugabe zwischen Leisten- und Fußlänge in mm (Annahme). */
export const LAST_ALLOWANCE_MM = 15;
const PARIS_POINT_MM = 20 / 3;
const INCH_MM = 25.4;

export const SHOE_SYSTEMS: readonly ShoeSizeSystem[] = ['eu', 'uk', 'us'];

/** Plausible Herrengrößen je System (Eingabebereich). */
export const SHOE_SIZE_RANGE: Record<ShoeSizeSystem, { min: number; max: number; step: number }> = {
  eu: { min: 35, max: 52, step: 0.5 },
  uk: { min: 2, max: 18, step: 0.5 },
  us: { min: 3, max: 19, step: 0.5 },
};

function lastLengthMm(system: ShoeSizeSystem, size: number): number {
  if (system === 'eu') return size * PARIS_POINT_MM;
  const uk = system === 'us' ? size - 1 : size;
  return ((uk + 25) / 3) * INCH_MM;
}

/** Näherungsweise Fußlänge aus einer Schuhgröße (mm). */
export function footLengthFromShoeSize(system: ShoeSizeSystem, size: number): number {
  return lastLengthMm(system, size) - LAST_ALLOWANCE_MM;
}

/** Näherungsweise Schuhgröße für eine Fußlänge, auf halbe Größen gerundet. */
export function shoeSizeFromFootLength(system: ShoeSizeSystem, footMm: number): number {
  const last = footMm + LAST_ALLOWANCE_MM;
  const raw = system === 'eu' ? last / PARIS_POINT_MM : (last / INCH_MM) * 3 - 25 + (system === 'us' ? 1 : 0);
  return Math.round(raw * 2) / 2;
}

export type FootSource = 'measured' | 'shoeSize';

export interface EffectiveFoot {
  mm: number;
  source: FootSource;
}

/** Fußlänge, die für Modell und Vergleich gilt: gemessen, sonst aus der Schuhgröße genähert, sonst keine. */
export function effectiveFootLength(b: Pick<BodyParameters, 'footLengthMm' | 'shoeSize'>): EffectiveFoot | null {
  if (b.footLengthMm !== undefined) return { mm: b.footLengthMm, source: 'measured' };
  if (b.shoeSize) return { mm: footLengthFromShoeSize(b.shoeSize.system, b.shoeSize.size), source: 'shoeSize' };
  return null;
}
