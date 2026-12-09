/**
 * Parametrisierung eines fremden (lizenzierten) Vorlagenmodells für die maßtreue Verformung (ADR-0013).
 *
 * Reine Funktionen ohne three.js. Die Vorlage liegt in ihren eigenen Einheiten und ihrer eigenen Ausrichtung vor;
 * drei Hinweise legen sie fest: Mittelpunkt der Basis, Spitze (Meatus) und eine dorsale Richtung.
 *
 * Ergebnis je Vertex: Bogenlänge `s` entlang der geschätzten Mittellinie (vor der Basis negativ, hinter der Spitze
 * > Länge), Umfangswinkel `theta` (0 = dorsal, +π/2 = rechts) und radialer Abstand `rho`. Dazu Querschnitte
 * (äußere Hüllkurve in Polarkoordinaten) an festen Stationen und der Koronarand. Alle Längen in Vorlagen-Einheiten.
 */
import { add, cross, dot, normalize, scale, sub, type Vec3 } from '../../domain/model/math';

export interface TemplateMesh {
  /** xyz je Vertex, Vorlagen-Einheiten. */
  positions: Float32Array;
  indices: Uint32Array;
}

export interface TemplateHints {
  /** Mittelpunkt der Basisfläche. */
  base: Vec3;
  /** Spitze der Eichel (Meatus). */
  tip: Vec3;
  /** Ungefähre dorsale Richtung (oben). */
  dorsal: Vec3;
  /** Optional: dorsale Lage des Koronarands als Anteil der Länge (0…1), falls die Automatik danebenliegt. */
  coronaDorsalFraction?: number;
  /** Optional: Richtung „oben“ (Schwerkraft) der Vorlage, für starr mitgeführte Teile wie den Hodensack. */
  up?: Vec3;
}

export interface CenterlinePoly {
  /** Knoten (Vorlagen-Einheiten). */
  points: Vec3[];
  /** Bogenlänge je Knoten. */
  arc: number[];
  t: Vec3[];
  u: Vec3[];
  w: Vec3[];
  length: number;
}

export interface TemplateParam {
  vertexCount: number;
  length: number;
  s: Float32Array;
  theta: Float32Array;
  rho: Float32Array;
  centerline: CenterlinePoly;
  /** Stationen entlang der Mittellinie und äußere Hüllkurve r(θ) mit `angles` Winkeln je Station. */
  stations: { s: Float64Array; angles: number; rOuter: Float32Array };
  /** Koronarand: je Winkel die Stelle größter Ausdehnung im distalen Abschnitt. */
  rim: { s: Float64Array; theta: Float64Array; r: Float64Array };
  coronaDorsalS: number;
  /** Dorsale Eichellänge der Vorlage. */
  glansDorsalLength: number;
}

const TAU = Math.PI * 2;

