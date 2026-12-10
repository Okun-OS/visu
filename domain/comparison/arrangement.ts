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
  /** Anhebung über den Boden in mm (Schuhe, Podest); ohne Angabe 0. */
  y?: number;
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
  return [p.x + local[0] * c + local[2] * s, local[1] + (p.y ?? 0), p.z - local[0] * s + local[2] * c];
}

// ------------------------------------------------------------------ Rücken an Rücken mit echter Berührung --

/** Raster des Rückenprofils: Höhe und Breite je Zelle (mm). */
export const REAR_BIN_Y_MM = 10;
export const REAR_BIN_Z_MM = 15;

/**
 * Rückenprofil eines Körpers: je Zelle (Höhe y, Seite z) der hinterste Punkt (kleinstes x). Schlüssel `iy * 4096 + iz`
 * mit `iz` versetzt um 2048, damit negative z eindeutig bleiben. Nur die gerenderten Vertices (`count`).
 */
export function rearProfile(positions: ArrayLike<number>, count: number): Map<number, number> {
  const rear = new Map<number, number>();
  for (let i = 0; i < count; i++) {
    const x = positions[i * 3]!;
    const iy = Math.floor(positions[i * 3 + 1]! / REAR_BIN_Y_MM);
    const iz = Math.floor(positions[i * 3 + 2]! / REAR_BIN_Z_MM) + 2048;
    const k = iy * 4096 + iz;
    const cur = rear.get(k);
    if (cur === undefined || x < cur) rear.set(k, x);
  }
  return rear;
}

/**
 * Rückenprofil in Welthöhen: Körperprofil um `liftMm` angehoben (ganze Zellen) und Quader unter der Person (Podest,
 * Sohlen; Körperkoordinaten) eingetragen – deren Rückseite zählt als hinterster Punkt. So berühren sich bei „Rücken an
 * Rücken“ auch unterschiedlich hoch stehende Personen richtig, und kein Podest ragt in den anderen Körper.
 */
export function liftedRearProfile(
  rear: Map<number, number>,
  liftMm: number,
  blocks: readonly { min: readonly [number, number, number]; max: readonly [number, number, number] }[] = [],
): Map<number, number> {
  const shift = Math.round(liftMm / REAR_BIN_Y_MM);
  const out = new Map<number, number>();
  const put = (k: number, x: number) => {
    const cur = out.get(k);
    if (cur === undefined || x < cur) out.set(k, x);
  };
  for (const [k, x] of rear) {
    const iy = Math.floor(k / 4096);
    put((iy + shift) * 4096 + (k - iy * 4096), x);
  }
  for (const b of blocks) {
    const y0 = Math.floor(b.min[1] / REAR_BIN_Y_MM);
    const y1 = Math.ceil(b.max[1] / REAR_BIN_Y_MM) - 1;
    const z0 = Math.floor(b.min[2] / REAR_BIN_Z_MM);
    const z1 = Math.ceil(b.max[2] / REAR_BIN_Z_MM) - 1;
    for (let iy = y0; iy <= y1; iy++) for (let iz = z0; iz <= z1; iz++) put(iy * 4096 + iz + 2048, b.min[0]);
  }
  return out;
}

/**
 * Rücken an Rücken, so dass sich die Körper **berühren**: B ist um 180° gedreht (Welt-x = P − x, Welt-z = −z). Für
 * jede Zelle, in der beide Körper liegen (B seitenverkehrt), darf B nicht in A eindringen: P ≤ rA + rB. Der größte
 * zulässige Wert ist das Minimum über alle gemeinsamen Zellen – dort berühren sich die Körper (z. B. Gesäß an Gesäß
 * oder Schulterblatt an Gesäß), ohne dass Arme oder Fersen einen künstlichen Abstand erzwingen.
 * Ohne gemeinsame Zellen: Rückfall auf die hintersten Punkte.
 */
export function backToBackTouching(a: Map<number, number>, b: Map<number, number>, fallback: [PersonFootprint, PersonFootprint]): [Placement, Placement] {
  let p = Infinity;
  for (const [k, ra] of a) {
    const iy = Math.floor(k / 4096);
    const iz = (k % 4096) - 2048;
    // Spiegelung z → −z: Zelle iz ↔ −iz − 1 (Zellgrenzen bei Vielfachen der Breite)
    const rb = b.get(iy * 4096 + (-iz - 1 + 2048));
    if (rb === undefined) continue;
    p = Math.min(p, ra + rb);
  }
  if (!Number.isFinite(p)) return backToBack(fallback[0], fallback[1], 0);
  return [
    { x: 0, z: 0, yaw: 0 },
    { x: p, z: 0, yaw: Math.PI },
  ];
}
