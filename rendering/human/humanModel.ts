/**
 * Realistischer, parametrischer Körper auf Basis des MakeHuman-Basismeshes hm08 (CC0, ADR-0010).
 *
 * Reine Rechenlogik (ohne Three.js): Targets laden, nach MakeHuman-Makrologik gewichten, Körpermaße
 * exakt anpassen und in das Koordinatensystem der App überführen (mm; +X vorne, +Y oben, +Z rechts).
 *
 * Maßtreue: Die Körpergröße wird durch gleichmäßige Skalierung **exakt** erreicht. Beinlänge,
 * Schulter- und Hüftbreite werden über Mess-Targets per Bisektion angepasst. Ist ein Wert mit dem
 * Modell nicht erreichbar, wird der erreichte Wert angezeigt und gekennzeichnet (keine stille Korrektur).
 */
import { effectiveFootLength } from '@/domain/body/feet';
import type { BodyParameters, Build } from '@/domain/measurement/schema';

export interface SparseTargetMeta {
  name: string;
  count: number;
  scale: number;
  idxOffset: number;
  deltaOffset: number;
}

export type HumanSex = 'male' | 'female';

export interface HumanManifest {
  format: 'visu-human';
  version: number;
  /** Ausgangsform und Makro-Targets (fehlt bei älteren Assets: männlich). */
  sex?: HumanSex;
  vertexCount: number;
  renderVertexCount: number;
  triangleCount: number;
  positionsOffset: number;
  indicesOffset: number;
  binSha256: string;
  extras: Record<string, { start: number; count: number }>;
  landmarks: {
    acromionA: number;
    acromionB: number;
    hipsLoop: number[];
    pubicLow: number;
    pubicHigh: number;
    crotch: number;
    nippleL: number;
    nippleR: number;
  };
  targets: SparseTargetMeta[];
  /** Skinning-Gewichte der Arme (Standard-Rig, CC0) für die entspannte Armhaltung. */
  arms?: Record<'L' | 'R', { count: number; idxOffset: number; wOffset: number }>;
  /** Texturkoordinaten (optional): Render-Vertices je (Vertex, UV), Dreiecke darauf. */
  uv?: { renderVertexCount: number; triangleCount: number; baseIndexOffset: number; uvOffset: number; indicesOffset: number };
  /** Vereinfachtes Skelett für Posen/Animation (optional, siehe `rig.ts`). */
  rig?: HumanRigManifest;
}

/**
 * Vereinfachtes Skelett im Manifest: Knochen (Eltern vor Kindern) mit Kopf-/End-Gelenkpunkt als Name eines
 * `extras`-Eintrags (Mittel dieser Vertices), Skinning je Vertex (alle `vertexCount`) mit 4 Einflüssen.
 */
export interface HumanRigManifest {
  source: string;
  influences: number;
  bones: { name: string; parent: string | null; head: string; tail: string }[];
  /** Uint8 × vertexCount × 4: Knochennummern. */
  skinIndexOffset: number;
  /** Uint8 × vertexCount × 4: Gewichte, Summe je Vertex genau 255. */
  skinWeightOffset: number;
}

/** Bereich von Zusatz-Vertices (Gelenkpunkt = Mittel dieser Vertices). */
export interface ExtraRange {
  start: number;
  count: number;
}

/** Skelettdaten des Assets (geparst); Gelenkpositionen ergeben sich erst aus den angepassten Vertices. */
export interface HumanRigData {
  bones: { name: string; parent: number; head: ExtraRange; tail: ExtraRange }[];
  skinIndex: Uint8Array;
  skinWeight: Uint8Array;
}

export interface ArmWeights {
  idx: Uint16Array;
  w: Uint8Array;
}

export interface SparseTarget {
  idx: Uint16Array;
  d: Int16Array;
  scale: number;
}

export interface HumanAsset {
  manifest: HumanManifest;
  base: Float32Array;
  indices: Uint16Array;
  targets: Map<string, SparseTarget>;
  arms: Partial<Record<'L' | 'R', ArmWeights>>;
  uv: HumanUV | null;
  rig: HumanRigData | null;
}

function parseRig(manifest: HumanManifest, buf: ArrayBuffer): HumanRigData | null {
  const r = manifest.rig;
  if (!r || r.influences !== 4) return null;
  const names = r.bones.map((b) => b.name);
  const bones: HumanRigData['bones'] = [];
  for (const b of r.bones) {
    const head = manifest.extras[b.head];
    const tail = manifest.extras[b.tail];
    const parent = b.parent === null ? -1 : names.indexOf(b.parent);
    // Eltern müssen vor dem Kind stehen (Vorwärtsrechnung in einem Durchlauf)
    if (!head || !tail || (b.parent !== null && (parent < 0 || parent >= bones.length))) return null;
    bones.push({ name: b.name, parent, head, tail });
  }
  return {
    bones,
    skinIndex: new Uint8Array(buf, r.skinIndexOffset, manifest.vertexCount * 4),
    skinWeight: new Uint8Array(buf, r.skinWeightOffset, manifest.vertexCount * 4),
  };
}