function orthoU(t: Vec3, ref: Vec3): Vec3 {
  const u = sub(ref, scale(t, dot(ref, t)));
  const len = Math.hypot(u[0], u[1], u[2]);
  if (len < 1e-12) {
    const alt: Vec3 = Math.abs(t[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    return normalize(sub(alt, scale(t, dot(alt, t))));
  }
  return scale(u, 1 / len);
}

/** Polylinie mit Bogenlänge und rotationsminimierendem Rahmen (Parallelverschiebung der Dorsalrichtung). */
export function buildCenterline(points: Vec3[], dorsal: Vec3): CenterlinePoly {
  const n = points.length;
  const arc = [0];
  for (let i = 1; i < n; i++) {
    const d = sub(points[i]!, points[i - 1]!);
    arc.push(arc[i - 1]! + Math.hypot(d[0], d[1], d[2]));
  }
  const t: Vec3[] = [];
  for (let i = 0; i < n; i++) {
    const a = points[Math.max(0, i - 1)]!;
    const b = points[Math.min(n - 1, i + 1)]!;
    t.push(normalize(sub(b, a)));
  }
  const u: Vec3[] = [orthoU(t[0]!, dorsal)];
  for (let i = 1; i < n; i++) u.push(orthoU(t[i]!, u[i - 1]!));
  const w = t.map((ti, i) => cross(ti, u[i]!));
  return { points, arc, t, u, w, length: arc[n - 1]! };
}

/** Rahmen der Polylinie an Bogenlänge s (innerhalb linear interpoliert, außerhalb gerade verlängert). */
export function centerlineAt(c: CenterlinePoly, s: number): { p: Vec3; t: Vec3; u: Vec3; w: Vec3 } {
  const n = c.points.length;
  if (s <= 0) return { p: add(c.points[0]!, scale(c.t[0]!, s)), t: c.t[0]!, u: c.u[0]!, w: c.w[0]! };
  if (s >= c.length) return { p: add(c.points[n - 1]!, scale(c.t[n - 1]!, s - c.length)), t: c.t[n - 1]!, u: c.u[n - 1]!, w: c.w[n - 1]! };
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (c.arc[mid]! <= s) lo = mid;
    else hi = mid;
  }
  const f = (s - c.arc[lo]!) / (c.arc[hi]! - c.arc[lo]! || 1);
  const lerp = (a: Vec3, b: Vec3): Vec3 => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
  const p = lerp(c.points[lo]!, c.points[hi]!);
  const t = normalize(lerp(c.t[lo]!, c.t[hi]!));
  const u = orthoU(t, lerp(c.u[lo]!, c.u[hi]!));
  return { p, t, u, w: cross(t, u) };
}

/** Projektion eines Punkts auf die Polylinie: Bogenlänge (an den Enden unbeschränkt verlängert). */
function projectOnCenterline(c: CenterlinePoly, x: number, y: number, z: number): number {
  const n = c.points.length;
  let best = Infinity;
  let bestS = 0;
  for (let i = 0; i < n - 1; i++) {
    const a = c.points[i]!;
    const b = c.points[i + 1]!;
    const abx = b[0] - a[0];
    const aby = b[1] - a[1];
    const abz = b[2] - a[2];
    const len2 = abx * abx + aby * aby + abz * abz || 1e-12;
    let f = ((x - a[0]) * abx + (y - a[1]) * aby + (z - a[2]) * abz) / len2;
    // Nur an den äußeren Enden über die Polylinie hinaus verlängern.
    if (i > 0) f = Math.max(0, f);
    if (i < n - 2) f = Math.min(1, f);
    const px = a[0] + abx * f - x;
    const py = a[1] + aby * f - y;
    const pz = a[2] + abz * f - z;
    const d = px * px + py * py + pz * pz;
    if (d < best) {
      best = d;
      bestS = c.arc[i]! + f * Math.sqrt(len2);
    }
  }
  return bestS;
}


/**
 * Schätzt die Mittellinie als glatte Kurve durch Basis und Spitze: Abweichung von der Geraden Basis→Spitze
 * o(x) = x(1−x)(a + b·x) (x = 0 … 1), je Querrichtung per kleinster Quadrate an die Mittelpunkte der
 * Querschnitts-Ausdehnung im Schaft (5–72 % der Länge) angepasst. Die Eichel geht nicht ein, weil der schräge
 * Koronarand ihre Querschnitte asymmetrisch macht. Geeignet für gestreckte Vorlagen (Eigenkrümmung bis ca. 30°).
 */
export function estimateCenterline(mesh: TemplateMesh, hints: TemplateHints, nodes = 48): CenterlinePoly {
  const P = mesh.positions;
  const V = P.length / 3;
  const axisV = sub(hints.tip, hints.base);
  const Lc = Math.hypot(axisV[0], axisV[1], axisV[2]);
  const a = scale(axisV, 1 / Lc);
  const u0 = orthoU(a, hints.dorsal);
  const w0 = cross(a, u0);
  const bins = 96;
  const minU = new Float64Array(bins).fill(Infinity);
  const maxU = new Float64Array(bins).fill(-Infinity);
  const minW = new Float64Array(bins).fill(Infinity);
  const maxW = new Float64Array(bins).fill(-Infinity);
  for (let v = 0; v < V; v++) {
    const d: Vec3 = [P[v * 3]! - hints.base[0], P[v * 3 + 1]! - hints.base[1], P[v * 3 + 2]! - hints.base[2]];
    const x = dot(d, a) / Lc;
    if (x < 0 || x >= 1) continue;
    const k = Math.floor(x * bins);
    const du = dot(d, u0);
    const dw = dot(d, w0);
    if (du < minU[k]!) minU[k] = du;
    if (du > maxU[k]!) maxU[k] = du;
    if (dw < minW[k]!) minW[k] = dw;
    if (dw > maxW[k]!) maxW[k] = dw;
  }
  // Normalgleichungen für die Basis φ1 = x(1−x), φ2 = x²(1−x)
  let s11 = 0;
  let s12 = 0;
  let s22 = 0;
  let bu1 = 0;
  let bu2 = 0;
  let bw1 = 0;
  let bw2 = 0;
  for (let k = 0; k < bins; k++) {
    const x = (k + 0.5) / bins;
    if (x < 0.05 || x > 0.72 || !Number.isFinite(minU[k]!)) continue;
    const cu = (minU[k]! + maxU[k]!) / 2;
    const cw = (minW[k]! + maxW[k]!) / 2;
    const p1 = x * (1 - x);
    const p2 = x * x * (1 - x);
    s11 += p1 * p1;
    s12 += p1 * p2;
    s22 += p2 * p2;
    bu1 += p1 * cu;
    bu2 += p2 * cu;
    bw1 += p1 * cw;
    bw2 += p2 * cw;
  }
  const det = s11 * s22 - s12 * s12;
  const solve = (b1: number, b2: number): [number, number] =>
    Math.abs(det) < 1e-18 ? [0, 0] : [(b1 * s22 - b2 * s12) / det, (s11 * b2 - s12 * b1) / det];
  const [ua, ub] = solve(bu1, bu2);
  const [wa, wb] = solve(bw1, bw2);
  const pts: Vec3[] = [];
  for (let i = 0; i <= nodes; i++) {
    const x = i / nodes;
    const ou = x * (1 - x) * (ua + ub * x);
    const ow = x * (1 - x) * (wa + wb * x);
    pts.push(add(add(add(hints.base, scale(a, x * Lc)), scale(u0, ou)), scale(w0, ow)));
  }
  return buildCenterline(pts, hints.dorsal);
}

/** Hüllkurve r(θ) eines Querschnitts aus Liniensegmenten (lokal: w = lateral, u = dorsal). */
function envelopeFromSegments(segs: number[], angles: number, out: Float32Array, offset: number): void {
  for (let k = 0; k < angles; k++) out[offset + k] = 0;
  for (let i = 0; i < segs.length; i += 4) {
    const w1 = segs[i]!;
    const u1 = segs[i + 1]!;
    const w2 = segs[i + 2]!;
    const u2 = segs[i + 3]!;
    let a1 = Math.atan2(w1, u1);
    let a2 = Math.atan2(w2, u2);
    if (a1 < 0) a1 += TAU;
    if (a2 < 0) a2 += TAU;
    let span = a2 - a1;
    if (span > Math.PI) span -= TAU;
    if (span < -Math.PI) span += TAU;
    if (Math.abs(span) > Math.PI / 2) continue;
    const start = span >= 0 ? a1 : a2;
    const len = Math.abs(span);
    const k0 = Math.ceil((start / TAU) * angles);
    const k1 = Math.floor(((start + len) / TAU) * angles);
    for (let kk = k0; kk <= k1; kk++) {
      const k = ((kk % angles) + angles) % angles;
      const th = (kk / angles) * TAU;
      const dw = Math.sin(th);
      const du = Math.cos(th);
      // Schnitt des Strahls (dw, du) mit dem Segment.
      const ew = w2 - w1;
      const eu = u2 - u1;
      const den = dw * eu - du * ew;
      if (Math.abs(den) < 1e-15) continue;
      const r = (w1 * eu - u1 * ew) / den;
      if (r > out[offset + k]!) out[offset + k] = r;
    }
  }
  // Lücken (kein Segment getroffen) linear aus den Nachbarn füllen.
  for (let k = 0; k < angles; k++) {
    if (out[offset + k]! > 0) continue;
    let a = 1;
    while (a < angles && out[offset + ((k - a + angles) % angles)]! <= 0) a++;
    let b = 1;
    while (b < angles && out[offset + ((k + b) % angles)]! <= 0) b++;
    const ra = out[offset + ((k - a + angles) % angles)]!;
    const rb = out[offset + ((k + b) % angles)]!;
    out[offset + k] = ra > 0 && rb > 0 ? (ra * b + rb * a) / (a + b) : Math.max(ra, rb);
  }
}

/** Umfang der äußeren Hüllkurve eines Querschnitts aus Segmenten (lokal w, u) – z. B. zur Kontrolle eines verformten Netzes. */
export function segmentsEnvelopePerimeter(segs: number[], angles = 512): number {
  const r = new Float32Array(angles);
  envelopeFromSegments(segs, angles, r, 0);
  return envelopePerimeter(r, 0, angles);
}

/** Umfang einer Hüllkurve r(θ) mit anisotroper Skalierung (sw lateral, su dorsal). */
export function envelopePerimeter(r: ArrayLike<number>, offset: number, angles: number, sw = 1, su = 1): number {
  let per = 0;
  let pw = r[offset + angles - 1]! * sw * Math.sin(((angles - 1) / angles) * TAU);
  let pu = r[offset + angles - 1]! * su * Math.cos(((angles - 1) / angles) * TAU);
  for (let k = 0; k < angles; k++) {
    const th = (k / angles) * TAU;
    const w = r[offset + k]! * sw * Math.sin(th);
    const u = r[offset + k]! * su * Math.cos(th);
    per += Math.hypot(w - pw, u - pu);
    pw = w;
    pu = u;
  }
  return per;
}

/**
 * Schneidet ein Dreiecksnetz mit Ebenen, die über ein skalares Vertexfeld `field` definiert sind (Ebene: field = σ),
 * und liefert je Station die Segmente im lokalen Rahmen `frameAt(σ)`.
 */
export function sliceByField(
  positions: Float32Array,
  indices: Uint32Array,
  field: ArrayLike<number>,
  stations: ArrayLike<number>,
  frameAt: (sigma: number) => { p: Vec3; u: Vec3; w: Vec3 },
): number[][] {
  const out: number[][] = Array.from({ length: stations.length }, () => []);
  const frames = Array.from(stations, (s) => frameAt(s));
  const st = Array.from(stations);
  const pt = (a: number, b: number, sigma: number): Vec3 => {
    const fa = field[a]!;
    const fb = field[b]!;
    const k = (sigma - fa) / (fb - fa);
    return [
      positions[a * 3]! + (positions[b * 3]! - positions[a * 3]!) * k,
      positions[a * 3 + 1]! + (positions[b * 3 + 1]! - positions[a * 3 + 1]!) * k,
      positions[a * 3 + 2]! + (positions[b * 3 + 2]! - positions[a * 3 + 2]!) * k,
    ];
  };
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]!;
    const b = indices[i + 1]!;
    const c = indices[i + 2]!;
    const fa = field[a]!;
    const fb = field[b]!;
    const fc = field[c]!;
    const lo = Math.min(fa, fb, fc);
    const hi = Math.max(fa, fb, fc);
    // Stationen in [lo, hi) per binärer Suche (Stationen aufsteigend).
    let j = lowerBound(st, lo);
    for (; j < st.length && st[j]! < hi; j++) {
      const sigma = st[j]!;
      const pts: Vec3[] = [];
      for (const [x, y] of [
        [a, b],
        [b, c],
        [c, a],
      ] as const) {
        const fx = field[x]!;
        const fy = field[y]!;
        if ((fx <= sigma && fy > sigma) || (fy <= sigma && fx > sigma)) pts.push(pt(x, y, sigma));
      }
      if (pts.length !== 2) continue;
      const f = frames[j]!;
      const seg = out[j]!;
      for (const q of pts) {
        const d: Vec3 = [q[0] - f.p[0], q[1] - f.p[1], q[2] - f.p[2]];
        seg.push(dot(d, f.w), dot(d, f.u));
      }
    }
  }
  return out;
}

