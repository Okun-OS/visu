/**
 * Hodensack als parametrisches Netz (reine Darstellung, keine Messgröße, ADR-0011).
 *
 * Modellannahmen: Größe relativ zum Basisumfang, zwei Hodenwölbungen, mittige Raphe-Furche,
 * leichte Asymmetrie (linke Seite tiefer), Hängegrad. Koordinaten wie das Penismodell
 * (Ursprung = Basismitte, +X vom Körper weg, +Y oben, +Z rechts); der Hodensack hängt
 * unabhängig von der Pose des Penis nach unten.
 */
import { smoothstep } from '@/domain/model/math';
import type { MeshData } from './mesh';

export interface ScrotumSpec {
  /** Basisumfang des Penis in mm (für die Größenrelation). */
  baseCircumferenceMm: number;
  /** Relative Größe (1 = Standard). */
  scale: number;
  /** Hängegrad 0 (straff) … 1 (hängend). */
  hang: number;
}

/** Standardabmessungen (Modellannahme) bei Basisumfang 117 mm, Größe 1, Hängegrad 0,4. */
export const SCROTUM_DEFAULTS = { widthMm: 58, depthMm: 46, heightMm: 52, scale: 1, hang: 0.4 } as const;

const gauss = (d: number, w: number) => Math.exp(-(d / w) * (d / w));

export function scrotumDimensions(spec: ScrotumSpec): { width: number; depth: number; height: number; center: [number, number, number] } {
  const rel = Math.min(1.25, Math.max(0.8, spec.baseCircumferenceMm / 117));
  const k = spec.scale * (0.6 + 0.4 * rel);
  const width = SCROTUM_DEFAULTS.widthMm * k;
  const depth = SCROTUM_DEFAULTS.depthMm * k;
  const height = SCROTUM_DEFAULTS.heightMm * k * (1 + 0.45 * spec.hang);
  const baseR = spec.baseCircumferenceMm / (2 * Math.PI);
  // Ansatz an der Unterseite der Penisbasis: Der Hals reicht bis in den Schaft hinein (dort verdeckt),
  // sodass der Übergang von der Schaftunterseite in den Hodensack fließend wirkt.
  const center: [number, number, number] = [depth * 0.02, -(baseR * 0.3 + height * 0.5), 0];
  return { width, depth, height, center };
}

export function buildScrotum(spec: ScrotumSpec, rings = 56, segments = 72): MeshData {
  const { width, depth, height, center } = scrotumDimensions(spec);
  const rx = depth / 2;
  const ry = height / 2;
  const rz = width / 2;
  const pos: number[] = [];
  const region: number[] = [];
  const surf: number[] = [];
  const radius: number[] = [];
  for (let i = 0; i <= rings; i++) {
    const th = (i / rings) * Math.PI; // 0 = oben (Ansatz), π = unten
    const lower = smoothstep((th - 0.9) / 0.9);
    for (let j = 0; j < segments; j++) {
      const ph = (j / segments) * Math.PI * 2; // 0 = vorne (+X)
      const sx = Math.sin(th) * Math.cos(ph);
      const sy = Math.cos(th);
      const sz = Math.sin(th) * Math.sin(ph);
      let r = 1;
      // zwei Hodenwölbungen (unteres Zweidrittel) und Raphe-Furche
      const testes = smoothstep((th - 0.7) / 0.8);
      r *= 1 + 0.09 * (gauss(sz - 0.52, 0.34) + gauss(sz + 0.52, 0.34)) * testes;
      r *= 1 - 0.09 * gauss(sz, 0.14) * lower;
      // Birnenform: oben schmalerer, aber kräftiger Hals, unten breiter
      r *= 0.8 + 0.2 * smoothstep(th / 1.1);
      const pear = 1 + 0.06 * smoothstep((th - 1.3) / 1.0);
      let x = sx * rx * r * pear;
      let y = sy * ry * r;
      const z = sz * rz * r * (1 + 0.04 * smoothstep((th - 1.3) / 1.0));
      // linke Seite (−Z) etwas tiefer, Hängegrad verlängert den unteren Teil
      y -= 3 * spec.scale * smoothstep((-sz - 0.1) / 0.5) * lower;
      y -= spec.hang * 7 * spec.scale * ((1 - sy) / 2) ** 2;
      // Rückseite leicht abgeflacht (liegt am Körper/den Oberschenkeln an)
      if (x < 0) x *= 0.85;
      pos.push(center[0] + x, center[1] + y, center[2] + z);
      region.push(0);
      surf.push(th * ry, j / segments);
      radius.push(rz);
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < segments; j++) {
      const a = i * segments + j;
      const b = i * segments + ((j + 1) % segments);
      const c = (i + 1) * segments + j;
      const d = (i + 1) * segments + ((j + 1) % segments);
      // nach außen orientiert
      idx.push(a, b, c, b, d, c);
    }
  }
  const positions = new Float32Array(pos);
  const indices = new Uint32Array(idx);
  // Normalen: Flächenmittel
  const normals = new Float32Array(positions.length);
  for (let t = 0; t < indices.length; t += 3) {
    const ia = indices[t]! * 3;
    const ib = indices[t + 1]! * 3;
    const ic = indices[t + 2]! * 3;
    const ux = positions[ib]! - positions[ia]!;
    const uy = positions[ib + 1]! - positions[ia + 1]!;
    const uz = positions[ib + 2]! - positions[ia + 2]!;
    const vx = positions[ic]! - positions[ia]!;
    const vy = positions[ic + 1]! - positions[ia + 1]!;
    const vz = positions[ic + 2]! - positions[ia + 2]!;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    for (const v of [ia, ib, ic]) {
      normals[v] = normals[v]! + nx;
      normals[v + 1] = normals[v + 1]! + ny;
      normals[v + 2] = normals[v + 2]! + nz;
    }
  }
  for (let v = 0; v < normals.length; v += 3) {
    const l = Math.hypot(normals[v]!, normals[v + 1]!, normals[v + 2]!) || 1;
    normals[v] = normals[v]! / l;
    normals[v + 1] = normals[v + 1]! / l;
    normals[v + 2] = normals[v + 2]! / l;
  }
  return { positions, normals, indices, region: new Float32Array(region), surf: new Float32Array(surf), radius: new Float32Array(radius) };
}
