/**
 * Messfunktionen direkt am Netz – unabhängig von der Modellmathematik.
 * Sie dienen den Maßtreue-Tests und der Kontrolle von Exporten.
 */
import type { Vec3 } from '@/domain/model/math';

export function closedLoopLength(points: Float32Array): number {
  const n = points.length / 3;
  let len = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    len += Math.hypot(points[j * 3]! - points[i * 3]!, points[j * 3 + 1]! - points[i * 3 + 1]!, points[j * 3 + 2]! - points[i * 3 + 2]!);
  }
  return len;
}

export function polylineLength(points: Float32Array): number {
  const n = points.length / 3;
  let len = 0;
  for (let i = 0; i < n - 1; i++) {
    len += Math.hypot(points[(i + 1) * 3]! - points[i * 3]!, points[(i + 1) * 3 + 1]! - points[i * 3 + 1]!, points[(i + 1) * 3 + 2]! - points[i * 3 + 2]!);
  }
  return len;
}

/** Umfang eines Rings im Vertex-Array (Startindex, Anzahl Vertices). */
export function ringPerimeter(positions: Float32Array, start: number, count: number): number {
  return closedLoopLength(positions.subarray(start * 3, (start + count) * 3));
}

/** Volumen eines geschlossenen, nach außen orientierten Dreiecksnetzes (Divergenzsatz). */
export function meshVolume(positions: Float32Array, indices: Uint32Array): number {
  let v = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]! * 3;
    const b = indices[i + 1]! * 3;
    const c = indices[i + 2]! * 3;
    const ax = positions[a]!, ay = positions[a + 1]!, az = positions[a + 2]!;
    const bx = positions[b]!, by = positions[b + 1]!, bz = positions[b + 2]!;
    const cx = positions[c]!, cy = positions[c + 1]!, cz = positions[c + 2]!;
    v += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  return v / 6;
}

export function boundingBox(positions: Float32Array): { min: Vec3; max: Vec3 } {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const v = positions[i + k]!;
      if (v < min[k]!) min[k] = v;
      if (v > max[k]!) max[k] = v;
    }
  }
  return { min: min as unknown as Vec3, max: max as unknown as Vec3 };
}
