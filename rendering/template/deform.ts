/**
 * Maßtreue Verformung einer parametrisierten Vorlage auf ein aufgelöstes Modell (ADR-0013).
 *
 * - Längsrichtung: stückweise lineare Abbildung der Bogenlänge (Basis → Basis, Scheitel des dorsalen Koronarands →
 *   Scheitel im Modell, Spitze → Spitze). Damit stimmen sichtbare Länge und dorsale Eichellänge exakt.
 * - Mittellinie: Die Eigenkrümmung der Vorlage wird entfernt, die Krümmung des Modells übernommen.
 * - Querschnitt: Jeder Querschnitt der Vorlage wird so skaliert, dass sein Umfang dem Sollumfang des Modells
 *   an dieser Stelle entspricht (Basis, Schaftmitte, unterhalb der Eichel und dazwischen).
 *   Die Eichel wird einheitlich skaliert; der Faktor wird so gelöst, dass der Koronarand den Eichelumfang hat.
 * - Feinform (Venen, Falten, Eichelform, Meatus) und Texturkoordinaten stammen aus der Vorlage.
 *
 * Reine Funktionen ohne three.js.
 */
import { centerlineFrame } from '../../domain/model/centerline';
import { cross, dot, normalize, scale, smoothstep, sub, type Vec3 } from '../../domain/model/math';
import type { ModelProfile } from '../../domain/model/profile';
import { envelopePerimeter, type TemplateParam } from './parameterize';

export interface DeformResult {
  positions: Float32Array;
  /** Radialer Skalierungsfaktor je Station (Diagnose). */
  stationScale: Float64Array;
  /** Einheitlicher Faktor der Eichel. */
  glansScale: number;
  /** Achsiale Faktoren Schaft/Eichel. */
  axialShaft: number;
  axialGlans: number;
}

/** Bogenlänge der Vorlage → Bogenlänge des Modells. */
export function axialMap(tp: TemplateParam, profile: ModelProfile): { map: (s: number) => number; inverse: (s: number) => number; aShaft: number; aGlans: number } {
  const L = profile.spec.length;
  // Scheitel des Koronarands (dorsal) im Modell: Beginn der Eichelzone + Anstieg des Rands.
  const gD = profile.model.glansLengthMm * (1 - profile.rimFraction);
  const sc = L - gD;
  const aShaft = sc / tp.coronaDorsalS;
  const aGlans = gD / tp.glansDorsalLength;
  const map = (s: number) => (s <= tp.coronaDorsalS ? s * aShaft : sc + (s - tp.coronaDorsalS) * aGlans);
  const inverse = (x: number) => (x <= sc ? x / aShaft : tp.coronaDorsalS + (x - sc) / aGlans);
  return { map, inverse, aShaft, aGlans };
}

/** Anisotrope Querschnittsfaktoren aus dem Seitenverhältnis des Modells (1 = Vorlagenform unverändert). */
export function anisotropy(ratio: number): { sw: number; su: number } {
  const r = Math.max(0.3, ratio);
  return { sw: Math.sqrt(r), su: 1 / Math.sqrt(r) };
}

/** Umfang des transformierten Koronarands der Vorlage (gerade gestreckt) für Eichelfaktor g. */
function rimPerimeter(tp: TemplateParam, map: (s: number) => number, g: number, sw: number, su: number): number {
  const n = tp.rim.s.length;
  let per = 0;
  const pt = (k: number): Vec3 => {
    const r = tp.rim.r[k]! * g;
    const th = tp.rim.theta[k]!;
    return [map(tp.rim.s[k]!), r * sw * Math.sin(th), r * su * Math.cos(th)];
  };
  let prev = pt(n - 1);
  for (let k = 0; k < n; k++) {
    const q = pt(k);
    per += Math.hypot(q[0] - prev[0], q[1] - prev[1], q[2] - prev[2]);
    prev = q;
  }
  return per;
}