function lowerBound(arr: number[], x: number): number {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid]! < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export interface ParameterizeOptions {
  stations?: number;
  angles?: number;
  centerlineNodes?: number;
  /** Optional: 1 Byte je Vertex, 1 = Eichel. Dann ist der Kranz je Winkel die größte Ausdehnung der Eichel. */
  glansMask?: Uint8Array | null;
}

/** Vollständige Parametrisierung einer Vorlage. */
/** Koordinaten (Bogenlänge s, Winkel θ, Abstand ρ) beliebiger Punkte relativ zu einer Mittellinie. */
export function curveCoordinates(c: CenterlinePoly, P: ArrayLike<number>): { s: Float32Array; theta: Float32Array; rho: Float32Array } {
  const V = Math.floor(P.length / 3);
  const s = new Float32Array(V);
  const theta = new Float32Array(V);
  const rho = new Float32Array(V);
  for (let v = 0; v < V; v++) {
    const x = P[v * 3]!;
    const y = P[v * 3 + 1]!;
    const z = P[v * 3 + 2]!;
    const sv = projectOnCenterline(c, x, y, z);
    const f = centerlineAt(c, sv);
    const d: Vec3 = [x - f.p[0], y - f.p[1], z - f.p[2]];
    const du = dot(d, f.u);
    const dw = dot(d, f.w);
    s[v] = sv;
    theta[v] = Math.atan2(dw, du);
    rho[v] = Math.hypot(du, dw);
  }
  return { s, theta, rho };
}

