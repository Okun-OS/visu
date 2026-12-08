/**
 * Diskretisierung des Modellprofils zu Dreiecksnetzen (reine Zahlen-Arrays, ohne Three.js).
 *
 * Maßtreue-Garantien (durch Tests abgesichert):
 * - Messringe (Basis, Mitte, distal) liegen exakt auf den Messpositionen. Ihr Polygonumfang
 *   entspricht exakt dem Sollumfang (Polygon-Korrektur gegenüber der idealen Ellipse).
 * - Die Spitze liegt exakt am Ende der Mittellinie (Bogenlänge L).
 * - Der Körper ist geschlossen (Basisdeckel), sodass das Netzvolumen bestimmbar ist.
 */
import { centerlineFrame } from '@/domain/model/centerline';
import { MODEL } from '@/domain/measurement/model-constants';
import { addScaled, smoothstep, sub, normalize, type Vec3 } from '@/domain/model/math';
import { createModelProfile, type ModelProfile } from '@/domain/model/profile';
import type { ResolvedModel } from '@/domain/measurement/resolve';

export interface MeshData {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
  /** 0 = Schafthaut, 1 = Eichel (für Materialübergang). */
  region: Float32Array;
  /** Oberflächenkoordinaten für den Hautshader: (Bogenlänge in mm, Umfangswinkel / 2π). */
  surf?: Float32Array;
  /** Lokaler mittlerer Radius (mm) für Shader-Details in echten Millimetern. */
  radius?: Float32Array;
}

export interface MeasureRing {
  position: 'base' | 'mid' | 'distal';
  s: number;
  /** Geschlossene Schleife (x,y,z …) mit `segments` Punkten. */
  points: Float32Array;
}

export interface ModelMeshes {
  body: MeshData;
  foreskin: MeshData | null;
  measureRings: MeasureRing[];
  /** Polylinie der Mittellinie (x,y,z …). */
  centerline: Float32Array;
  rimLoop: Float32Array;
  base: Vec3;
  tip: Vec3;
  /** Diagnose: Bogenlänge je Körper-Ring und Startindex der Ring-Vertices. */
  rings: { s: number; start: number }[];
  segments: number;
  profile: ModelProfile;
}

export interface MeshOptions {
  /** Vertices pro Ring (Standard 96). */
  segments?: number;
  /** Ringabstand im Schaft in mm (Standard 2). */
  shaftStepMm?: number;
  /** Anzahl Ringe in der Eichelzone (Standard 110). */
  glansRings?: number;
}

/** Polygonumfang der Querschnittsform an Stelle s mit `segments` Ecken. */
export function shapePolygonPerimeter(profile: ModelProfile, s: number, segments: number): number {
  let per = 0;
  let prev = profile.unitShape(s, 0);
  for (let i = 1; i <= segments; i++) {
    const o = profile.unitShape(s, (i / segments) * Math.PI * 2);
    per += Math.hypot(o.w - prev.w, o.u - prev.u);
    prev = o;
  }
  return per;
}

/**
 * Korrektur der Ring-Skalierung: Das Polygon mit `segments` Ecken erhält exakt den Sollumfang
 * (statt der feiner abgetasteten Idealform, die minimal größer wäre).
 */
function polygonFactor(profile: ModelProfile, s: number, segments: number): number {
  return profile.shapePerimeter(s) / shapePolygonPerimeter(profile, s, segments);
}

/** Bogenlängen der Körper-Ringe: Schaft gleichmäßig (inkl. exakter Messstellen), Eichelzone zur Spitze verdichtet. */
export function bodyRingStations(profile: ModelProfile, opts: Required<MeshOptions>): number[] {
  const L = profile.model.visibleLengthMm;
  const G = profile.model.glansLengthMm;
  const zoneStart = Math.max(profile.sDistal + 0.5, L - G - profile.sulcusWidth - 2);
  const stations = new Set<number>();
  const nShaft = Math.max(12, Math.ceil(zoneStart / opts.shaftStepMm));
  for (let i = 0; i <= nShaft; i++) stations.add((i / nShaft) * zoneStart);
  stations.add(profile.sBase);
  stations.add(profile.sMid);
  stations.add(profile.sDistal);
  const n = opts.glansRings;
  for (let i = 1; i < n; i++) {
    const t = i / n;
    stations.add(zoneStart + (L - zoneStart) * (1 - Math.pow(1 - t, 1.7)));
  }
  return [...stations].filter((s) => s >= 0 && s < L - 1e-6).sort((a, b) => a - b);
}

