/**
 * Oberflächendetail des Schafts (Variante B, eigene Erzeugung): oberflächliche Venen als echte Erhebungen und
 * leichte organische Unregelmäßigkeit. Reine Funktionen, deterministisch über einen Musterwert (Seed).
 *
 * Maßtreue: Das Netz skaliert jeden Schaftring nach dem Aufbringen der Erhebungen wieder auf seinen Sollumfang
 * (siehe mesh.ts). Venen verändern damit die Form, nicht die gemessenen Umfänge.
 *
 * Anatomische Anlehnung (Darstellungsannahme, keine Messung): eine oberflächliche dorsale Vene nahe der
 * Mittellinie, je eine laterale Hauptvene links und rechts, die distal zur Mitte hin ziehen, dazu einige
 * schräg abgehende Seitenäste. Die ventrale Seite (Harnröhrenschwellkörper) bleibt weitgehend frei.
 */
import type { ModelProfile } from '../../domain/model/profile';

export interface VeinPath {
  s0: number;
  s1: number;
  alpha0: number;
  /** Winkeländerung je mm (Schräglauf). */
  drift: number;
  /** Schlängelung (Amplitude in rad) und Wellenlänge (mm). */
  amp: number;
  wave: number;
  phase: number;
  /** Halbe Breite in mm. */
  width: number;
  /** Relative Stärke 0…1. */
  strength: number;
}

export interface SurfaceDetail {
  veins: VeinPath[];
  /** Radiale Erhebung in mm an Bogenlänge s, Umfangswinkel a (0 = dorsal), lokaler Radius r. */
  height(s: number, a: number, r: number): number;
  /** Venenanteil 0…1 (für die Schattierung). */
  vein(s: number, a: number, r: number): number;
  /** Ende der Schaftzone (danach keine Details). */
  zoneEnd: number;
}

export interface SurfaceDetailOptions {
  /** Venenzeichnung 0…1 (0 = keine Erhebung). */
  veins: number;
  /** Musterwert (ganzzahlig); gleiches Muster → gleiches Netz. */
  seed: number;
  /** Organische Unregelmäßigkeit 0…1 (Standard 1). */
  irregularity?: number;
}

/** Kleiner, deterministischer Zufallsgenerator (mulberry32). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0 || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const angDist = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

export function veinAlpha(v: VeinPath, s: number): number {
  const t = s - v.s0;
  return v.alpha0 + v.drift * t + v.amp * Math.sin((2 * Math.PI * t) / v.wave + v.phase);
}

/** Venennetz für eine Schaftlänge `zoneEnd` (mm). */
export function generateVeins(zoneEnd: number, seed: number): VeinPath[] {
  const rnd = mulberry32(seed * 7919 + 13);
  const r = (lo: number, hi: number) => lo + (hi - lo) * rnd();
  const veins: VeinPath[] = [];
  // Dorsale oberflächliche Vene
  veins.push({
    s0: r(0, 4),
    s1: zoneEnd - r(2, 12),
    alpha0: r(-0.18, 0.18),
    drift: r(-0.002, 0.002),
    amp: r(0.06, 0.14),
    wave: r(28, 46),
    phase: r(0, 6.28),
    width: r(1.9, 2.5),
    strength: 1,
  });
  // Laterale Hauptvenen, distal zur Mitte ziehend
  for (const side of [1, -1]) {
    const s0 = r(1, 9);
    const s1 = zoneEnd * r(0.8, 0.98);
    const a0 = side * r(1.15, 1.75);
    veins.push({
      s0,
      s1,
      alpha0: a0,
      drift: (-side * r(0.25, 0.75)) / Math.max(20, s1 - s0),
      amp: r(0.05, 0.12),
      wave: r(22, 38),
      phase: r(0, 6.28),
      width: r(1.6, 2.1),
      strength: r(0.78, 0.95),
    });
  }
  // Seitenäste: zweigen von einer Hauptvene ab und laufen schräg auseinander
  const branches = 4 + Math.floor(rnd() * 4);
  for (let i = 0; i < branches; i++) {
    // Äste an Haupt- und (später) auch an früheren Ästen
    const parent = veins[Math.floor(rnd() * veins.length)]!;
    const span = parent.s1 - parent.s0;
    if (span < 18) continue;
    const s0 = parent.s0 + r(0.05, 0.8) * span;
    const len = r(16, 42);
    const dir = rnd() < 0.5 ? -1 : 1;
    veins.push({
      s0,
      s1: Math.min(zoneEnd - 2, s0 + len),
      alpha0: veinAlpha(parent, s0),
      drift: dir * r(0.012, 0.03),
      amp: r(0.02, 0.06),
      wave: r(14, 26),
      phase: r(0, 6.28),
      width: r(1.0, 1.45),
      strength: r(0.45, 0.75),
    });
  }
  // Schwache ventrolaterale Vene (nicht immer)
  if (rnd() < 0.6) {
    const side = rnd() < 0.5 ? -1 : 1;
    veins.push({
      s0: r(6, 20),
      s1: zoneEnd * r(0.45, 0.75),
      alpha0: side * r(2.0, 2.4),
      drift: (-side * r(0.1, 0.3)) / 60,
      amp: r(0.04, 0.09),
      wave: r(20, 34),
      phase: r(0, 6.28),
      width: r(1.0, 1.4),
      strength: r(0.3, 0.5),
    });
  }
  return veins;
}