export function parseHumanAsset(manifest: HumanManifest, buf: ArrayBuffer): HumanAsset {
  if (manifest.format !== 'visu-human' || manifest.version !== 1) throw new Error('Unbekanntes Körper-Asset-Format');
  const base = new Float32Array(buf, manifest.positionsOffset, manifest.vertexCount * 3);
  const indices = new Uint16Array(buf, manifest.indicesOffset, manifest.triangleCount * 3);
  const targets = new Map<string, SparseTarget>();
  for (const t of manifest.targets) {
    targets.set(t.name, {
      idx: new Uint16Array(buf, t.idxOffset, t.count),
      d: new Int16Array(buf, t.deltaOffset, t.count * 3),
      scale: t.scale,
    });
  }
  const arms: HumanAsset['arms'] = {};
  for (const side of ['L', 'R'] as const) {
    const a = manifest.arms?.[side];
    if (a) arms[side] = { idx: new Uint16Array(buf, a.idxOffset, a.count), w: new Uint8Array(buf, a.wOffset, a.count) };
  }
  const u = manifest.uv;
  const uv: HumanUV | null = u
    ? {
        base: new Uint16Array(buf, u.baseIndexOffset, u.renderVertexCount),
        uvs: new Float32Array(buf, u.uvOffset, u.renderVertexCount * 2),
        indices: new Uint16Array(buf, u.indicesOffset, u.triangleCount * 3),
      }
    : null;
  return { manifest, base, indices, targets, arms, uv, rig: parseRig(manifest, buf) };
}

// ------------------------------------------------------------------------------------ Makros --

export interface MacroParams {
  /** MakeHuman-Alterswert: 0,5 = 25 Jahre, 1 = 90 Jahre (Kinder sind ausgeschlossen). */
  age01: number;
  muscle01: number;
  weight01: number;
  height01: number;
  proportions01: number;
}