function computeNormals(positions: Float32Array, indices: Uint32Array): Float32Array {
  const normals = new Float32Array(positions.length);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]! * 3;
    const b = indices[i + 1]! * 3;
    const c = indices[i + 2]! * 3;
    const abx = positions[b]! - positions[a]!;
    const aby = positions[b + 1]! - positions[a + 1]!;
    const abz = positions[b + 2]! - positions[a + 2]!;
    const acx = positions[c]! - positions[a]!;
    const acy = positions[c + 1]! - positions[a + 1]!;
    const acz = positions[c + 2]! - positions[a + 2]!;
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    for (const v of [a, b, c]) {
      normals[v] = normals[v]! + nx;
      normals[v + 1] = normals[v + 1]! + ny;
      normals[v + 2] = normals[v + 2]! + nz;
    }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const l = Math.hypot(normals[i]!, normals[i + 1]!, normals[i + 2]!) || 1;
    normals[i] = normals[i]! / l;
    normals[i + 1] = normals[i + 1]! / l;
    normals[i + 2] = normals[i + 2]! / l;
  }
  return normals;
}

function buildBody(profile: ModelProfile, opts: Required<MeshOptions>) {
  const M = opts.segments;
  const stations = bodyRingStations(profile, opts);
  const L = profile.model.visibleLengthMm;

  const pos: number[] = [];
  const region: number[] = [];
  const surf: number[] = [];
  const radius: number[] = [];
  const rings: { s: number; start: number }[] = [];

  for (const s of stations) {
    const f = centerlineFrame(profile.spec, s);
    const k = polygonFactor(profile, s, M);
    rings.push({ s, start: pos.length / 3 });
    for (let j = 0; j < M; j++) {
      const a = (j / M) * Math.PI * 2;
      // Querschnitt der Anatomie; Schaftringe haben als Polygon exakt den Sollumfang.
      const o = profile.localOffset(s, a);
      let pt = addScaled(addScaled(f.p, f.w, k * o.w), f.u, k * o.u);
      const inset = profile.meatusInset(s, a);
      if (inset > 0) pt = addScaled(pt, normalize(sub(pt, f.p)), -inset);
      pos.push(pt[0], pt[1], pt[2]);
      const tc = profile.coronaS(a);
      region.push(smoothstep((s - tc + 0.4) / 1.2));
      surf.push(s, j / M);
      radius.push(profile.equivalentCircumference(s, a) / (2 * Math.PI));
    }
  }
  // Spitze (Apex) und Basismittelpunkt
  const tipFrame = centerlineFrame(profile.spec, L);
  const apexIndex = pos.length / 3;
  pos.push(tipFrame.p[0], tipFrame.p[1], tipFrame.p[2]);
  region.push(1);
  surf.push(L, 0.5);
  radius.push(0.5);
  const baseIndex = pos.length / 3;
  pos.push(0, 0, 0);
  region.push(0);
  surf.push(0, 0);
  radius.push(1);

  const idx: number[] = [];
  for (let r = 0; r < rings.length - 1; r++) {
    const a0 = rings[r]!.start;
    const b0 = rings[r + 1]!.start;
    for (let j = 0; j < M; j++) {
      const j1 = (j + 1) % M;
      // Orientierung: Normale zeigt nach außen.
      idx.push(a0 + j, a0 + j1, b0 + j);
      idx.push(a0 + j1, b0 + j1, b0 + j);
    }
  }
  const last = rings[rings.length - 1]!.start;
  for (let j = 0; j < M; j++) idx.push(last + j, last + ((j + 1) % M), apexIndex);
  const first = rings[0]!.start;
  for (let j = 0; j < M; j++) idx.push(first + ((j + 1) % M), first + j, baseIndex);

  const positions = new Float32Array(pos);
  const indices = new Uint32Array(idx);
  return {
    mesh: {
      positions,
      normals: computeNormals(positions, indices),
      indices,
      region: new Float32Array(region),
      surf: new Float32Array(surf),
      radius: new Float32Array(radius),
    },
    rings,
  };
}

