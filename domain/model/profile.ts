/**
 * Querschnittsprofil des Modells entlang der Mittellinie.
 *
 * Jeder Oberflächenpunkt ist bestimmt durch Bogenlänge `s` ∈ [0, L] und Umfangswinkel `α`
 * (α = 0 dorsal, π/2 rechts, π ventral, 3π/2 links). Die Form ist als **äquivalenter Umfang**
 * C(s, α) beschrieben: Der Punkt liegt auf der Ellipse mit Seitenverhältnis e, deren Umfang C ist.
 * Im Schaft hängt C nur von s ab. Jeder Ring ist dort eine exakte Ellipse mit Umfang C(s).
 *
 * Anatomische Merkmale (Modellannahmen, siehe model-constants.ts):
 * - Schaft: monotone kubische Interpolation zwischen Basis-, Mitten- und Distalumfang.
 * - Sulcus (Kranzfurche) vor der Korona, schräg verlaufende Korona (dorsal proximaler als ventral).
 * - Eichel: kurzer Anstieg zum Koronarand, danach Superellipsen-Abfall zur Spitze.
 * - Meatus: flache ventrale Rinne nahe der Spitze (nur Darstellung, Spitze bleibt am Ort).
 */
import type { ResolvedModel } from '../measurement/resolve';
import { MODEL } from '../measurement/model-constants';
import { centerlineFrame, type CenterlineSpec } from './centerline';
import { addScaled, clamp, createMonotoneInterpolator, distance, ellipsePerimeter, smoothstep, type Vec3 } from './math';

export interface ModelProfile {
  readonly model: ResolvedModel;
  readonly spec: CenterlineSpec;
  /** Seitenverhältnis Breite/Höhe. */
  readonly ratio: number;
  /** Umfang der Einheits-Ellipse (b = 1, a = ratio). */
  readonly unitPerimeter: number;
  /** Messpositionen (Bogenlänge) */
  readonly sBase: number;
  readonly sMid: number;
  readonly sDistal: number;
  readonly sulcusWidth: number;
  /** Äquivalenter Umfang des Koronarands (so skaliert, dass die schräge Randkurve den Eichelumfang hat). */
  readonly rimEquivalentCircumference: number;
  shaftCircumference(s: number): number;
  glansLengthAt(alpha: number): number;
  coronaS(alpha: number): number;
  equivalentCircumference(s: number, alpha: number): number;
  /** Radialer Versatz (Meatus-Rinne), in mm nach innen. */
  meatusInset(s: number, alpha: number): number;
  surfacePoint(s: number, alpha: number): Vec3;
}

/** Einheitsellipsen-Punkt in lokalen Koordinaten (w = lateral, u = dorsal), Umfang `unitPerimeter`. */
export function unitEllipseOffset(alpha: number, ratio: number): { w: number; u: number } {
  return { w: ratio * Math.sin(alpha), u: Math.cos(alpha) };
}

function glansExponent(shape: ResolvedModel['glansShape']): number {
  return MODEL.glansShapeExponent[shape];
}

