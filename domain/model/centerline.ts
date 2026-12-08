/**
 * Mittellinie des sichtbaren Modells als Kreisbogen konstanter Krümmung.
 *
 * Koordinatensystem (Modellraum, Einheit mm):
 * - Ursprung: Mittelpunkt der Basisebene (Übergang Körper → Penis).
 * - +X: Basistangente (vom Körper weg), +Y: dorsal (oben), +Z: rechts (aus Sicht der Person).
 *
 * Krümmung: Gesamtwinkel θ zwischen Basis- und Spitzentangente, Richtung φ in der Y-Z-Ebene
 * (φ = 0 dorsal, 90° rechts, 180° ventral, 270° links). κ = θ / L.
 *
 * Der Rahmen (T, U, W) ist rotationsminimierend: Bei konstanter Krümmung entspricht er dem
 * Frenet-Rahmen, gedreht um die Binormale. U bleibt die „dorsale“ Richtung des Querschnitts.
 */
import { cross, type Vec3 } from './math';

export interface CenterlineFrame {
  /** Position auf der Mittellinie. */
  p: Vec3;
  /** Tangente (Längsrichtung). */
  t: Vec3;
  /** Dorsale Richtung des Querschnitts (Höhe). */
  u: Vec3;
  /** Laterale Richtung des Querschnitts (Breite, nach rechts). */
  w: Vec3;
}

export interface CenterlineSpec {
  length: number;
  curvatureRad: number;
  directionRad: number;
}

export function centerlineFrame(spec: CenterlineSpec, s: number): CenterlineFrame {
  const { length: L, curvatureRad: theta, directionRad: phi } = spec;
  const cphi = Math.cos(phi);
  const sphi = Math.sin(phi);
  // n: Krümmungsrichtung, b: Binormale X × n
  const n: Vec3 = [0, cphi, sphi];
  const b: Vec3 = [0, -sphi, cphi];

  if (theta < 1e-9 || L <= 0) {
    return { p: [s, 0, 0], t: [1, 0, 0], u: [0, 1, 0], w: [0, 0, 1] };
  }
  const k = theta / L;
  const a = k * s;
  const sa = Math.sin(a);
  const ca = Math.cos(a);
  const p: Vec3 = [sa / k, (n[1] * (1 - ca)) / k, (n[2] * (1 - ca)) / k];
  const t: Vec3 = [ca, n[1] * sa, n[2] * sa];
  const N: Vec3 = [-sa, n[1] * ca, n[2] * ca];
  const u: Vec3 = [cphi * N[0] - sphi * b[0], cphi * N[1] - sphi * b[1], cphi * N[2] - sphi * b[2]];
  const w = cross(t, u);
  return { p, t, u, w };
}

/** Spitze (Ende der Mittellinie). */
export function tipPosition(spec: CenterlineSpec): Vec3 {
  return centerlineFrame(spec, spec.length).p;
}