/** Vorhaut als separate, offene Schale mit abgerundeter Lippe. */
function buildForeskin(profile: ModelProfile, opts: Required<MeshOptions>): MeshData | null {
  const m = profile.model;
  if (m.circumcised) return null;
  const c = Math.min(1, Math.max(0, m.foreskinCoverage));
  const M = opts.segments;
  const L = m.visibleLengthMm;
  const t = MODEL.foreskinThicknessMm;
  const ws = profile.sulcusWidth;
  const openC = 0.22 * profile.rimEquivalentCircumference;
  const rows = 70;

  const envelope = (s: number, a: number) => {
    const tc = profile.coronaS(a);
    if (s <= tc) return profile.shaftCircumference(Math.min(s, L));
    return Math.max(s < L ? profile.equivalentCircumference(s, a) : 0, openC, s < tc + 0.3 * profile.glansLengthAt(a) ? profile.shaftCircumference(tc) : 0);
  };

  const pos: number[] = [];
  const region: number[] = [];
  const surf: number[] = [];
  const radius: number[] = [];
  // Zeilen: 0..rows-1 äußere Schale, danach 2 Lippenringe (Umkehr nach innen)
  const totalRows = rows + 2;
  for (let r = 0; r < totalRows; r++) {
    for (let j = 0; j < M; j++) {
      const a = (j / M) * Math.PI * 2;
      const tc = profile.coronaS(a);
      const gl = profile.glansLengthAt(a);
      const sStart = Math.max(0, tc - ws - 18);
      const sEnd = tc - 0.5 * ws + c * (gl + 0.5 * ws + 2);
      let s: number;
      let thick: number;
      if (r < rows) {
        const tau = r / (rows - 1);
        s = sStart + tau * (sEnd - sStart);
        thick = t * smoothstep(tau / 0.35);
      } else if (r === rows) {
        s = sEnd + t * 0.5;
        thick = t * 0.5;
      } else {
        s = sEnd;
        thick = 0.05;
      }
      const sc = Math.min(s, L);
      const f = centerlineFrame(profile.spec, sc);
      const extra = s - sc; // jenseits der Spitze entlang der Spitzentangente verlängern
      const base = addScaled(f.p, f.t, extra);
      const C = envelope(s, a) + 2 * Math.PI * thick;
      const k = C / profile.shapePerimeter(sc);
      const o = profile.unitShape(sc, a);
      const pt = addScaled(addScaled(base, f.w, k * o.w), f.u, k * o.u);
      pos.push(pt[0], pt[1], pt[2]);
      region.push(0);
      surf.push(sc, j / M);
      radius.push(C / (2 * Math.PI));
    }
  }
  const idx: number[] = [];
  for (let r = 0; r < totalRows - 1; r++) {
    const a0 = r * M;
    const b0 = (r + 1) * M;
    for (let j = 0; j < M; j++) {
      const j1 = (j + 1) % M;
      idx.push(a0 + j, a0 + j1, b0 + j);
      idx.push(a0 + j1, b0 + j1, b0 + j);
    }
  }
  const positions = new Float32Array(pos);
  const indices = new Uint32Array(idx);
  return {
    positions,
    normals: computeNormals(positions, indices),
    indices,
    region: new Float32Array(region),
    surf: new Float32Array(surf),
    radius: new Float32Array(radius),
  };
}

function loop(points: Vec3[]): Float32Array {
  const out = new Float32Array(points.length * 3);
  points.forEach((p, i) => out.set(p, i * 3));
  return out;
}

export function buildModelMeshes(model: ResolvedModel, options: MeshOptions = {}): ModelMeshes {
  const opts: Required<MeshOptions> = {
    segments: options.segments ?? 96,
    shaftStepMm: options.shaftStepMm ?? 2,
    glansRings: options.glansRings ?? 110,
  };
  const profile = createModelProfile(model);
  const { mesh: body, rings } = buildBody(profile, opts);
  const M = opts.segments;

  const measureRings: MeasureRing[] = (
    [
      ['base', profile.sBase],
      ['mid', profile.sMid],
      ['distal', profile.sDistal],
    ] as const
  ).map(([position, s]) => {
    const f = centerlineFrame(profile.spec, s);
    const k = profile.shaftCircumference(s) / shapePolygonPerimeter(profile, s, M);
    const pts: Vec3[] = [];
    for (let j = 0; j < M; j++) {
      const o = profile.unitShape(s, (j / M) * Math.PI * 2);
      pts.push(addScaled(addScaled(f.p, f.w, k * o.w), f.u, k * o.u));
    }
    return { position, s, points: loop(pts) };
  });

  const cl: Vec3[] = [];
  const n = 200;
  for (let i = 0; i <= n; i++) cl.push(centerlineFrame(profile.spec, (i / n) * model.visibleLengthMm).p);

  const rim: Vec3[] = [];
  for (let j = 0; j < M; j++) {
    const a = (j / M) * Math.PI * 2;
    rim.push(profile.surfacePoint(profile.coronaS(a) + MODEL.coronaRimFraction * profile.glansLengthAt(a), a));
  }

  return {
    body,
    foreskin: buildForeskin(profile, opts),
    measureRings,
    centerline: loop(cl),
    rimLoop: loop(rim),
    base: [0, 0, 0],
    tip: centerlineFrame(profile.spec, model.visibleLengthMm).p,
    rings,
    segments: M,
    profile,
  };
}