export interface FitWeights {
  shoulder: number;
  legs: number;
  hips: number;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const tri = (v: number) => ({ min: Math.max(0, 1 - v * 2), avg: 0, max: Math.max(0, v * 2 - 1) });

/** Gewichte aller Targets nach der Makrologik von MakeHuman (humanmodifier.py / human.py). */
export function targetWeights(m: MacroParams, fit: FitWeights = { shoulder: 0, legs: 0, hips: 0 }, sex: HumanSex = 'male'): Map<string, number> {
  const w = new Map<string, number>();
  const age = Math.max(0.5, clamp01(m.age01));
  const old = Math.max(0, age * 2 - 1);
  const ages = { young: 1 - old, old };
  const mu = tri(clamp01(m.muscle01));
  mu.avg = 1 - mu.min - mu.max;
  const we = tri(clamp01(m.weight01));
  we.avg = 1 - we.min - we.max;
  const he = tri(clamp01(m.height01));
  const pr = tri(clamp01(m.proportions01));
  w.set('age-old', old);
  const muscles = { minmuscle: mu.min, averagemuscle: mu.avg, maxmuscle: mu.max };
  const weights = { minweight: we.min, averageweight: we.avg, maxweight: we.max };
  for (const [a, av] of Object.entries(ages)) {
    for (const [mk, mv] of Object.entries(muscles)) {
      for (const [wk, wv] of Object.entries(weights)) w.set(`macrodetails/universal-${sex}-${a}-${mk}-${wk}`, av * mv * wv);
    }
    w.set(`macrodetails/height/${sex}-${a}-averagemuscle-averageweight-minheight`, av * he.min);
    w.set(`macrodetails/height/${sex}-${a}-averagemuscle-averageweight-maxheight`, av * he.max);
    w.set(`macrodetails/proportions/${sex}-${a}-averagemuscle-averageweight-idealproportions`, av * pr.max);
    w.set(`macrodetails/proportions/${sex}-${a}-averagemuscle-averageweight-uncommonproportions`, av * pr.min);
  }
  const lr = (name: string, v: number) => {
    w.set(`measure/measure-${name}-decr`, Math.max(0, -v));
    w.set(`measure/measure-${name}-incr`, Math.max(0, v));
  };
  lr('shoulder-dist', fit.shoulder);
  lr('upperleg-height', fit.legs);
  lr('lowerleg-height', fit.legs);
  lr('hips-circ', fit.hips);
  return w;
}

export function applyTargets(asset: HumanAsset, weights: Map<string, number>, into?: Float32Array): Float32Array {
  const out = into ?? new Float32Array(asset.base.length);
  out.set(asset.base);
  for (const [name, wt] of weights) {
    if (!wt) continue;
    const t = asset.targets.get(name);
    if (!t) continue;
    const k = wt * t.scale;
    const { idx, d } = t;
    for (let j = 0; j < idx.length; j++) {
      const o = idx[j]! * 3;
      out[o] = out[o]! + d[j * 3]! * k;
      out[o + 1] = out[o + 1]! + d[j * 3 + 1]! * k;
      out[o + 2] = out[o + 2]! + d[j * 3 + 2]! * k;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------- Messen --

export interface RawMeasures {
  minY: number;
  maxY: number;
  height: number;
  inseam: number;
  /** Höhe der Hüftschleife (Trochanter-Niveau) über dem Boden. */
  hipHeight: number;
  shoulderWidth: number;
  hipWidth: number;
}

/** Messungen in MakeHuman-Einheiten (dm), nur über gerenderte Körper-Vertices. */
export function measureRaw(asset: HumanAsset, p: Float32Array): RawMeasures {
  const n = asset.manifest.renderVertexCount;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    const y = p[i * 3 + 1]!;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const L = asset.manifest.landmarks;
  const crotchY = p[L.crotch * 3 + 1]!;
  const shoulderWidth = Math.abs(p[L.acromionA * 3]! - p[L.acromionB * 3]!);
  let hipHalf = 0;
  let hipY = 0;
  for (const i of L.hipsLoop) {
    hipHalf = Math.max(hipHalf, Math.abs(p[i * 3]!));
    hipY += p[i * 3 + 1]! / L.hipsLoop.length;
  }
  return { minY, maxY, height: maxY - minY, inseam: crotchY - minY, hipHeight: hipY - minY, shoulderWidth, hipWidth: 2 * hipHalf };
}

// ----------------------------------------------------------------------- Anpassung (Fit) --

export interface HumanSpec {
  /** Armhaltung: entspannt hängend (Standard) oder A-Pose des Basismeshes. */
  pose?: 'relaxed' | 'apose';
  heightMm: number;
  /** Innenbeinlänge (Schritthöhe). */
  legLengthMm?: number;
  /** Hüfthöhe (Trochanter-Niveau); passt die Beine an, wenn keine Innenbeinlänge angegeben ist. */
  hipHeightMm?: number;
  /** Fußlänge Ferse–Zehenspitze. */
  footLengthMm?: number;
  shoulderWidthMm?: number;
  hipWidthMm?: number;
  macro: MacroParams;
}

export interface Achieved {
  heightMm: number;
  legLengthMm: number;
  hipHeightMm: number;
  footLengthMm: number;
  shoulderWidthMm: number;
  hipWidthMm: number;
}

export interface FitNote {
  field: 'legLengthMm' | 'hipHeightMm' | 'footLengthMm' | 'shoulderWidthMm' | 'hipWidthMm';
  requestedMm: number;
  achievedMm: number;
}

export interface HumanUV {
  /** Körper-Vertex je Render-Vertex. */
  base: Uint16Array;
  /** u, v je Render-Vertex. */
  uvs: Float32Array;
  /** Dreiecke über Render-Vertices. */
  indices: Uint16Array;
}

export interface FittedHuman {
  /** Positionen in mm, App-Achsen (+X vorne, +Y oben, +Z rechts), Boden bei y = 0. */
  positions: Float32Array;
  indices: Uint16Array;
  renderVertexCount: number;
  /** Texturkoordinaten, falls im Asset vorhanden. */
  uv: HumanUV | null;
  /**
   * Skelett des Assets (falls vorhanden) für Posen/Animation: `humanRig(fitted)` in `rig.ts` berechnet daraus die
   * Gelenke dieses Körpers (Ruhepose = entspannte Haltung nach `relaxArms`).
   */
  rig: HumanRigData | null;
  achieved: Achieved;
  notes: FitNote[];
  fit: FitWeights;
  landmarks: {
    pubicLow: [number, number, number];
    pubicHigh: [number, number, number];
    crotch: [number, number, number];
    nippleL: [number, number, number];
    nippleR: [number, number, number];
    acromionA: [number, number, number];
    acromionB: [number, number, number];
    eyes: { center: [number, number, number]; radius: number }[];
    headTopY: number;
    /** Kniegelenk (Mittel links/rechts, Skelettpunkt der Standard-Rig), falls im Asset vorhanden. */
    knee: [number, number, number] | null;
    /** Füße: Ferse (hinterster Punkt) und Zehenspitze (vorderster Punkt) je Seite, Boden bei y = 0. */
    feet: Record<'L' | 'R', FootLandmarks>;
  };
}

export interface FootLandmarks {
  heel: [number, number, number];
  toe: [number, number, number];
  /** Breiteste Stelle quer (Z) – für Beschriftung/Ausschnitt. */
  minZ: number;
  maxZ: number;
  lengthMm: number;
}

function bisect(f: (x: number) => number, target: number, lo = -1, hi = 1, iters = 26): { x: number; reached: boolean } {
  const flo = f(lo);
  const fhi = f(hi);
  const increasing = fhi >= flo;
  const minV = Math.min(flo, fhi);
  const maxV = Math.max(flo, fhi);
  if (target <= minV) return { x: increasing ? lo : hi, reached: Math.abs(target - minV) < 1e-9 };
  if (target >= maxV) return { x: increasing ? hi : lo, reached: Math.abs(target - maxV) < 1e-9 };
  let a = lo;
  let b = hi;
  for (let i = 0; i < iters; i++) {
    const m = (a + b) / 2;
    const v = f(m);
    if (v < target === increasing) a = m;
    else b = m;
  }
  return { x: (a + b) / 2, reached: true };
}

/**
 * Passt den Körper an: Makros → Beinlängen-, Schulter- und Hüftverhältnis (je relativ zur Körpergröße,
 * daher maßstabsunabhängig) → exakte Skalierung auf die Körpergröße.
 */
export function fitHuman(asset: HumanAsset, spec: HumanSpec): FittedHuman {
  const sex = asset.manifest.sex ?? 'male';
  const fit: FitWeights = { shoulder: 0, legs: 0, hips: 0 };
  const buf = new Float32Array(asset.base.length);
  const ratios = (f: FitWeights) => {
    const m = measureRaw(asset, applyTargets(asset, targetWeights(spec.macro, f, sex), buf));
    return { leg: m.inseam / m.height, hipH: m.hipHeight / m.height, sh: m.shoulderWidth / m.height, hip: m.hipWidth / m.height };
  };
  const H = spec.heightMm;
  const reachedFlags = { leg: true, hipH: true, sh: true, hip: true };
  // Zwei Durchläufe, da sich die Anpassungen gegenseitig leicht beeinflussen.
  for (let round = 0; round < 2; round++) {
    if (spec.legLengthMm !== undefined) {
      const r = bisect((x) => ratios({ ...fit, legs: x }).leg, spec.legLengthMm / H);
      fit.legs = r.x;
      reachedFlags.leg = r.reached;
    } else if (spec.hipHeightMm !== undefined) {
      // Ohne Innenbeinlänge bestimmt die Hüfthöhe die Beinlänge (gleiche Mess-Targets).
      const r = bisect((x) => ratios({ ...fit, legs: x }).hipH, spec.hipHeightMm / H);
      fit.legs = r.x;
      reachedFlags.hipH = r.reached;
    }
    if (spec.shoulderWidthMm !== undefined) {
      const r = bisect((x) => ratios({ ...fit, shoulder: x }).sh, spec.shoulderWidthMm / H);
      fit.shoulder = r.x;
      reachedFlags.sh = r.reached;
    }
    if (spec.hipWidthMm !== undefined) {
      const r = bisect((x) => ratios({ ...fit, hips: x }).hip, spec.hipWidthMm / H);
      fit.hips = r.x;
      reachedFlags.hip = r.reached;
    }
  }
  const p = applyTargets(asset, targetWeights(spec.macro, fit, sex));
  const m = measureRaw(asset, p);
  const k = H / m.height; // mm pro dm-Einheit → Körpergröße exakt
  const N = asset.manifest.vertexCount;
  const out = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const x = p[i * 3]!;
    const y = p[i * 3 + 1]!;
    const z = p[i * 3 + 2]!;
    out[i * 3] = z * k; // vorne
    out[i * 3 + 1] = (y - m.minY) * k; // oben, Boden = 0
    out[i * 3 + 2] = -x * k; // rechts (MakeHuman +X = links)
  }
  if ((spec.pose ?? 'relaxed') === 'relaxed') relaxArms(asset, out, m.hipWidth * k);
  const feetBefore = measureFeet(out, asset.manifest.renderVertexCount, H);
  if (spec.footLengthMm !== undefined) scaleFeet(out, feetBefore, H, spec.footLengthMm);
  const feet = spec.footLengthMm !== undefined ? measureFeet(out, asset.manifest.renderVertexCount, H) : feetBefore;
  const at = (i: number): [number, number, number] => [out[i * 3]!, out[i * 3 + 1]!, out[i * 3 + 2]!];
  const L = asset.manifest.landmarks;
  const eyes = ['helper-l-eye', 'helper-r-eye'].map((g) => {
    const e = asset.manifest.extras[g]!;
    const c: [number, number, number] = [0, 0, 0];
    for (let i = e.start; i < e.start + e.count; i++) {
      c[0] += out[i * 3]! / e.count;
      c[1] += out[i * 3 + 1]! / e.count;
      c[2] += out[i * 3 + 2]! / e.count;
    }
    let r = 0;
    for (let i = e.start; i < e.start + e.count; i++) r += Math.hypot(out[i * 3]! - c[0], out[i * 3 + 1]! - c[1], out[i * 3 + 2]! - c[2]) / e.count;
    return { center: c, radius: r };
  });
  const achieved: Achieved = {
    heightMm: m.height * k,
    legLengthMm: m.inseam * k,
    hipHeightMm: m.hipHeight * k,
    footLengthMm: (feet.L.lengthMm + feet.R.lengthMm) / 2,
    shoulderWidthMm: m.shoulderWidth * k,
    hipWidthMm: m.hipWidth * k,
  };
  const notes: FitNote[] = [];
  const check = (field: FitNote['field'], req: number | undefined, got: number, reached: boolean) => {
    if (req !== undefined && (!reached || Math.abs(req - got) > 1)) notes.push({ field, requestedMm: req, achievedMm: got });
  };
  check('legLengthMm', spec.legLengthMm, achieved.legLengthMm, reachedFlags.leg);
  // Hüfthöhe: bei gleichzeitiger Innenbeinlänge nur prüfen (nicht unabhängig einstellbar); Toleranz 10 mm.
  if (spec.hipHeightMm !== undefined) {
    if (spec.legLengthMm === undefined) check('hipHeightMm', spec.hipHeightMm, achieved.hipHeightMm, reachedFlags.hipH);
    else if (Math.abs(spec.hipHeightMm - achieved.hipHeightMm) > 10) notes.push({ field: 'hipHeightMm', requestedMm: spec.hipHeightMm, achievedMm: achieved.hipHeightMm });
  }
  check('footLengthMm', spec.footLengthMm, achieved.footLengthMm, true);
  check('shoulderWidthMm', spec.shoulderWidthMm, achieved.shoulderWidthMm, reachedFlags.sh);
  check('hipWidthMm', spec.hipWidthMm, achieved.hipWidthMm, reachedFlags.hip);
  return {
    positions: out,
    indices: asset.indices,
    renderVertexCount: asset.manifest.renderVertexCount,
    uv: asset.uv,
    rig: asset.rig,
    achieved,
    notes,
    fit,
    landmarks: {
      pubicLow: at(L.pubicLow),
      pubicHigh: at(L.pubicHigh),
      crotch: at(L.crotch),
      nippleL: at(L.nippleL),
      nippleR: at(L.nippleR),
      acromionA: at(L.acromionA),
      acromionB: at(L.acromionB),
      eyes,
      headTopY: H,
      knee: kneeCenter(asset, out),
      feet,
    },
  };
}

// ----------------------------------------------------------------------------------- Füße --

/** Fußbereich: alles unterhalb dieses Anteils der Körpergröße (Knöchel liegt bei ≈ 4 %). */
const FOOT_FULL = 0.045;
const FOOT_FADE = 0.08;

/** Ferse/Zehenspitze je Fuß aus den gerenderten Vertices (y < 7 % der Körpergröße, Seite nach Z). */
export function measureFeet(p: Float32Array, renderCount: number, H: number): Record<'L' | 'R', FootLandmarks> {
  const yMax = 0.07 * H;
  const make = () => ({ heel: [Infinity, 0, 0] as [number, number, number], toe: [-Infinity, 0, 0] as [number, number, number], minZ: Infinity, maxZ: -Infinity, lengthMm: 0 });
  const f = { L: make(), R: make() };
  for (let i = 0; i < renderCount; i++) {
    const y = p[i * 3 + 1]!;
    if (y > yMax) continue;
    const x = p[i * 3]!;
    const z = p[i * 3 + 2]!;
    const s = z < 0 ? f.L : f.R;
    if (x < s.heel[0]) s.heel = [x, y, z];
    if (x > s.toe[0]) s.toe = [x, y, z];
    if (z < s.minZ) s.minZ = z;
    if (z > s.maxZ) s.maxZ = z;
  }
  for (const s of [f.L, f.R]) s.lengthMm = Number.isFinite(s.heel[0]) && Number.isFinite(s.toe[0]) ? s.toe[0] - s.heel[0] : 0;
  return f;
}

/**
 * Skaliert beide Füße längs (X) ab der Ferse auf die gewünschte Länge; quer (Z) gedämpft mit, damit die Form
 * stimmig bleibt. Übergang zum Unterschenkel weich (4,5 % … 8 % der Körpergröße). Die Zehenspitze liegt im voll
 * skalierten Bereich – die Länge wird daher exakt erreicht.
 */
function scaleFeet(p: Float32Array, feet: Record<'L' | 'R', FootLandmarks>, H: number, targetMm: number): void {
  const y0 = FOOT_FULL * H;
  const y1 = FOOT_FADE * H;
  const n = p.length / 3;
  for (const side of ['L', 'R'] as const) {
    const f = feet[side];
    if (f.lengthMm <= 0) continue;
    const s = targetMm / f.lengthMm;
    const sz = 1 + (s - 1) * 0.6;
    const heelX = f.heel[0];
    const midZ = (f.minZ + f.maxZ) / 2;
    for (let i = 0; i < n; i++) {
      const y = p[i * 3 + 1]!;
      if (y >= y1) continue;
      const z = p[i * 3 + 2]!;
      if ((z < 0) !== (side === 'L')) continue;
      const t = y <= y0 ? 1 : 1 - smooth((y - y0) / (y1 - y0));
      p[i * 3] = heelX + (p[i * 3]! - heelX) * (1 + (s - 1) * t);
      p[i * 3 + 2] = midZ + (z - midZ) * (1 + (sz - 1) * t);
    }
  }
}

const smooth = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};

/** Körpermaße eines Profils → Anpassungsvorgabe (eine Stelle für Studio, Vergleich und Körperkontext). */
export function humanSpecFromBody(b: BodyParameters, heightFallbackMm = 1780): HumanSpec {
  const foot = effectiveFootLength(b);
  return {
    heightMm: b.heightMm ?? heightFallbackMm,
    ...(b.legLengthMm !== undefined ? { legLengthMm: b.legLengthMm } : {}),
    ...(b.hipHeightMm !== undefined ? { hipHeightMm: b.hipHeightMm } : {}),
    ...(foot ? { footLengthMm: foot.mm } : {}),
    ...(b.shoulderWidthMm !== undefined ? { shoulderWidthMm: b.shoulderWidthMm } : {}),
    ...(b.hipWidthMm !== undefined ? { hipWidthMm: b.hipWidthMm } : {}),
    macro: macroFromBody(b),
  };
}

function kneeCenter(asset: HumanAsset, p: Float32Array): [number, number, number] | null {
  const l = extraCenter(asset, p, 'joint:lowerleg01.L____head');
  const r = extraCenter(asset, p, 'joint:lowerleg01.R____head');
  if (!l || !r) return null;
  return [(l[0] + r[0]) / 2, (l[1] + r[1]) / 2, (l[2] + r[2]) / 2];
}

// ----------------------------------------------------------- Abbildung der Körperparameter --

export const DEFAULT_AGE_YEARS = 30;

/**
 * Darstellungsannahmen: Abbildung von Gewicht/Körperbau/Muskelmasse/Alter auf MakeHuman-Makros.
 * Keine Messdaten – dient nur der plausiblen Gestalt. Körpergröße und angegebene Breiten/Längen
 * werden anschließend exakt angepasst.
 */
export function macroFromBody(b: BodyParameters): MacroParams {
  const H = b.heightMm ?? 1780;
  const build: Build = b.build ?? 'average';
  let weight01: number;
  if (b.weightKg !== undefined) {
    const bmi = b.weightKg / (H / 1000) ** 2;
    weight01 = bmi <= 22.5 ? 0.5 * Math.max(0, (bmi - 17) / 5.5) : 0.5 + 0.5 * Math.min(1, (bmi - 22.5) / 12.5);
  } else {
    weight01 = { slim: 0.3, average: 0.5, athletic: 0.5, broad: 0.68 }[build];
  }
  if (b.bodyFatPct !== undefined) weight01 = clamp01(weight01 + (b.bodyFatPct - 18) / 70);
  let muscle01: number;
  if (b.muscleMassKg !== undefined && b.weightKg) {
    const r = b.muscleMassKg / b.weightKg;
    muscle01 = clamp01(0.2 + ((r - 0.3) / 0.22) * 0.7);
  } else {
    muscle01 = { slim: 0.4, average: 0.5, athletic: 0.85, broad: 0.65 }[build];
  }
  const height01 = clamp01(0.5 + (H - 1780) / 560);
  const age = b.ageYears ?? DEFAULT_AGE_YEARS;
  const age01 = 0.5 + (Math.min(90, Math.max(25, age)) - 25) / 130;
  return { age01, muscle01, weight01, height01, proportions01: 0.5 };
}

// ------------------------------------------------------------------------------ Armhaltung --

function extraCenter(asset: HumanAsset, p: Float32Array, name: string): [number, number, number] | null {
  const e = asset.manifest.extras[name];
  if (!e) return null;
  const c: [number, number, number] = [0, 0, 0];
  for (let i = e.start; i < e.start + e.count; i++) {
    c[0] += p[i * 3]! / e.count;
    c[1] += p[i * 3 + 1]! / e.count;
    c[2] += p[i * 3 + 2]! / e.count;
  }
  return c;
}

/**
 * Gelenkpunkte, die starr mit dem ganzen Arm bewegt werden: Handgelenk und – mit Skelett – Ellbogen und
 * Fingerspitze (nicht das Schultergelenk selbst, es ist der Drehpunkt). Ohne diese Mitbewegung lägen die Gelenke
 * des Skeletts nach dem Absenken der Arme noch in der A-Pose.
 */
function armJointExtras(asset: HumanAsset, side: 'L' | 'R'): ExtraRange[] {
  const names = new Set([`joint:wrist.${side}____head`]);
  for (const b of asset.manifest.rig?.bones ?? []) {
    if (b.name === `upperarm.${side}`) names.add(b.tail);
    if (b.name === `lowerarm.${side}` || b.name === `hand.${side}`) {
      names.add(b.head);
      names.add(b.tail);
    }
  }
  names.delete(`joint:upperarm01.${side}____head`);
  return [...names].flatMap((n) => {
    const e = asset.manifest.extras[n];
    return e ? [e] : [];
  });
}

/** Abduktionswinkel des Arms (rad) gegenüber der Senkrechten, in der Frontalebene (Y-Z). */
export function armAbduction(asset: HumanAsset, p: Float32Array, side: 'L' | 'R'): number | null {
  const j = extraCenter(asset, p, `joint:upperarm01.${side}____head`);
  const w = extraCenter(asset, p, `joint:wrist.${side}____head`);
  if (!j || !w) return null;
  return Math.atan2(Math.abs(w[2] - j[2]), j[1] - w[1]);
}

/** Vorneigung des Arms (rad) in der Sagittalebene (X-Y): > 0 = Handgelenk vor dem Schultergelenk. */
export function armForwardTilt(asset: HumanAsset, p: Float32Array, side: 'L' | 'R'): number | null {
  const j = extraCenter(asset, p, `joint:upperarm01.${side}____head`);
  const w = extraCenter(asset, p, `joint:wrist.${side}____head`);
  if (!j || !w) return null;
  return Math.atan2(w[0] - j[0], j[1] - w[1]);
}

/** Natürliche, leichte Vorneigung hängender Arme (Darstellungsannahme). */
export const ARM_FORWARD_TILT_RAD = (3 * Math.PI) / 180;

/**
 * Senkt die Arme aus der A-Pose in eine entspannte Haltung ab (Rotation um das Schultergelenk
 * um die Längsachse X, gewichtet mit den Skinning-Gewichten der Standard-Rig).
 * Zielwinkel: so steil wie möglich, aber das Handgelenk bleibt ≥ 40 mm seitlich der Hüftbreite.
 * Danach hängen die Arme seitlich am Körper (Rotation um die Querachse Z): Das Handgelenk liegt fast senkrecht
 * unter der Schulter statt vor dem Becken – die Hände verdecken in der Seitenansicht nichts.
 * Ändert keine Körpermaße (Größe, Beinlänge, Hüfte); Arme sind nicht Teil der Messungen.
 */
export function relaxArms(asset: HumanAsset, p: Float32Array, hipWidthMm: number): void {
  for (const side of ['L', 'R'] as const) {
    const wts = asset.arms[side];
    const j = extraCenter(asset, p, `joint:upperarm01.${side}____head`);
    const w = extraCenter(asset, p, `joint:wrist.${side}____head`);
    if (!wts || !j || !w) continue;
    const dy = j[1] - w[1];
    const dz = Math.abs(w[2] - j[2]);
    const len = Math.hypot(dy, dz);
    const current = Math.atan2(dz, dy);
    const need = (hipWidthMm / 2 + 40 - Math.abs(j[2])) / len;
    const target = Math.max((7 * Math.PI) / 180, need > 0 ? Math.asin(Math.min(1, need)) : 0);
    const delta = current - target;
    if (delta <= 0) continue;
    // Linker Arm liegt bei −Z: Rotation Richtung +Z; rechter Arm umgekehrt.
    const sgn = j[2] < 0 ? -1 : 1;
    const c = Math.cos(delta);
    const sn = Math.sin(delta) * sgn;
    const rot = (i: number, wt: number) => {
      const y = p[i * 3 + 1]! - j[1];
      const z = p[i * 3 + 2]! - j[2];
      // Absenken: Hand bewegt sich zur Körpermitte (Rotation in der Y-Z-Ebene)
      const ny = y * c - z * sn;
      const nz = y * sn + z * c;
      p[i * 3 + 1] = p[i * 3 + 1]! + wt * (j[1] + ny - p[i * 3 + 1]!);
      p[i * 3 + 2] = p[i * 3 + 2]! + wt * (j[2] + nz - p[i * 3 + 2]!);
    };
    for (let k = 0; k < wts.idx.length; k++) rot(wts.idx[k]!, wts.w[k]! / 255);
    // Gelenk-Hilfspunkte des Arms (Handgelenk, Ellbogen, Fingerspitze) vollständig mitbewegen
    for (const e of armJointExtras(asset, side)) for (let i = e.start; i < e.start + e.count; i++) rot(i, 1);
  }
  // Sagittal: Arme seitlich hängen lassen (Handgelenk unter die Schulter)
  for (const side of ['L', 'R'] as const) {
    const wts = asset.arms[side];
    const j = extraCenter(asset, p, `joint:upperarm01.${side}____head`);
    const tilt = armForwardTilt(asset, p, side);
    if (!wts || !j || tilt === null) continue;
    const theta = ARM_FORWARD_TILT_RAD - tilt;
    if (Math.abs(theta) < 1e-4) continue;
    const c = Math.cos(theta);
    const sn = Math.sin(theta);
    const rot = (i: number, wt: number) => {
      const x = p[i * 3]! - j[0];
      const y = p[i * 3 + 1]! - j[1];
      // Drehung in der X-Y-Ebene: Ein nach unten zeigender Vektor wird um theta nach vorne geneigt
      const nx = x * c - y * sn;
      const ny = x * sn + y * c;
      p[i * 3] = p[i * 3]! + wt * (j[0] + nx - p[i * 3]!);
      p[i * 3 + 1] = p[i * 3 + 1]! + wt * (j[1] + ny - p[i * 3 + 1]!);
    };
    for (let k = 0; k < wts.idx.length; k++) rot(wts.idx[k]!, wts.w[k]! / 255);
    for (const e of armJointExtras(asset, side)) for (let i = e.start; i < e.start + e.count; i++) rot(i, 1);
  }
  keepHandsBehindPubis(asset, p);
}

/**
 * Hände liegen neben dem Oberschenkel, nicht vor dem Schambereich: Ragt die Hand in der Seitenansicht über die
 * Körpervorderseite am Schambein (minus 25 mm), wird der Arm etwas nach hinten geneigt (höchstens 10°).
 * So verdecken die Hände den Penisansatz in Profilansichten nicht.
 */
function keepHandsBehindPubis(asset: HumanAsset, p: Float32Array): void {
  const pubisX = p[asset.manifest.landmarks.pubicLow * 3]!;
  for (const side of ['L', 'R'] as const) {
    const wts = asset.arms[side];
    const j = extraCenter(asset, p, `joint:upperarm01.${side}____head`);
    if (!wts || !j) continue;
    let total = 0;
    for (let iter = 0; iter < 3; iter++) {
      // vorderster Punkt von Hand/Unterarm (stark gewichtete Arm-Vertices unterhalb der Ellbogenhöhe)
      let front = -Infinity;
      let reach = 1;
      for (let k = 0; k < wts.idx.length; k++) {
        if (wts.w[k]! < 200) continue;
        const i = wts.idx[k]!;
        if (p[i * 3 + 1]! > j[1] - 380) continue;
        if (p[i * 3]! > front) {
          front = p[i * 3]!;
          reach = Math.hypot(p[i * 3]! - j[0], p[i * 3 + 1]! - j[1]);
        }
      }
      const excess = front - (pubisX - 25);
      if (!(excess > 0.5) || total >= (10 * Math.PI) / 180) break;
      const theta = -Math.min(Math.asin(Math.min(1, excess / reach)), (10 * Math.PI) / 180 - total);
      total -= theta;
      const c = Math.cos(theta);
      const sn = Math.sin(theta);
      const rot = (i: number, wt: number) => {
        const x = p[i * 3]! - j[0];
        const y = p[i * 3 + 1]! - j[1];
        p[i * 3] = p[i * 3]! + wt * (j[0] + x * c - y * sn - p[i * 3]!);
        p[i * 3 + 1] = p[i * 3 + 1]! + wt * (j[1] + x * sn + y * c - p[i * 3 + 1]!);
      };
      for (let k = 0; k < wts.idx.length; k++) rot(wts.idx[k]!, wts.w[k]! / 255);
      for (const e of armJointExtras(asset, side)) for (let i = e.start; i < e.start + e.count; i++) rot(i, 1);
    }
  }
}

// ------------------------------------------------------------------ Ansatz des Penismodells --

/**
 * x-Koordinate der vorderen Körperoberfläche in der Mittellinie auf Höhe y (mm),
 * linear interpoliert aus den Mittellinien-Vertices. `null`, wenn außerhalb des Bereichs.
 */
export function frontSurfaceX(f: FittedHuman, y: number): number | null {
  const p = f.positions;
  const pts: [number, number][] = [];
  for (let i = 0; i < f.renderVertexCount; i++) {
    if (Math.abs(p[i * 3 + 2]!) < 0.5 && p[i * 3]! > f.landmarks.crotch[0] - 1) pts.push([p[i * 3 + 1]!, p[i * 3]!]);
  }
  pts.sort((a, b) => a[0] - b[0]);
  // vordere Kontur: je Höhe der vorderste Punkt
  for (let i = 0; i < pts.length - 1; i++) {
    const [y0, x0] = pts[i]!;
    const [y1, x1] = pts[i + 1]!;
    if (y >= y0 && y <= y1) return y1 === y0 ? Math.max(x0, x1) : x0 + ((y - y0) / (y1 - y0)) * (x1 - x0);
  }
  return null;
}

/**
 * Ansatzpunkt des Penismodells im Körper (mm, App-Achsen): Höhe im Schambereich der Mittellinie,
 * x so gewählt, dass die **dorsale** Basis (Oberseite des Schafts) genau auf der Hautoberfläche liegt –
 * dort beginnt die Längenmessung ab Haut.
 */
export function penisAnchor(f: FittedHuman, baseRadiusMm: number): [number, number, number] {
  const { pubicLow: a, pubicHigh: c } = f.landmarks;
  const y = a[1] + (c[1] - a[1]) * 0.45;
  const x = frontSurfaceX(f, y + baseRadiusMm * 0.9) ?? a[0] + (c[0] - a[0]) * 0.45;
  return [x, y, 0];
}

/** Glatte Vertex-Normalen auf dem ungeteilten Körpernetz (für nahtlose Schattierung trotz UV-Nähten). */
export function bodyNormals(positions: Float32Array, indices: Uint16Array, vertexCount: number): Float32Array {
  const n = new Float32Array(vertexCount * 3);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]! * 3;
    const b = indices[i + 1]! * 3;
    const c = indices[i + 2]! * 3;
    const ux = positions[b]! - positions[a]!;
    const uy = positions[b + 1]! - positions[a + 1]!;
    const uz = positions[b + 2]! - positions[a + 2]!;
    const vx = positions[c]! - positions[a]!;
    const vy = positions[c + 1]! - positions[a + 1]!;
    const vz = positions[c + 2]! - positions[a + 2]!;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    for (const k of [a, b, c]) {
      n[k] = n[k]! + nx;
      n[k + 1] = n[k + 1]! + ny;
      n[k + 2] = n[k + 2]! + nz;
    }
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i]!, n[i + 1]!, n[i + 2]!) || 1;
    n[i] = n[i]! / l;
    n[i + 1] = n[i + 1]! / l;
    n[i + 2] = n[i + 2]! / l;
  }
  return n;
}

/** Render-Geometrie mit Texturkoordinaten: Positionen und Normalen je Render-Vertex vom Körper-Vertex übernommen. */
export function expandForUV(h: Pick<FittedHuman, 'positions' | 'indices' | 'renderVertexCount' | 'uv'>): {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  indices: Uint16Array;
} | null {
  if (!h.uv) return null;
  const nBase = bodyNormals(h.positions, h.indices, h.renderVertexCount);
  const R = h.uv.base.length;
  const positions = new Float32Array(R * 3);
  const normals = new Float32Array(R * 3);
  for (let r = 0; r < R; r++) {
    const b = h.uv.base[r]! * 3;
    positions[r * 3] = h.positions[b]!;
    positions[r * 3 + 1] = h.positions[b + 1]!;
    positions[r * 3 + 2] = h.positions[b + 2]!;
    normals[r * 3] = nBase[b]!;
    normals[r * 3 + 1] = nBase[b + 1]!;
    normals[r * 3 + 2] = nBase[b + 2]!;
  }
  return { positions, normals, uvs: h.uv.uvs, indices: h.uv.indices };
}