/** Glatte, kompakte Erhebung (C²-stetig): 1 in der Mitte, 0 ab |x| ≥ 1. */
const bump = (x: number) => {
  const ax = Math.abs(x);
  if (ax >= 1) return 0;
  const q = 1 - ax * ax;
  return q * q * q;
};

export function createSurfaceDetail(profile: ModelProfile, opts: SurfaceDetailOptions): SurfaceDetail {
  const L = profile.model.visibleLengthMm;
  const G = profile.model.glansLengthMm;
  const zoneEnd = Math.max(5, L - G - profile.sulcusWidth - 1.5);
  const veins = generateVeins(zoneEnd, opts.seed);
  const p = Math.min(1, Math.max(0, opts.veins));
  // Venenhöhe in mm: 0 % ≈ 0,1 (kaum sichtbar), 50 % ≈ 0,8, 100 % ≈ 1,8 (sehr ausgeprägt)
  const H = 0.1 + 1.7 * Math.pow(p, 1.2);
  const widthScale = 0.85 + 0.6 * p;
  const irr = 0.011 * (opts.irregularity ?? 1);
  const rnd = mulberry32(opts.seed * 104729 + 7);
  const ph = [rnd() * 6.28, rnd() * 6.28, rnd() * 6.28, rnd() * 6.28];

  const zone = (s: number) => smooth((s - 1.5) / 8) * (1 - smooth((s - (zoneEnd - 9)) / 8));

  const veinField = (s: number, a: number, r: number): number => {
    let best = 0;
    for (const v of veins) {
      if (s < v.s0 - 1 || s > v.s1 + 1) continue;
      const taper = smooth((s - v.s0) / 7) * (1 - smooth((s - (v.s1 - 7)) / 7));
      if (taper <= 0) continue;
      const d = angDist(a, veinAlpha(v, s)) * r;
      const w = v.width * widthScale * (0.85 + 0.15 * Math.sin(s / 9 + v.phase));
      const val = bump(d / w) * v.strength * taper;
      if (val > best) best = val;
    }
    return best;
  };

  return {
    veins,
    zoneEnd,
    vein: (s, a, r) => (s > zoneEnd ? 0 : veinField(s, a, r) * zone(s)),
    height: (s, a, r) => {
      if (s > zoneEnd) return 0;
      const z = zone(s);
      if (z <= 0) return 0;
      const wobble =
        Math.sin(2 * a + ph[0]! + s / 31) + 0.7 * Math.sin(3 * a + ph[1]! - s / 23) + 0.5 * Math.sin(s / 17 + ph[2]!) + 0.35 * Math.sin(5 * a + ph[3]! + s / 11);
      return z * (H * veinField(s, a, r) + irr * r * wobble);
    },
  };
}
