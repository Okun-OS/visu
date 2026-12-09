/**
 * Anordnung im Vergleich (rein, ohne 3D-Bibliothek).
 *
 * Koordinaten wie im Viewer: +X vorne (Blickrichtung der Person bzw. Richtung des Modells), +Y oben, +Z rechts,
 * Boden bei y = 0. Eine Drehung um 180° (yaw = π) bildet (x, y, z) auf (−x, y, −z) ab.
 *
 * Personen (ganzer Körper):
 * - `sideBySide`: Schulter an Schulter, alle blicken nach vorne (+X), seitlicher Abstand `gap`.
 * - `backToBack`: Rücken an Rücken (klassischer Größenvergleich); die hintersten Körperpunkte berühren sich.
 * - `facing`: einander zugewandt, Penisspitzen mit Abstand `gap`.
 * Nur Modelle:
 * - `tipToTip`: Modell B um 180° gedreht, Spitzen mit Abstand `gap` (direkter Längenvergleich).
 */

export type PersonArrangement = 'sideBySide' | 'backToBack' | 'facing';

/** Körpermaße einer Person in ihren eigenen Koordinaten (Blick nach +X). */
export interface PersonFootprint {
  /** Hinterster Körperpunkt (kleinstes x, meist negativ). */
  backX: number;
  /** Größter seitlicher Abstand von der Körpermitte (inkl. Arme). */
  halfWidthZ: number;
  /** x der Penisspitze (Ansatz + sichtbare Strecke in Blickrichtung). */
  tipX: number;
}

export interface Placement {
  /** Verschiebung in mm. */
  x: number;
  z: number;
  /** Drehung um die Hochachse (0 = Blick nach +X, π = Blick nach −X). */
  yaw: number;
}

/** Platzierung mehrerer Personen nebeneinander (zentriert um z = 0). */
export function sideBySide(people: readonly PersonFootprint[], gapMm: number): Placement[] {
  const z: number[] = [];
  let cur = 0;
  people.forEach((p, i) => {
    if (i > 0) cur += people[i - 1]!.halfWidthZ + gapMm + p.halfWidthZ;
    z.push(cur);
  });
  const mid = z.length ? (z[0]! + z[z.length - 1]!) / 2 : 0;
  return z.map((v) => ({ x: 0, z: v - mid, yaw: 0 }));
}

/** Zwei Personen Rücken an Rücken: A blickt nach +X, B nach −X; die hintersten Punkte berühren sich (gap ≥ 0). */
export function backToBack(a: PersonFootprint, b: PersonFootprint, gapMm = 0): [Placement, Placement] {
  // B gedreht: lokales x → Welt P − x; hinterster Punkt von B liegt bei P − backX_B und soll a.backX − gap sein.
  return [
    { x: 0, z: 0, yaw: 0 },
    { x: a.backX - gapMm + b.backX, z: 0, yaw: Math.PI },
  ];
}

/** Zwei Personen einander zugewandt, Penisspitzen im Abstand `gap`. */
export function facing(a: PersonFootprint, b: PersonFootprint, gapMm: number): [Placement, Placement] {
  // Spitze A bei a.tipX; Spitze B (gedreht) bei P − b.tipX = a.tipX + gap.
  return [
    { x: 0, z: 0, yaw: 0 },
    { x: a.tipX + gapMm + b.tipX, z: 0, yaw: Math.PI },
  ];
}

/** Nur Modelle: B gedreht, Spitzen im Abstand `gap`. `tipA`/`tipB` = x der Spitzen in eigenen Koordinaten. */
export function tipToTip(tipA: number, tipB: number, gapMm: number): [Placement, Placement] {
  return [
    { x: 0, z: 0, yaw: 0 },
    { x: tipA + gapMm + tipB, z: 0, yaw: Math.PI },
  ];
}

/** Lokalen Punkt einer platzierten Person/eines Modells in Weltkoordinaten umrechnen. */
export function placePoint(p: Placement, local: readonly [number, number, number]): [number, number, number] {
  const c = Math.cos(p.yaw);
  const s = Math.sin(p.yaw);
  // Drehung um +Y: x' = x cos + z sin, z' = −x sin + z cos
  return [p.x + local[0] * c + local[2] * s, local[1], p.z - local[0] * s + local[2] * c];
}
