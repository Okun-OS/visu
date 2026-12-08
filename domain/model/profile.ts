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
  /** Wirksamer Anteil der Eichellänge, auf dem der Koronarand ansteigt. */
  readonly rimFraction: number;
  shaftCircumference(s: number): number;
  glansLengthAt(alpha: number): number;
  coronaS(alpha: number): number;
  equivalentCircumference(s: number, alpha: number): number;
  /** Radialer Versatz (Meatus-Rinne), in mm nach innen. */
  meatusInset(s: number, alpha: number): number;
  /** Form des Querschnitts an Stelle s (ohne Umfangsskalierung), lokale Koordinaten. */
  unitShape(s: number, alpha: number): { w: number; u: number };
  /** Umfang von `unitShape` an Stelle s (numerisch, `samples` Punkte). */
  shapePerimeter(s: number, samples?: number): number;
  /** Querschnittspunkt in mm (lokal: w = lateral, u = dorsal), ohne Meatus. */
  localOffset(s: number, alpha: number): { w: number; u: number };
  surfacePoint(s: number, alpha: number): Vec3;
}

/** Einheitsellipsen-Punkt in lokalen Koordinaten (w = lateral, u = dorsal), Umfang `unitPerimeter`. */
export function unitEllipseOffset(alpha: number, ratio: number): { w: number; u: number } {
  return { w: ratio * Math.sin(alpha), u: Math.cos(alpha) };
}

function glansExponent(shape: ResolvedModel['glansShape']): number {
  return MODEL.glansShapeExponent[shape];
}

/** Kürzester Winkelabstand (rad). */
export function angleDistance(a: number, b: number): number {
  const d = Math.abs((((a - b) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI);
  return d;
}

const gauss = (d: number, w: number) => Math.exp(-(d / w) * (d / w));

/**
 * Anatomische Modulation des Schaftquerschnitts (Modellannahme, siehe docs/messprotokoll.md):
 * dorsal zwei Schwellkörper (Corpora cavernosa) mit flacher Mittelrinne, ventral der
 * Harnröhrenschwellkörper (Corpus spongiosum) als Wulst mit seitlichen Furchen.
 */
export function anatomicalModulation(alpha: number, ventralRidge = 0.5): number {
  const A = MODEL.section;
  const v = 2 * ventralRidge; // 0,5 = Standard
  return (
    -A.dorsalGroove * gauss(angleDistance(alpha, 0), 0.22) +
    A.cavernosa * (gauss(angleDistance(alpha, 0.8), 0.5) + gauss(angleDistance(alpha, -0.8), 0.5)) +
    v * A.spongiosum * gauss(angleDistance(alpha, Math.PI), 0.33) -
    v * A.spongiosumFurrow * (gauss(angleDistance(alpha, Math.PI - 0.62), 0.22) + gauss(angleDistance(alpha, Math.PI + 0.62), 0.22))
  );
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
  // Schräge Korona mit Frenulum-Kerbe (V-förmig zur Spitze hin) auf der ventralen Seite.
  const glansLengthAt = (alpha: number) =>
    G * (vf + (1 - vf) * (1 + Math.cos(alpha)) * 0.5) * (1 - MODEL.frenulumNotch * gauss(angleDistance(alpha, Math.PI), 0.24));
  const coronaS = (alpha: number) => L - glansLengthAt(alpha);
  // Kranz-Ausprägung: 0,5 = Standard (Modellannahmen), höher = tiefere Furche und schärfere Randkante
  const cp = Math.min(1, Math.max(0, model.coronaProminence));
  const depth = MODEL.sulcusDepth * (0.3 + 1.4 * cp);
  const rim = MODEL.coronaRimFraction * (1.5 - cp);
  const p = glansExponent(model.glansShape);

  // --- Querschnittsform ---------------------------------------------------------------------
  // Anatomie-Gewicht: voll im Schaft, ausgeblendet an der Basis und vor der Kranzfurche.
  const shaftZoneEnd = L - G - sulcusWidth;
  const anatomyWeight = (s: number) => smoothstep(s / 8) * (1 - smoothstep((s - (shaftZoneEnd - 10)) / 8));
  // Eichel leicht breiter als hoch (dorsoventral abgeflacht).
  const glansWeight = (s: number) => smoothstep((s - (L - G - 2)) / (0.25 * G + 2));
  const unitShape = (s: number, alpha: number) => {
    const r = ratio * (1 + MODEL.glansFlattening * glansWeight(s));
    const m = 1 + anatomyWeight(s) * anatomicalModulation(alpha, model.ventralRidge);
    return { w: r * Math.sin(alpha) * m, u: Math.cos(alpha) * m };
  };
  const perimeterCache = new Map<string, number>();
  const shapePerimeter = (s: number, samples = 256): number => {
    const key = `${samples}|${s.toFixed(3)}`;
    const hit = perimeterCache.get(key);
    if (hit !== undefined) return hit;
    let per = 0;
    let prev = unitShape(s, 0);
    for (let i = 1; i <= samples; i++) {
      const o = unitShape(s, (i / samples) * Math.PI * 2);
      per += Math.hypot(o.w - prev.w, o.u - prev.u);
      prev = o;
    }
    perimeterCache.set(key, per);
    return per;
  };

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

  const offsetWith = (s: number, alpha: number, rimC: number) => {
    const k = eqC(s, alpha, rimC) / shapePerimeter(s);
    const o = unitShape(s, alpha);
    return { w: k * o.w, u: k * o.u };
  };

  const pointWith = (s: number, alpha: number, rimC: number): Vec3 => {
    const f = centerlineFrame(spec, s);
    const o = offsetWith(s, alpha, rimC);
    return addScaled(addScaled(f.p, f.w, o.w), f.u, o.u);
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
    // Senkrechte Öffnung an der Spitze, ventral auslaufend; Tiefe durch den lokalen Radius begrenzt,
    // sodass die Spitze (Messpunkt) selbst unverändert bleibt.
    const along = smoothstep((u - 0.8) / 0.1);
    const angular = gauss(angleDistance(alpha, Math.PI), 0.13);
    const localR = eqC(s, alpha, rimEquivalentCircumference) / (2 * Math.PI);
    return Math.min(MODEL.meatusDepthMm, 0.35 * localR) * along * angular;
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
    rimFraction: rim,
    shaftCircumference,
    glansLengthAt,
    coronaS,
    equivalentCircumference: (s, a) => eqC(s, a, rimEquivalentCircumference),
    meatusInset,
    unitShape,
    shapePerimeter,
    localOffset: (s, a) => offsetWith(s, a, rimEquivalentCircumference),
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
    const s = profile.coronaS(a) + profile.rimFraction * profile.glansLengthAt(a);
    const pt = profile.surfacePoint(s, a);
    if (prev) per += distance(prev, pt);
    else first = pt;
    prev = pt;
  }
  if (prev && first) per += distance(prev, first);
  return per;
}