export function deformTemplate(tp: TemplateParam, profile: ModelProfile): DeformResult {
  const { map, inverse, aShaft, aGlans } = axialMap(tp, profile);
  const { sw, su } = anisotropy(profile.model.crossSectionRatio);
  const st = tp.stations;
  const nSt = st.s.length;

  // Umfang je Station (Vorlage, mit Anisotropie).
  const per = new Float64Array(nSt);
  for (let i = 0; i < nSt; i++) per[i] = envelopePerimeter(st.rOuter, i * st.angles, st.angles, sw, su);

  // Eichelfaktor per Bisektion (Umfang des Koronarands monoton in g).
  const target = profile.model.glansCircumferenceMm;
  let lo = 1e-6;
  let hi = 1;
  while (rimPerimeter(tp, map, hi, sw, su) < target && hi < 1e9) hi *= 2;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (rimPerimeter(tp, map, mid, sw, su) < target) lo = mid;
    else hi = mid;
  }
  const g = (lo + hi) / 2;

  // Schaft: Faktor = Sollumfang / Vorlagenumfang. Übergang zur Eichel zwischen Distal-Messstelle und Furche.
  const sDistalT = inverse(profile.sDistal);
  const glansStartT = tp.coronaDorsalS - 0.6 * Math.max(0, tp.coronaDorsalS - sDistalT);
  const shaftTarget = (sT: number) => profile.shaftCircumference(Math.min(Math.max(map(sT), 0), profile.sDistal));
  const fDistal = shaftTarget(sDistalT) / interpPer(st.s, per, sDistalT);
  const scaleAt = (sT: number): number => {
    if (sT >= glansStartT) return g;
    if (sT <= sDistalT) return shaftTarget(sT) / interpPer(st.s, per, Math.max(sT, st.s[0]!));
    const v = (sT - sDistalT) / Math.max(1e-9, glansStartT - sDistalT);
    return fDistal + (g - fDistal) * smoothstep(v);
  };

  const stationScale = new Float64Array(nSt);
  for (let i = 0; i < nSt; i++) stationScale[i] = scaleAt(st.s[i]!);

  const V = tp.vertexCount;
  const out = new Float32Array(V * 3);
  for (let v = 0; v < V; v++) {
    const sT = tp.s[v]!;
    const k = scaleAt(sT);
    const sM = map(sT);
    const f = centerlineFrame(profile.spec, sM);
    const th = tp.theta[v]!;
    const r = tp.rho[v]! * k;
    const ow = r * sw * Math.sin(th);
    const ou = r * su * Math.cos(th);
    out[v * 3] = f.p[0] + f.w[0] * ow + f.u[0] * ou;
    out[v * 3 + 1] = f.p[1] + f.w[1] * ow + f.u[1] * ou;
    out[v * 3 + 2] = f.p[2] + f.w[2] * ow + f.u[2] * ou;
  }
  return { positions: out, stationScale, glansScale: g, axialShaft: aShaft, axialGlans: aGlans };
}

/** Lineare Interpolation des Stationsumfangs. */
function interpPer(s: Float64Array, per: Float64Array, x: number): number {
  const n = s.length;
  if (x <= s[0]!) return per[0]!;
  if (x >= s[n - 1]!) return per[n - 1]!;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (s[mid]! <= x) lo = mid;
    else hi = mid;
  }
  const f = (x - s[lo]!) / (s[hi]! - s[lo]!);
  return per[lo]! + (per[hi]! - per[lo]!) * f;
}

/** Radialer Skalierungsfaktor der Vorlage an der Basis (mm je Vorlagen-Einheit). */
export function templateBaseScale(tp: TemplateParam, profile: ModelProfile): number {
  const { sw, su } = anisotropy(profile.model.crossSectionRatio);
  const st = tp.stations;
  const per0 = envelopePerimeter(st.rOuter, 0, st.angles, sw, su);
  return profile.shaftCircumference(0) / per0;
}

/**
 * Starres Zusatzteil (z. B. Hodensack) in den Körperrahmen des Modells übertragen: Ursprung = Basismitte,
 * +X nach vorn (waagerecht), +Y oben (Schwerkraft), +Z rechts. Skaliert mit dem Basisfaktor; `hang` streckt den
 * Teil unterhalb der Basis etwas nach unten (Darstellungsannahme).
 */
export function placeRigidPart(
  positions: Float32Array,
  hints: { base: Vec3; tip: Vec3; dorsal: Vec3; up?: Vec3 },
  scaleMm: number,
  hang = 0.4,
): Float32Array {
  const up = normalize(hints.up ?? hints.dorsal);
  const axis = normalize(sub(hints.tip, hints.base));
  let fwd = sub(axis, scale(up, dot(axis, up)));
  const len = Math.hypot(fwd[0], fwd[1], fwd[2]);
  fwd = len > 1e-9 ? scale(fwd, 1 / len) : normalize(cross(up, [0, 0, 1]));
  const right = cross(fwd, up);
  const stretch = 0.86 + 0.35 * Math.min(1, Math.max(0, hang));
  const out = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i += 3) {
    const d: Vec3 = [positions[i]! - hints.base[0], positions[i + 1]! - hints.base[1], positions[i + 2]! - hints.base[2]];
    const y = dot(d, up) * scaleMm;
    out[i] = dot(d, fwd) * scaleMm;
    out[i + 1] = y < 0 ? y * stretch : y;
    out[i + 2] = dot(d, right) * scaleMm;
  }
  return out;
}