export function createModelProfile(model: ResolvedModel): ModelProfile {
  const L = model.visibleLengthMm;
  const G = model.glansLengthMm;
  const ratio = model.crossSectionRatio;
  const unitPerimeter = ellipsePerimeter(ratio, 1);
  const spec: CenterlineSpec = {
    length: L,
    curvatureRad: model.curvatureRad,
    directionRad: model.curvatureDirectionRad,
  };
  const sulcusWidth = Math.max(MODEL.sulcusMinWidthMm, MODEL.sulcusWidthRatio * G);
  const shaftEndDorsal = L - G - sulcusWidth;
  let sDistal = shaftEndDorsal - MODEL.distalMeasureOffsetMm;
  let sMid = (L - G) / 2;
  if (sDistal <= 0) sDistal = Math.max(0.5, shaftEndDorsal * 0.8);
  if (sMid >= sDistal) sMid = sDistal / 2;
  const sBase = 0;

  const { base, mid, distal } = model.circumferenceMm;
  const shaftInterp = createMonotoneInterpolator([sBase, sMid, sDistal], [base, mid, distal]);
  const shaftCircumference = (s: number) => shaftInterp(s);

  const vf = MODEL.ventralGlansFraction;
  const glansLengthAt = (alpha: number) => G * (vf + (1 - vf) * (1 + Math.cos(alpha)) * 0.5);
  const coronaS = (alpha: number) => L - glansLengthAt(alpha);
  const depth = MODEL.sulcusDepth;
  const rim = MODEL.coronaRimFraction;
  const p = glansExponent(model.glansShape);

  // Äquivalenter Umfang mit variabler Rand-Skalierung (für die Lösung des Eichelumfangs).
  const eqC = (s: number, alpha: number, rimC: number): number => {
    const tc = coronaS(alpha);
    const shaftEnd = tc - sulcusWidth;
    if (s <= shaftEnd) return shaftCircumference(s);
    if (s <= tc) {
      const v = (s - shaftEnd) / sulcusWidth;
      return shaftCircumference(s) * (1 - depth * smoothstep(v));
    }
    const gl = glansLengthAt(alpha);
    const u = clamp((s - tc) / gl, 0, 1);
    const cs = shaftCircumference(tc) * (1 - depth);
    if (u <= rim) return cs + (rimC - cs) * smoothstep(u / rim);
    const v = (u - rim) / (1 - rim);
    if (v >= 1) return 0;
    return rimC * Math.pow(1 - Math.pow(v, p), 1 / p);
  };

  const pointWith = (s: number, alpha: number, rimC: number): Vec3 => {
    const f = centerlineFrame(spec, s);
    const c = eqC(s, alpha, rimC) / unitPerimeter;
    const o = unitEllipseOffset(alpha, ratio);
    return addScaled(addScaled(f.p, f.w, c * o.w), f.u, c * o.u);
  };

  // Schräger Koronarand: Kurve der Punkte bei u = rim für alle α. Ihr Umfang soll dem
  // Eichelumfang entsprechen → Skalierung per Bisektion (monoton steigend in rimC).
  const rimLoopPerimeter = (rimC: number, samples = 360): number => {
    let per = 0;
    let prev: Vec3 | null = null;
    let first: Vec3 | null = null;
    for (let i = 0; i < samples; i++) {
      const a = (i / samples) * Math.PI * 2;
      const s = coronaS(a) + rim * glansLengthAt(a);
      const pt = pointWith(s, a, rimC);
      if (prev) per += distance(prev, pt);
      else first = pt;
      prev = pt;
    }
    if (prev && first) per += distance(prev, first);
    return per;
  };
  const target = model.glansCircumferenceMm;
  let lo = target * 0.5;
  let hi = target * 1.5;
  for (let i = 0; i < 50; i++) {
    const midC = (lo + hi) / 2;
    if (rimLoopPerimeter(midC) < target) lo = midC;
    else hi = midC;
  }
  const rimEquivalentCircumference = (lo + hi) / 2;

  const meatusInset = (s: number, alpha: number): number => {
    const gl = glansLengthAt(alpha);
    const tc = coronaS(alpha);
    if (s <= tc) return 0;
    const u = (s - tc) / gl;
    // Rinne auf der ventralen Seite (α ≈ π), in den letzten 22 % der Eichel, zur Spitze hin flacher.
    const along = smoothstep((u - 0.78) / 0.12) * (1 - smoothstep((u - 0.97) / 0.03));
    const angular = Math.exp(-Math.pow((Math.abs(((alpha % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) - Math.PI)) / 0.16, 2));
    return MODEL.meatusDepthMm * along * angular;
  };

  return {
    model,
    spec,
    ratio,
    unitPerimeter,
    sBase,
    sMid,
    sDistal,
    sulcusWidth,
    rimEquivalentCircumference,
    shaftCircumference,
    glansLengthAt,
    coronaS,
    equivalentCircumference: (s, a) => eqC(s, a, rimEquivalentCircumference),
    meatusInset,
    surfacePoint: (s, a) => pointWith(s, a, rimEquivalentCircumference),
  };
}

/** Umfang der schrägen Koronarand-Kurve (Kontrollfunktion für Tests und Anzeige). */
export function coronaRimPerimeter(profile: ModelProfile, samples = 720): number {
  let per = 0;
  let prev: Vec3 | null = null;
  let first: Vec3 | null = null;
  for (let i = 0; i < samples; i++) {
    const a = (i / samples) * Math.PI * 2;
    const s = profile.coronaS(a) + MODEL.coronaRimFraction * profile.glansLengthAt(a);
    const pt = profile.surfacePoint(s, a);
    if (prev) per += distance(prev, pt);
    else first = pt;
    prev = pt;
  }
  if (prev && first) per += distance(prev, first);
  return per;
}
