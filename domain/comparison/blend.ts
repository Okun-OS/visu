/**
 * Überblenden zwischen zwei Modellen (A → B) für den Vergleich – rein und deterministisch.
 *
 * Alle Zahlenwerte, die in beiden Profilen vorhanden sind, werden linear interpoliert (Länge, Umfänge, Eichelmaße,
 * Querschnitt, Krümmung, Pose, Erscheinungsregler). Winkel der Krümmungsrichtung über den kürzeren Weg. Nicht-Zahlen
 * (Eichelform, Beschneidung, Hautton, Protokoll) und nur einseitig vorhandene Werte wechseln bei t = 0,5.
 * Das Ergebnis ist eine **Zwischenform zur Veranschaulichung**, kein gemessenes Profil (Herkunft „synthetisch“).
 */
import type { ProfileContent } from '../measurement/schema';

const ANGLE_KEYS = new Set(['curvatureDirectionDeg']);

function lerpAngle(a: number, b: number, t: number): number {
  const d = ((((b - a) % 360) + 540) % 360) - 180;
  return (((a + d * t) % 360) + 360) % 360;
}

function blendValue(a: unknown, b: unknown, t: number, key: string): unknown {
  if (typeof a === 'number' && typeof b === 'number') return ANGLE_KEYS.has(key) ? lerpAngle(a, b, t) : a + (b - a) * t;
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    const out: Record<string, unknown> = {};
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of keys) {
      const va = (a as Record<string, unknown>)[k];
      const vb = (b as Record<string, unknown>)[k];
      const v = va === undefined || vb === undefined ? (t < 0.5 ? va : vb) : blendValue(va, vb, t, k);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  return t < 0.5 ? a : b;
}

/** Zwischenform zwischen A (t = 0) und B (t = 1); t wird auf [0, 1] begrenzt. */
export function blendContent(a: ProfileContent, b: ProfileContent, t: number): ProfileContent {
  const tt = Math.max(0, Math.min(1, t));
  const out = blendValue(a, b, tt, '') as ProfileContent;
  // Zweiter Zustand gehört zu einem konkreten Profil, nicht zur Zwischenform
  delete out.measurements.otherState;
  out.provenance = 'synthetic';
  return out;
}