/**
 * Zusatzform derselben Vorlage (z. B. Vorhaut über der Eichel, gleiche Topologie) im Rahmen der **Grundform**
 * parametrisieren: Mittellinie, Hüllkurven und Koronarand bleiben die der Grundform, nur die Vertex-Koordinaten ändern
 * sich. So wird die Zusatzform mit genau derselben maßtreuen Abbildung verformt wie die Grundform.
 */
export function parameterizeMorph(base: TemplateParam, positions: ArrayLike<number>): TemplateParam {
  if (positions.length !== base.vertexCount * 3) throw new Error('Zusatzform passt nicht zur Vorlage (Vertexzahl).');
  return { ...base, ...curveCoordinates(base.centerline, positions) };
}

export function parameterizeTemplate(mesh: TemplateMesh, hints: TemplateHints, opts: ParameterizeOptions = {}): TemplateParam {
  const nStations = opts.stations ?? 200;
  const angles = opts.angles ?? 256;
  const P = mesh.positions;
  const V = P.length / 3;
  const c = estimateCenterline(mesh, hints, opts.centerlineNodes ?? 64);
  const L = c.length;

  const { s, theta, rho } = curveCoordinates(c, P);

  // Stationen leicht innerhalb der Enden (an Basisschnitt und Spitze ist der Querschnitt entartet).
  const st = new Float64Array(nStations);
  for (let i = 0; i < nStations; i++) st[i] = L * (0.002 + (0.996 * i) / (nStations - 1));
  const segs = sliceByField(P, mesh.indices, s, st, (sigma) => centerlineAt(c, sigma));
  const rOuter = new Float32Array(nStations * angles);
  for (let i = 0; i < nStations; i++) envelopeFromSegments(segs[i]!, angles, rOuter, i * angles);

  // Koronarand: je Winkel die Station größter Ausdehnung im distalen Abschnitt.
  const rimAngles = 96;
  const step = angles / rimAngles;
  const startSt = Math.floor(nStations * 0.55);
  const endSt = nStations - Math.max(2, Math.round(nStations * 0.01));
  const rimS = new Float64Array(rimAngles);
  const rimT = new Float64Array(rimAngles);
  const rimR = new Float64Array(rimAngles);
  for (let k = 0; k < rimAngles; k++) {
    const kk = Math.round(k * step) % angles;
    let best = -1;
    let bestI = startSt;
    for (let i = startSt; i < endSt; i++) {
      const r = rOuter[i * angles + kk]!;
      if (r > best) {
        best = r;
        bestI = i;
      }
    }
    rimS[k] = st[bestI]!;
    rimT[k] = (kk / angles) * TAU;
    rimR[k] = best;
  }
  // Mit Eichelmaske: je Winkel der Eichel-Vertex mit größtem Radius (robust, wenn der Schaft breiter ist als die Eichel)
  if (opts.glansMask) {
    const mask = opts.glansMask;
    const bestR = new Float64Array(rimAngles).fill(-1);
    for (let v = 0; v < V; v++) {
      if (!mask[v] || s[v]! > L * 0.995) continue;
      const k = Math.floor((((theta[v]! / TAU) % 1) + 1) % 1 * rimAngles) % rimAngles;
      if (rho[v]! > bestR[k]!) {
        bestR[k] = rho[v]!;
        rimS[k] = s[v]!;
        rimR[k] = rho[v]!;
      }
    }
    for (let k = 0; k < rimAngles; k++) {
      rimT[k] = ((k + 0.5) / rimAngles) * TAU;
      if (bestR[k]! < 0) {
        // Lücke: Nachbarn übernehmen
        const kk = (k + 1) % rimAngles;
        rimS[k] = rimS[kk]!;
        rimR[k] = rimR[kk]!;
      }
    }
  }
  // Leicht glätten (Rauschen der Stationen).
  const sm = Float64Array.from(rimS);
  for (let k = 0; k < rimAngles; k++) {
    sm[k] = (rimS[(k - 1 + rimAngles) % rimAngles]! + 2 * rimS[k]! + rimS[(k + 1) % rimAngles]!) / 4;
  }
  const dorsalWindow = [0, 1, 2, rimAngles - 1, rimAngles - 2];
  const autoCorona = dorsalWindow.reduce((acc, k) => acc + sm[k]!, 0) / dorsalWindow.length;
  const coronaDorsalS = hints.coronaDorsalFraction !== undefined ? hints.coronaDorsalFraction * L : autoCorona;

  return {
    vertexCount: V,
    length: L,
    s,
    theta,
    rho,
    centerline: c,
    stations: { s: st, angles, rOuter },
    rim: { s: sm, theta: rimT, r: rimR },
    coronaDorsalS,
    glansDorsalLength: L - coronaDorsalS,
  };
}
