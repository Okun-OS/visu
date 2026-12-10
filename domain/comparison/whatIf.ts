/**
 * „Was wäre wenn?“ im Ganzkörper-Vergleich: vorübergehend geänderte Körpergröße einer Person (nie gespeichert).
 * Senkrechte Längen (Innenbeinlänge, Hüfthöhe) wachsen anteilig mit – so entspricht die exakte Neuanpassung der
 * gleichmäßig skalierten Vorschau beim Ziehen; Gewicht, Breiten und Füße bleiben wie angegeben. Rein.
 */
import type { BodyParameters } from '../measurement/schema';

export const WHAT_IF_MIN_MM = 1300;
export const WHAT_IF_MAX_MM = 2300;
export const WHAT_IF_STEP_MM = 5;

/** Körpergröße auf den Bereich und das Raster des Reglers bringen. */
export function clampWhatIf(mm: number): number {
  if (!Number.isFinite(mm)) return WHAT_IF_MIN_MM;
  return Math.min(WHAT_IF_MAX_MM, Math.max(WHAT_IF_MIN_MM, Math.round(mm / WHAT_IF_STEP_MM) * WHAT_IF_STEP_MM));
}

/** Körperdaten mit neuer Körpergröße (senkrechte Längen anteilig). `baseHeightMm`: Größe ohne Angabe. */
export function whatIfBody(b: BodyParameters, heightMm: number, baseHeightMm: number): BodyParameters {
  const base = b.heightMm ?? baseHeightMm;
  const k = base > 0 ? heightMm / base : 1;
  return {
    ...b,
    heightMm,
    ...(b.legLengthMm !== undefined ? { legLengthMm: Math.round(b.legLengthMm * k * 10) / 10 } : {}),
    ...(b.hipHeightMm !== undefined ? { hipHeightMm: Math.round(b.hipHeightMm * k * 10) / 10 } : {}),
  };
}
