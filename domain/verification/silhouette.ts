/**
 * Umriss-Prüfung („Silhouetten-Prüfung“) der Penislänge – rein, ohne DOM (ADR-0019, Ergänzung 0.17.0).
 *
 * Das Foto der Foto-Messung verlässt das Gerät nie. Aus Foto + Messung (Skalenmarken A/B auf dem Zollstock, Ansatz und
 * Spitze) entsteht auf dem Gerät ein **Umrissbild** mit fester Palette:
 * - Hintergrund weiß, der Umriss einfarbig (`SILHOUETTE_COLORS[1]`),
 * - der Zollstock als schwarz-weiß binarisiertes Band entlang der Linie A–B (Teilstriche bleiben lesbar),
 * - sonst nichts aus dem Foto. Kein Kantenglätten: Jeder Pixel ist genau eine der drei Palettenfarben.
 *
 * Segmentierung (kein ML): Der Bereich um die Achse Ansatz→Spitze wird entlang der Achse „aufgerollt“ (Korridor,
 * Raster 0,25 mm). Ein robustes Hintergrundmodell (Rand des Korridors und Bereich hinter der Spitze, Chromatizität
 * r/g + log-Helligkeit, dunklere Abweichungen toleriert → unempfindlich gegen Schatten und Helligkeitsverläufe) trennt
 * Vordergrund vom einfarbigen Hintergrund; die Schwelle passt sich dem Kontrast des Schafts an. Ein Hautmodell (Lab) aus
 * dem Schaftquerschnitt in der Mitte trennt Haut vom Zollstock; im Band um die Linie A–B und in erkannten
 * Zollstock-Zeilen zählt im ersten Durchgang nur hautähnlicher Vordergrund, im zweiten (mit Farbmodell des Zollstocks),
 * was eher Haut als Zollstock ist – so bleibt auch die farblich abweichende Eichel im Umriss. Dann wird der Schaft
 * Querschnitt für Querschnitt verfolgt (Region-Growing entlang der Achse): Start in der Mitte, Richtung Ansatz mit
 * kleinem erlaubtem Wachstum (Körper, Hodensack bleiben draußen) und **senkrechtem Schnitt am Ansatzpunkt**, Richtung
 * Spitze bis der Querschnitt endet – auch **über die markierte Spitze hinaus** (Verlängerung im Korridor). So ergibt
 * sich das Ende aus den Pixeln, nicht aus dem angetippten Punkt; die Moderation sieht, ob die Spitze zu weit gesetzt
 * wurde.
 *
 * Gegenstück für die Moderation: `inspectSilhouette` prüft ein empfangenes Umrissbild (nur Palettenfarben, Umriss nur
 * im Korridor, Schwarz nur im Band, ein zusammenhängendes, lochfreies, glattrandiges Gebiet mit genau einem Abschnitt
 * je Querschnitt) – bevor es angezeigt wird.
 */
import type { ImagePoint, PhotoMeasurement } from './types';

/** Pixeldaten (RGBA, zeilenweise), z. B. `ImageData`. */
export interface RgbaImage {
  width: number;
  height: number;
  data: Uint8ClampedArray | Uint8Array;
}

/** Feste Palette des Umrissbilds: 0 = weiß (Hintergrund), 1 = Umriss, 2 = schwarz (binarisierter Zollstock). */
export const SILHOUETTE_COLORS: readonly (readonly [number, number, number])[] = [
  [0xff, 0xff, 0xff],
  [0x1f, 0x6f, 0x78],
  [0x00, 0x00, 0x00],
];
export const PAL_WHITE = 0;
export const PAL_SHAPE = 1;
export const PAL_BLACK = 2;

/** Arten, für die es die Umriss-Prüfung gibt (Umfang: Ablesung am Maßband, kein Umriss möglich). */
export const SILHOUETTE_KINDS: readonly PhotoMeasurement['kind'][] = ['penisLength'];

/** Feste Parameter (dokumentiert in ADR-0019, Ergänzung 0.17.0). */
export const SILHOUETTE_PARAMS = {
  /** Halbe Breite des Korridors um die Achse Ansatz→Spitze (mm). */
  corridorHalfMm: 55,
  /** Verlängerung des Korridors über die markierte Spitze hinaus: mindestens (mm) … */
  extendMinMm: 30,
  /** … bzw. dieser Anteil der markierten Länge. */
  extendRel: 0.3,
  /** Halbe Breite des binarisierten Zollstock-Bands um die Linie A–B (mm). */
  bandHalfMm: 8,
  /** Überstand des Bands über A, B, Ansatz und Korridorende hinaus (mm). */
  bandMarginMm: 5,
  /** Raster der Auswertung entlang/quer zur Achse (mm), mindestens 1 Pixel. */
  gridMm: 0.25,
  /** Mittlere Schaftbreite (mm), außerhalb → Fehler. */
  minWidthMm: 8,
  maxWidthMm: 80,
  /** Erlaubtes Wachstum des Querschnitts je Rasterschritt: Richtung Spitze (Eichelkranz) / Richtung Ansatz. */
  growTip: 1,
  growBase: 0.35,
} as const;

export type SilhouetteFailure =
  /** Nicht Penislänge oder Messung unvollständig. */
  | 'unsupported'
  /** Bildgröße passt nicht zur Messung. */
  | 'image-mismatch'
  /** Korridor liegt größtenteils außerhalb des Fotos. */
  | 'outside-image'
  /** Haut und Hintergrund kaum unterscheidbar bzw. kein Schaft zwischen Ansatz und Spitze gefunden. */
  | 'low-contrast'
  /** Der Umriss beginnt deutlich nach dem Nullpunkt (Ansatz nicht gefunden). */
  | 'base-not-found'
  /** Kein Ende innerhalb des Korridors (Bereich läuft hinter der Spitze weiter). */
  | 'no-end'
  /** Bereich läuft seitlich aus dem Korridor (Körper, Hand oder Hintergrund ähnlicher Farbe). */
  | 'leak'
  | 'too-small'
  | 'too-large'
  /** Zollstock ist nicht vom Umriss zu trennen (Teilstriche wären verdeckt). */
  | 'ruler-hidden';

export interface SilhouetteGeometry {
  width: number;
  height: number;
  base: ImagePoint;
  tip: ImagePoint;
  /** Einheitsvektor Ansatz→Spitze und Normale (links davon). */
  u: ImagePoint;
  n: ImagePoint;
  lengthPx: number;
  extendPx: number;
  halfPx: number;
  mmPerPx: number;
  band: { origin: ImagePoint; dir: ImagePoint; nrm: ImagePoint; halfPx: number; from: number; to: number };
}

const dist = (p: ImagePoint, q: ImagePoint) => Math.hypot(p.x - q.x, p.y - q.y);
const finite = (p: ImagePoint | undefined): p is ImagePoint => !!p && Number.isFinite(p.x) && Number.isFinite(p.y);

/**
 * Geometrie aus der Messung (gleich für Erzeugen und Prüfen – die Moderation rechnet sie aus derselben Messung nach).
 * `null`, wenn die Messung keine Umriss-Prüfung erlaubt.
 */
export function silhouetteGeometry(m: Pick<PhotoMeasurement, 'kind' | 'scale' | 'points' | 'image'>): SilhouetteGeometry | null {
  if (!SILHOUETTE_KINDS.includes(m.kind)) return null;
  const { a, b, distanceMm } = m.scale;
  const p0 = m.points[0];
  const p1 = m.points[1];
  if (!finite(a) || !finite(b) || !finite(p0) || !finite(p1) || !(distanceMm > 0)) return null;
  const scalePx = dist(a, b);
  const lengthPx = dist(p0, p1);
  if (scalePx < 1 || lengthPx < 10) return null;
  const mmPerPx = distanceMm / scalePx;
  if (lengthPx * mmPerPx < 10) return null;
  const u = { x: (p1.x - p0.x) / lengthPx, y: (p1.y - p0.y) / lengthPx };
  const n = { x: -u.y, y: u.x };
  const P = SILHOUETTE_PARAMS;
  const extendPx = Math.max(P.extendMinMm / mmPerPx, P.extendRel * lengthPx);
  const halfPx = P.corridorHalfMm / mmPerPx;
  const dir = { x: (b.x - a.x) / scalePx, y: (b.y - a.y) / scalePx };
  const nrm = { x: -dir.y, y: dir.x };
  const along = (p: ImagePoint) => (p.x - a.x) * dir.x + (p.y - a.y) * dir.y;
  const end = { x: p0.x + u.x * (lengthPx + extendPx), y: p0.y + u.y * (lengthPx + extendPx) };
  const proj = [0, scalePx, along(p0), along(p1), along(end)];
  const margin = P.bandMarginMm / mmPerPx;
  return {
    width: m.image.width,
    height: m.image.height,
    base: { x: p0.x, y: p0.y },
    tip: { x: p1.x, y: p1.y },
    u,
    n,
    lengthPx,
    extendPx,
    halfPx,
    mmPerPx,
    band: { origin: { x: a.x, y: a.y }, dir, nrm, halfPx: P.bandHalfMm / mmPerPx, from: Math.min(...proj) - margin, to: Math.max(...proj) + margin },
  };
}

/** Liegt der Punkt (Bildpixel) im Korridor? `tol` = Toleranz in Pixeln. */
export function inCorridor(g: SilhouetteGeometry, x: number, y: number, tol = 0): boolean {
  const dx = x - g.base.x;
  const dy = y - g.base.y;
  const t = dx * g.u.x + dy * g.u.y;
  const s = dx * g.n.x + dy * g.n.y;
  return t >= -tol && t <= g.lengthPx + g.extendPx + tol && Math.abs(s) <= g.halfPx + tol;
}

/** Liegt der Punkt im Zollstock-Band? */
export function inBand(g: SilhouetteGeometry, x: number, y: number, tol = 0): boolean {
  const { origin, dir, nrm, halfPx, from, to } = g.band;
  const dx = x - origin.x;
  const dy = y - origin.y;
  const a = dx * dir.x + dy * dir.y;
  const d = dx * nrm.x + dy * nrm.y;
  return a >= from - tol && a <= to + tol && Math.abs(d) <= halfPx + tol;
}

// ------------------------------------------------------------------------------------------- Farbmerkmale --

const SRGB_LIN = (() => {
  const t = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const c = i / 255;
    t[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }
  return t;
})();

const labF = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);

/** Merkmale je Rasterpunkt: r, g (Chromatizität linear), log-Helligkeit; L*, a*, b*. */
interface Features {
  valid: Uint8Array;
  cr: Float32Array;
  cg: Float32Array;
  ly: Float32Array;
  L: Float32Array;
  A: Float32Array;
  B: Float32Array;
}

function allocFeatures(n: number): Features {
  return {
    valid: new Uint8Array(n),
    cr: new Float32Array(n),
    cg: new Float32Array(n),
    ly: new Float32Array(n),
    L: new Float32Array(n),
    A: new Float32Array(n),
    B: new Float32Array(n),
  };
}

/** Bilinear abgetastete Farbe (linear) an (x, y) in Pixelmitten-Koordinaten; `false` außerhalb des Bildes. */
function sampleLinear(img: RgbaImage, x: number, y: number, out: Float64Array): boolean {
  const fx = x - 0.5;
  const fy = y - 0.5;
  if (fx < 0 || fy < 0 || fx > img.width - 1 || fy > img.height - 1) return false;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(x0 + 1, img.width - 1);
  const y1 = Math.min(y0 + 1, img.height - 1);
  const wx = fx - x0;
  const wy = fy - y0;
  const d = img.data;
  const i00 = (y0 * img.width + x0) * 4;
  const i10 = (y0 * img.width + x1) * 4;
  const i01 = (y1 * img.width + x0) * 4;
  const i11 = (y1 * img.width + x1) * 4;
  for (let c = 0; c < 3; c++) {
    const v = (1 - wy) * ((1 - wx) * d[i00 + c]! + wx * d[i10 + c]!) + wy * ((1 - wx) * d[i01 + c]! + wx * d[i11 + c]!);
    const lo = Math.floor(v);
    const f = v - lo;
    out[c] = lo >= 255 ? SRGB_LIN[255]! : SRGB_LIN[lo]! * (1 - f) + SRGB_LIN[lo + 1]! * f;
  }
  return true;
}

function setFeatures(f: Features, i: number, rgb: Float64Array): void {
  const R = rgb[0]!;
  const G = rgb[1]!;
  const Bl = rgb[2]!;
  const sum = R + G + Bl + 1e-4;
  const X = 0.4124564 * R + 0.3575761 * G + 0.1804375 * Bl;
  const Y = 0.2126729 * R + 0.7151522 * G + 0.072175 * Bl;
  const Z = 0.0193339 * R + 0.119192 * G + 0.9503041 * Bl;
  const fy = labF(Y);
  f.valid[i] = 1;
  f.cr[i] = R / sum;
  f.cg[i] = G / sum;
  f.ly[i] = Math.log(Y + 0.003);
  f.L[i] = 116 * fy - 16;
  f.A[i] = 500 * (labF(X / 0.95047) - fy);
  f.B[i] = 200 * (fy - labF(Z / 1.08883));
}

// ------------------------------------------------------------------------------------------ Farbmodelle --

interface Component {
  mu: [number, number, number];
  sd: [number, number, number];
}

function median(values: Float32Array): number {
  if (values.length === 0) return 0;
  const s = Float32Array.from(values).sort();
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

function quantile(values: Float32Array, q: number): number {
  if (values.length === 0) return 0;
  const s = Float32Array.from(values).sort();
  return s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))]!;
}

/** Höchstens `max` Indizes gleichmäßig ausgedünnt (begrenzt die Rechenzeit robuster Statistiken). */
function thin(idx: Int32Array, max: number): Int32Array {
  if (idx.length <= max) return idx;
  const out = new Int32Array(max);
  const k = idx.length / max;
  for (let i = 0; i < max; i++) out[i] = idx[Math.floor(i * k)]!;
  return out;
}

/** Robuste Komponente: Median und MAD (×1,4826) je Kanal, mit Untergrenzen. */
function robustComponent(ch: readonly Float32Array[], idx: Int32Array, floors: readonly number[]): Component {
  const mu: [number, number, number] = [0, 0, 0];
  const sd: [number, number, number] = [0, 0, 0];
  const tmp = new Float32Array(idx.length);
  for (let c = 0; c < 3; c++) {
    const v = ch[c]!;
    for (let i = 0; i < idx.length; i++) tmp[i] = v[idx[i]!]!;
    const med = median(tmp);
    for (let i = 0; i < idx.length; i++) tmp[i] = Math.abs(v[idx[i]!]! - med);
    mu[c] = med;
    sd[c] = Math.max(1.4826 * median(tmp), floors[c]!);
  }
  return { mu, sd };
}

/**
 * Normierter Abstand zu einer Komponente. `darkTolerance` > 1 (nur Hintergrundmodell, Kanal 3 = log-Helligkeit):
 * Abweichungen ins Dunkle zählen weniger – Schatten auf dem Untergrund bleiben Hintergrund.
 */
function compDistance(c: Component, x0: number, x1: number, x2: number, darkTolerance = 1): number {
  const a = (x0 - c.mu[0]) / c.sd[0];
  const b = (x1 - c.mu[1]) / c.sd[1];
  const d = (x2 - c.mu[2]) / (x2 < c.mu[2] ? c.sd[2] * darkTolerance : c.sd[2]);
  return Math.sqrt(a * a + b * b + d * d);
}

/**
 * Hintergrundmodell aus bis zu zwei Komponenten (k-Means mit 2 Zentren, z. B. Tuch + Falte/Schatten); Komponenten
 * mit weniger als 15 % der Stichprobe entfallen.
 */
function fitModel(ch: readonly Float32Array[], all: Int32Array, floors: readonly number[], k: 1 | 2): Component[] {
  const idx = thin(all, 12_000);
  const single = robustComponent(ch, idx, floors);
  if (k === 1 || idx.length < 60) return [single];
  // Startzentren: entlang des Kanals mit der größten normierten Streuung aufteilen
  const spread = single.sd.map((s, c) => s / floors[c]!);
  const c0 = spread.indexOf(Math.max(...spread));
  const centers = [
    [...single.mu] as number[],
    [...single.mu] as number[],
  ];
  centers[0]![c0] = single.mu[c0]! - single.sd[c0]!;
  centers[1]![c0] = single.mu[c0]! + single.sd[c0]!;
  const label = new Uint8Array(idx.length);
  for (let iter = 0; iter < 8; iter++) {
    const sums = [
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ];
    for (let i = 0; i < idx.length; i++) {
      const j = idx[i]!;
      let best = 0;
      let bestD = Infinity;
      for (let q = 0; q < 2; q++) {
        let d = 0;
        for (let c = 0; c < 3; c++) {
          const z = (ch[c]![j]! - centers[q]![c]!) / floors[c]!;
          d += z * z;
        }
        if (d < bestD) {
          bestD = d;
          best = q;
        }
      }
      label[i] = best;
      const s = sums[best]!;
      for (let c = 0; c < 3; c++) s[c] = s[c]! + ch[c]![j]!;
      s[3] = s[3]! + 1;
    }
    for (let q = 0; q < 2; q++) {
      const s = sums[q]!;
      if (s[3]! > 0) for (let c = 0; c < 3; c++) centers[q]![c] = s[c]! / s[3]!;
    }
  }
  const out: Component[] = [];
  for (let q = 0; q < 2; q++) {
    const members = Int32Array.from(Array.from(idx).filter((_, i) => label[i] === q));
    if (members.length >= 0.15 * idx.length) out.push(robustComponent(ch, members, floors));
  }
  return out.length > 0 ? out : [single];
}

function modelDistance(model: Component[], x0: number, x1: number, x2: number, darkTolerance = 1): number {
  let best = Infinity;
  for (const c of model) best = Math.min(best, compDistance(c, x0, x1, x2, darkTolerance));
  return best;
}

/** Schatten: bis zu diesem Faktor größere Toleranz für dunklere Hintergrundpixel (log-Helligkeit). */
const SHADOW_TOLERANCE = 2.5;

// ------------------------------------------------------------------------------------------ Segmentierung --

export interface SilhouetteShape {
  geometry: SilhouetteGeometry;
  /** Rasterweite (px) entlang und quer zur Achse. */
  stepPx: number;
  /** Je Rasterspalte (t = i · stepPx) Unter- und Obergrenze des Querschnitts in Pixeln quer zur Achse; NaN = leer. */
  lo: Float32Array;
  hi: Float32Array;
  /** Beginn (Schnitt am Ansatz, ≥ 0) und Ende des Umrisses entlang der Achse (px). */
  startPx: number;
  endPx: number;
}

export interface SilhouetteStats {
  /** Ende des Umrisses relativ zur markierten Spitze (mm, entlang der Achse; > 0 = Umriss endet dahinter). */
  endOffsetMm: number;
  /** Länge des Umrisses vom Schnitt am Ansatz bis zum Ende (mm, entlang der Achse). */
  lengthMm: number;
  /** Mittlere Breite des Umrisses quer zur Achse (mm). */
  widthMm: number;
  /** Abstand Haut ↔ Hintergrund relativ zur Schwelle (> 1,8 nötig). */
  contrast: number;
}

export type SilhouetteResult = { ok: true; shape: SilhouetteShape; stats: SilhouetteStats } | { ok: false; reason: SilhouetteFailure };

interface Run {
  j0: number;
  j1: number;
}

/** Zusammenhängende Kandidaten einer Spalte (Lücken bis `gap` Rasterpunkte werden überbrückt, Mindestlänge 2). */
function columnRuns(cand: Uint8Array, offset: number, nS: number, gap: number): Run[] {
  const runs: Run[] = [];
  let start = -1;
  let last = -1;
  for (let j = 0; j < nS; j++) {
    if (!cand[offset + j]) continue;
    if (start < 0) start = j;
    else if (j - last - 1 > gap) {
      runs.push({ j0: start, j1: last });
      start = j;
    }
    last = j;
  }
  if (start >= 0) runs.push({ j0: start, j1: last });
  return runs.filter((r) => r.j1 - r.j0 >= 1);
}

/**
 * Umriss aus Foto und Messung. Fehler mit Grund (für den Hinweis „anderes Foto: glatter, kontrastreicher Untergrund,
 * gutes Licht“).
 */
export function segmentSilhouette(img: RgbaImage, m: Pick<PhotoMeasurement, 'kind' | 'scale' | 'points' | 'image'>): SilhouetteResult {
  const g = silhouetteGeometry(m);
  if (!g) return { ok: false, reason: 'unsupported' };
  if (img.width !== m.image.width || img.height !== m.image.height || img.data.length < img.width * img.height * 4) return { ok: false, reason: 'image-mismatch' };
  const P = SILHOUETTE_PARAMS;
  const step = Math.max(1, P.gridMm / g.mmPerPx);
  const stepMm = step * g.mmPerPx;
  const L = g.lengthPx;
  const nT = Math.floor((L + g.extendPx) / step) + 1;
  const sOff = Math.floor(g.halfPx / step);
  const nS = 2 * sOff + 1;
  const N = nT * nS;
  const f = allocFeatures(N);
  /** Abstand zur Linie A–B (mm, mit Vorzeichen) je Rasterpunkt. */
  const dmm = new Float32Array(N);
  const rgb = new Float64Array(3);
  let validCount = 0;
  const { origin, nrm } = g.band;
  for (let i = 0; i < nT; i++) {
    const t = i * step;
    for (let j = 0; j < nS; j++) {
      const s = (j - sOff) * step;
      const x = g.base.x + g.u.x * t + g.n.x * s;
      const y = g.base.y + g.u.y * t + g.n.y * s;
      const k = i * nS + j;
      dmm[k] = ((x - origin.x) * nrm.x + (y - origin.y) * nrm.y) * g.mmPerPx;
      if (sampleLinear(img, x, y, rgb)) {
        setFeatures(f, k, rgb);
        validCount++;
      }
    }
  }
  if (validCount < 0.6 * N) return { ok: false, reason: 'outside-image' };

  const tOf = (k: number) => Math.floor(k / nS) * step;
  const sOf = (k: number) => (k % nS) - sOff;
  const bandZone = P.bandHalfMm + 1;

  // 1) Hintergrund: Rand des Korridors (ab 40 % der Länge) und Bereich hinter der Spitze, ohne die Umgebung des Zollstocks
  const bgList: number[] = [];
  const edge = 0.82 * sOff;
  for (let k = 0; k < N; k++) {
    if (!f.valid[k] || Math.abs(dmm[k]!) <= 20) continue;
    const t = tOf(k);
    if ((Math.abs(sOf(k)) >= edge && t >= 0.4 * L) || t >= L + 0.6 * g.extendPx) bgList.push(k);
  }
  if (bgList.length < 200) return { ok: false, reason: 'low-contrast' };
  const bgIdx = Int32Array.from(bgList);
  const bg = fitModel([f.cr, f.cg, f.ly], bgIdx, [0.006, 0.006, 0.25], 2);
  const dBg = new Float32Array(N);
  for (let k = 0; k < N; k++) dBg[k] = f.valid[k] ? modelDistance(bg, f.cr[k]!, f.cg[k]!, f.ly[k]!, SHADOW_TOLERANCE) : 0;
  const bgSample = thin(bgIdx, 12_000);
  const bgD = new Float32Array(bgSample.length);
  bgSample.forEach((k, i) => (bgD[i] = dBg[k]!));
  const tFg = Math.min(8, Math.max(3.5, 1.3 * quantile(bgD, 0.99)));
  const fg = new Uint8Array(N);
  for (let k = 0; k < N; k++) fg[k] = f.valid[k] && dBg[k]! > tFg ? 1 : 0;

  // 2) Startbereich (Mitte des Schafts): je Spalte der Vordergrund-Abschnitt nächst der Achse, außerhalb des Bands
  const gap = Math.max(1, Math.round(1 / stepMm));
  const minSeedWidth = 5 / stepMm;
  const seedFg = new Uint8Array(N);
  for (let k = 0; k < N; k++) seedFg[k] = fg[k] && Math.abs(dmm[k]!) > bandZone ? 1 : 0;
  const pickRun = (runs: Run[], minWidth: number): Run | undefined => {
    let best: Run | undefined;
    let bestD = Infinity;
    for (const r of runs) {
      if (r.j1 - r.j0 + 1 < minWidth) continue;
      const d = r.j0 - sOff > 0 ? r.j0 - sOff : sOff - r.j1 > 0 ? sOff - r.j1 : 0;
      if (d < bestD || (d === bestD && best && r.j1 - r.j0 > best.j1 - best.j0)) {
        best = r;
        bestD = d;
      }
    }
    return best;
  };
  const iA = Math.round((0.3 * L) / step);
  const iB = Math.round((0.7 * L) / step);
  const seedList: number[] = [];
  let seedCols = 0;
  for (let i = iA; i <= iB; i++) {
    const r = pickRun(columnRuns(seedFg, i * nS, nS, gap), minSeedWidth);
    if (!r) continue;
    seedCols++;
    for (let j = r.j0; j <= r.j1; j++) if (seedFg[i * nS + j]) seedList.push(i * nS + j);
  }
  if (seedCols < 0.3 * (iB - iA + 1) || seedList.length < 50) return { ok: false, reason: 'low-contrast' };
  const lab = [f.L, f.A, f.B] as const;
  const skinFloors = [8, 3, 3];
  let skin = fitModel(lab, Int32Array.from(seedList), skinFloors, 1);
  const seedSample = thin(Int32Array.from(seedList), 12_000);
  const seedD = new Float32Array(seedSample.length);
  seedSample.forEach((k, i) => (seedD[i] = dBg[k]!));
  const contrast = median(seedD) / tFg;
  if (contrast < 1.8) return { ok: false, reason: 'low-contrast' };
  // Schwelle an den Kontrast des Schafts anpassen: Grenze bei etwa 30 % des Abstands Haut ↔ Hintergrund. Schwacher
  // „Vordergrund“ (JPEG-Farbsäume neben einem bunten Zollstock, Rauschen dunkler Untergründe) fällt so heraus.
  const tStrong = Math.max(tFg, Math.min(0.3 * median(seedD), 8 * tFg));
  if (tStrong > tFg) for (let k = 0; k < N; k++) if (fg[k] && dBg[k]! <= tStrong) fg[k] = 0;

  // 3) Zollstock-Zeilen: Abstände zur Linie A–B, in denen entlang der Länge überwiegend nicht-hautähnlicher Vordergrund liegt
  const T_SKIN = 4.5;
  const T_SKIN_WIDE = 9;
  const dS = new Float32Array(N);
  const computeSkin = () => {
    for (let k = 0; k < N; k++) dS[k] = fg[k] ? modelDistance(skin, f.L[k]!, f.A[k]!, f.B[k]!) : Infinity;
  };
  computeSkin();
  const BIN = 0.5;
  const RANGE = 40;
  const nBins = Math.round((2 * RANGE) / BIN) + 1;
  const findRulerStrip = (): [number, number] => {
    const tot = new Float32Array(nBins);
    const hit = new Float32Array(nBins);
    for (let k = 0; k < N; k++) {
      if (!f.valid[k]) continue;
      const t = tOf(k);
      if (t < 0.1 * L || t > 0.9 * L) continue;
      const b = Math.round((dmm[k]! + RANGE) / BIN);
      if (b < 0 || b >= nBins) continue;
      tot[b] = tot[b]! + 1;
      if (fg[k] && dS[k]! > T_SKIN) hit[b] = hit[b]! + 1;
    }
    const ruler = (b: number) => tot[b]! > 20 && hit[b]! / tot[b]! >= 0.45;
    const zero = Math.round(RANGE / BIN);
    const half = Math.round(bandZone / BIN);
    let lo = zero - half;
    let hi = zero + half;
    while (lo > 0 && ruler(lo - 1)) lo--;
    while (hi < nBins - 1 && ruler(hi + 1)) hi++;
    return [lo * BIN - RANGE, hi * BIN - RANGE];
  };
  let [zLo, zHi] = findRulerStrip();
  // Hautmodell ohne Zollstock-Anteile neu schätzen
  const cleanSeed = Int32Array.from(seedList.filter((k) => dmm[k]! < zLo - 1 || dmm[k]! > zHi + 1));
  if (cleanSeed.length >= 50) {
    skin = fitModel(lab, cleanSeed, skinFloors, 1);
    computeSkin();
    [zLo, zHi] = findRulerStrip();
  }
  // Zone mit 1 mm Rand (Mischpixel an den Kanten des Zollstocks)
  const inZone = (k: number) => dmm[k]! >= zLo - 1 && dmm[k]! <= zHi + 1;
  /** In erkannten Zollstock-Zeilen außerhalb des Bands (ohne Rand – dort kann schon Haut liegen)? */
  const inRulerRows = (k: number) => Math.abs(dmm[k]!) > bandZone && dmm[k]! >= zLo && dmm[k]! <= zHi;

  // 4) Kandidaten: außerhalb der Zollstock-Zone jeder Vordergrund, darin nur, was eher Haut als Zollstock ist
  const cand = new Uint8Array(N);
  /**
   * `strict`: in der Zone nur hautähnlich (erster Durchgang). Mit Zollstock-Modell: näher an Haut als am Zollstock.
   * `wide`: Zollstock hebt sich nicht vom Untergrund ab (kein Vordergrund dort) – auch abweichende Hauttöne (Eichel).
   */
  const setCandidates = (ruler: Component[] | 'strict' | 'wide') => {
    for (let k = 0; k < N; k++) {
      if (!fg[k]) cand[k] = 0;
      else if (!inZone(k)) cand[k] = 1;
      // strict: nur hautähnlich; wide: auch abweichende Hauttöne; Zollstock-Modell: näher an Haut als am Zollstock
      else if (ruler === 'strict') cand[k] = dS[k]! < T_SKIN ? 1 : 0;
      else if (ruler === 'wide') cand[k] = dS[k]! < T_SKIN_WIDE ? 1 : 0;
      else cand[k] = dS[k]! < T_SKIN_WIDE && dS[k]! < modelDistance(ruler, f.L[k]!, f.A[k]!, f.B[k]!) ? 1 : 0;
    }
  };

  // 5) Querschnitt für Querschnitt verfolgen
  const lo = new Float32Array(nT);
  const hi = new Float32Array(nT);
  const trackAll = (): { iFirst: number; iEnd: number } | null => {
    lo.fill(NaN);
    hi.fill(NaN);
    const i0 = Math.round((0.5 * L) / step);
    let start: Run | undefined;
    let iStart = i0;
    for (let d = 0; d <= iB - i0 && !start; d++) {
      for (const i of d === 0 ? [i0] : [i0 - d, i0 + d]) {
        const r = pickRun(columnRuns(cand, i * nS, nS, gap), minSeedWidth);
        if (r) {
          start = r;
          iStart = i;
          break;
        }
      }
    }
    if (!start) return null;
    lo[iStart] = start.j0 - 0.5;
    hi[iStart] = start.j1 + 0.5;
    // Weitere Abschnitte nur, wenn sie den vorigen Querschnitt deutlich überlappen (dünne Streifen an Kanten, z. B.
    // Mischpixel am Zollstockrand, verbinden sonst Hintergrund mit dem Umriss)
    const minKeep = 3 / stepMm;
    const track = (dirn: 1 | -1, grow: number): number => {
      let pLo = lo[iStart]!;
      let pHi = hi[iStart]!;
      let i = iStart + dirn;
      for (; i >= 0 && i < nT; i += dirn) {
        const near = columnRuns(cand, i * nS, nS, gap).filter((r) => r.j1 + 0.5 >= pLo - 1 && r.j0 - 0.5 <= pHi + 1);
        if (near.length === 0) break;
        const overlap = (r: Run) => Math.min(r.j1 + 0.5, pHi) - Math.max(r.j0 - 0.5, pLo);
        const best = near.reduce((a, b) => (overlap(b) > overlap(a) ? b : a));
        const runs = near.filter((r) => r === best || overlap(r) >= minKeep);
        const cLo = Math.max(Math.min(...runs.map((r) => r.j0 - 0.5)), pLo - grow);
        const cHi = Math.min(Math.max(...runs.map((r) => r.j1 + 0.5)), pHi + grow);
        if (cHi - cLo < 1) break;
        lo[i] = cLo;
        hi[i] = cHi;
        pLo = cLo;
        pHi = cHi;
      }
      return i - dirn;
    };
    const iEnd = track(1, P.growTip);
    const iFirst = track(-1, P.growBase);
    return { iEnd, iFirst };
  };

  setCandidates('strict');
  let tracked = trackAll();
  if (!tracked) return { ok: false, reason: 'low-contrast' };
  // Zweiter Durchgang: Farbmodell des Zollstocks aus seinen Zeilen außerhalb des Bands und aus dem Band hinter dem
  // Ende des Umrisses. Damit bleiben im Band auch Eichelpixel, die vom Schaft abweichen, im Umriss.
  const tAfter = (tracked.iEnd + 0.5) * step + 3 / g.mmPerPx;
  const rulerList: number[] = [];
  for (let k = 0; k < N; k++) {
    if (!fg[k] || !inZone(k) || dS[k]! < T_SKIN) continue;
    if (inRulerRows(k) || (Math.abs(dmm[k]!) <= P.bandHalfMm && tOf(k) > tAfter)) rulerList.push(k);
  }
  setCandidates(rulerList.length >= 80 ? fitModel(lab, Int32Array.from(rulerList), [4, 2, 2], 2) : 'wide');
  tracked = trackAll() ?? tracked;
  const { iFirst, iEnd } = tracked;
  if (iEnd >= nT - 1) return { ok: false, reason: 'no-end' };

  // Glätten (gleitender Median über 5 Spalten) – entfernt einzelne Ausreißer an den Rändern
  const smooth = (arr: Float32Array) => {
    const out = Float32Array.from(arr);
    for (let i = iFirst + 2; i <= iEnd - 2; i++) {
      const w = [arr[i - 2]!, arr[i - 1]!, arr[i]!, arr[i + 1]!, arr[i + 2]!].sort((a, b) => a - b);
      out[i] = w[2]!;
    }
    return out;
  };
  const sLo = smooth(lo);
  const sHi = smooth(hi);

  // 6) Plausibilität
  let touching = 0;
  const widths: number[] = [];
  for (let i = iFirst; i <= iEnd; i++) {
    if (sLo[i]! <= 0.5 || sHi[i]! >= nS - 1.5) touching++;
    const t = i * step;
    if (t >= 0.2 * L && t <= 0.8 * L) widths.push((sHi[i]! - sLo[i]!) * stepMm);
  }
  const cols = iEnd - iFirst + 1;
  if (touching > 0.1 * cols) return { ok: false, reason: 'leak' };
  const startPx = Math.max(0, (iFirst - 0.5) * step);
  const endPx = (iEnd + 0.5) * step;
  if (startPx > 0.2 * L) return { ok: false, reason: 'base-not-found' };
  widths.sort((a, b) => a - b);
  const widthMm = widths.length > 0 ? widths[widths.length >> 1]! : 0;
  if (widthMm < P.minWidthMm || endPx < 0.5 * L) return { ok: false, reason: 'too-small' };
  if (widthMm > P.maxWidthMm) return { ok: false, reason: 'too-large' };

  // Grenzen in Pixel quer zur Achse
  const loPx = new Float32Array(nT).fill(NaN);
  const hiPx = new Float32Array(nT).fill(NaN);
  for (let i = iFirst; i <= iEnd; i++) {
    loPx[i] = (sLo[i]! - sOff) * step;
    hiPx[i] = (sHi[i]! - sOff) * step;
  }
  const shape: SilhouetteShape = { geometry: g, stepPx: step, lo: loPx, hi: hiPx, startPx, endPx };
  if (rulerHidden(shape)) return { ok: false, reason: 'ruler-hidden' };
  return {
    ok: true,
    shape,
    stats: { endOffsetMm: (endPx - L) * g.mmPerPx, lengthMm: (endPx - startPx) * g.mmPerPx, widthMm, contrast },
  };
}

/** Liegt (t, s) im Umriss? Grenzen zwischen zwei Rasterspalten linear interpoliert. */
export function shapeContains(shape: SilhouetteShape, t: number, s: number): boolean {
  if (t < shape.startPx || t > shape.endPx) return false;
  const fi = t / shape.stepPx;
  const i0 = Math.floor(fi);
  const i1 = i0 + 1;
  const l0 = shape.lo[i0];
  const l1 = shape.lo[i1];
  const ok0 = l0 !== undefined && !Number.isNaN(l0);
  const ok1 = l1 !== undefined && !Number.isNaN(l1);
  let lo: number;
  let hi: number;
  if (ok0 && ok1) {
    const w = fi - i0;
    lo = l0 * (1 - w) + l1 * w;
    hi = shape.hi[i0]! * (1 - w) + shape.hi[i1]! * w;
  } else if (ok0) {
    lo = l0;
    hi = shape.hi[i0]!;
  } else if (ok1) {
    lo = l1;
    hi = shape.hi[i1]!;
  } else return false;
  return s >= lo && s <= hi;
}

/** Verdeckt der Umriss das Band beidseits der Linie A–B über weite Strecken? (dann wäre der Maßstab nicht prüfbar) */
function rulerHidden(shape: SilhouetteShape): boolean {
  const g = shape.geometry;
  const { origin, dir, nrm, halfPx } = g.band;
  let total = 0;
  let covered = 0;
  for (let t = 0.1 * g.lengthPx; t <= 0.9 * g.lengthPx; t += shape.stepPx * 4) {
    const cx = g.base.x + g.u.x * t;
    const cy = g.base.y + g.u.y * t;
    // Punkt auf der Linie A–B auf Höhe dieser Achsenposition
    const a = (cx - origin.x) * dir.x + (cy - origin.y) * dir.y;
    for (const d of [-0.6 * halfPx, 0.6 * halfPx]) {
      const x = origin.x + dir.x * a + nrm.x * d;
      const y = origin.y + dir.y * a + nrm.y * d;
      const dx = x - g.base.x;
      const dy = y - g.base.y;
      total++;
      if (shapeContains(shape, dx * g.u.x + dy * g.u.y, dx * g.n.x + dy * g.n.y)) covered++;
    }
  }
  return total > 0 && covered / total > 0.85;
}

// -------------------------------------------------------------------------------------- Umrissbild erzeugen --

/** Begrenzungsrechteck (ganzzahlig, im Bild) einer Punktmenge. */
function bbox(points: ImagePoint[], w: number, h: number): { x0: number; y0: number; x1: number; y1: number } {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return {
    x0: Math.max(0, Math.floor(Math.min(...xs)) - 1),
    y0: Math.max(0, Math.floor(Math.min(...ys)) - 1),
    x1: Math.min(w - 1, Math.ceil(Math.max(...xs)) + 1),
    y1: Math.min(h - 1, Math.ceil(Math.max(...ys)) + 1),
  };
}

function corridorCorners(g: SilhouetteGeometry): ImagePoint[] {
  const T = g.lengthPx + g.extendPx;
  return [
    [0, -g.halfPx],
    [0, g.halfPx],
    [T, -g.halfPx],
    [T, g.halfPx],
  ].map(([t, s]) => ({ x: g.base.x + g.u.x * t! + g.n.x * s!, y: g.base.y + g.u.y * t! + g.n.y * s! }));
}

function bandCorners(g: SilhouetteGeometry): ImagePoint[] {
  const { origin, dir, nrm, halfPx, from, to } = g.band;
  return [
    [from, -halfPx],
    [from, halfPx],
    [to, -halfPx],
    [to, halfPx],
  ].map(([a, d]) => ({ x: origin.x + dir.x * a! + nrm.x * d!, y: origin.y + dir.y * a! + nrm.y * d! }));
}

/**
 * Umrissbild als Palettenindizes (zeilenweise, 0/1/2), gleiche Größe wie das Foto. Umriss hat Vorrang; im Band wird
 * das Foto adaptiv binarisiert (lokaler Mittelwert, Bradley-Verfahren): dunkler als 88 % des Umgebungsmittels und
 * mindestens 8 Stufen dunkler → schwarz, sonst weiß. Alles andere bleibt weiß.
 */
export function renderSilhouette(img: RgbaImage, shape: SilhouetteShape): Uint8Array {
  const g = shape.geometry;
  const W = img.width;
  const H = img.height;
  const out = new Uint8Array(W * H);
  // Band binarisieren (Integralbild der Helligkeit über das Begrenzungsrechteck des Bands)
  const bb = bbox(bandCorners(g), W, H);
  if (bb.x1 >= bb.x0 && bb.y1 >= bb.y0) {
    const bw = bb.x1 - bb.x0 + 1;
    const bh = bb.y1 - bb.y0 + 1;
    const integ = new Float64Array((bw + 1) * (bh + 1));
    for (let y = 0; y < bh; y++) {
      let row = 0;
      for (let x = 0; x < bw; x++) {
        const p = ((bb.y0 + y) * W + bb.x0 + x) * 4;
        row += 0.299 * img.data[p]! + 0.587 * img.data[p + 1]! + 0.114 * img.data[p + 2]!;
        integ[(y + 1) * (bw + 1) + x + 1] = integ[y * (bw + 1) + x + 1]! + row;
      }
    }
    const r = Math.max(2, Math.round(2.5 / g.mmPerPx));
    for (let y = bb.y0; y <= bb.y1; y++) {
      for (let x = bb.x0; x <= bb.x1; x++) {
        if (!inBand(g, x + 0.5, y + 0.5)) continue;
        const ax0 = Math.max(0, x - bb.x0 - r);
        const ay0 = Math.max(0, y - bb.y0 - r);
        const ax1 = Math.min(bw - 1, x - bb.x0 + r);
        const ay1 = Math.min(bh - 1, y - bb.y0 + r);
        const sum = integ[(ay1 + 1) * (bw + 1) + ax1 + 1]! - integ[ay0 * (bw + 1) + ax1 + 1]! - integ[(ay1 + 1) * (bw + 1) + ax0]! + integ[ay0 * (bw + 1) + ax0]!;
        const mean = sum / ((ax1 - ax0 + 1) * (ay1 - ay0 + 1));
        const p = (y * W + x) * 4;
        const v = 0.299 * img.data[p]! + 0.587 * img.data[p + 1]! + 0.114 * img.data[p + 2]!;
        if (v < mean * 0.88 && mean - v > 8) out[y * W + x] = PAL_BLACK;
      }
    }
  }
  // Umriss (Vorrang vor dem Band)
  const cb = bbox(corridorCorners(g), W, H);
  for (let y = cb.y0; y <= cb.y1; y++) {
    for (let x = cb.x0; x <= cb.x1; x++) {
      const dx = x + 0.5 - g.base.x;
      const dy = y + 0.5 - g.base.y;
      if (shapeContains(shape, dx * g.u.x + dy * g.u.y, dx * g.n.x + dy * g.n.y)) out[y * W + x] = PAL_SHAPE;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------- Prüfung auf Seite der Moderation --

export type SilhouetteRejection =
  /** Bildgröße passt nicht zur Messung. */
  | 'size'
  /** Messung erlaubt keine Umriss-Prüfung. */
  | 'geometry'
  /** Pixel außerhalb der Palette. */
  | 'palette'
  /** Umrissfarbe außerhalb des Korridors. */
  | 'shape-outside'
  /** Schwarz außerhalb des Zollstock-Bands. */
  | 'black-outside'
  /** Kein bzw. zu kleiner Umriss. */
  | 'empty'
  /** Umriss besteht aus mehreren Teilen (z. B. gerastertes Bild). */
  | 'fragmented'
  /** Umriss hat Löcher. */
  | 'holes'
  /** Rand zu lang im Verhältnis zur Fläche (Muster statt Umriss). */
  | 'ragged'
  /**
   * Querschnitte senkrecht zur Achse zeigen mehrere Abschnitte: Ein echter Umriss ist je Querschnitt genau ein
   * Abschnitt (nur Ober- und Unterkante entlang der Achse – damit lässt sich kein Bild verstecken).
   */
  | 'cross-sections';

export interface SilhouetteInspection {
  /** Fläche des Umrisses (Pixel). */
  shapePx: number;
  /** Ende des Umrisses relativ zur markierten Spitze (mm, entlang der Achse). */
  endOffsetMm: number;
}

/** Grenzwerte der Prüfung (großzügig für echte Umrisse, streng gegen Raster- und Fotomuster). */
export const INSPECTION_LIMITS = {
  /** Toleranz der Lage (px) gegen Rundungsunterschiede. */
  tolPx: 2,
  /** Mindestfläche (mm²). */
  minAreaMm2: 150,
  /** Anteil der größten Teilfläche am Umriss. */
  minMainComponent: 0.98,
  /** Höchstens so viele Lochpixel (Anteil der Fläche, mindestens 4 Pixel). */
  maxHoleShare: 0.001,
  /** Randpixel je Flächenpixel. */
  maxBoundaryRatio: 0.3,
  /** Anteil der Querschnitte mit mehr als einem Abschnitt (Rundungsrauschen; Lücken bis 2 px zählen nicht). */
  maxSplitSections: 0.02,
} as const;

/**
 * Prüft ein empfangenes Umrissbild (Palettenindizes) gegen die Messung: nur Palettenfarben, Umriss nur im Korridor,
 * Schwarz nur im Band, eine zusammenhängende, lochfreie Fläche mit glattem Rand. Erst danach darf es angezeigt werden.
 */
export function inspectSilhouette(
  indices: Uint8Array,
  width: number,
  height: number,
  m: Pick<PhotoMeasurement, 'kind' | 'scale' | 'points' | 'image'>,
): { ok: true; info: SilhouetteInspection } | { ok: false; reason: SilhouetteRejection } {
  if (width !== m.image.width || height !== m.image.height || indices.length !== width * height) return { ok: false, reason: 'size' };
  const g = silhouetteGeometry(m);
  if (!g) return { ok: false, reason: 'geometry' };
  const tol = INSPECTION_LIMITS.tolPx;
  let area = 0;
  let maxT = -Infinity;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const v = indices[y * width + x]!;
      if (v === PAL_WHITE) continue;
      if (v > PAL_BLACK) return { ok: false, reason: 'palette' };
      const cx = x + 0.5;
      const cy = y + 0.5;
      if (v === PAL_BLACK) {
        if (!inBand(g, cx, cy, tol)) return { ok: false, reason: 'black-outside' };
        continue;
      }
      if (!inCorridor(g, cx, cy, tol)) return { ok: false, reason: 'shape-outside' };
      area++;
      maxT = Math.max(maxT, (cx - g.base.x) * g.u.x + (cy - g.base.y) * g.u.y);
    }
  }
  if (area * g.mmPerPx * g.mmPerPx < INSPECTION_LIMITS.minAreaMm2) return { ok: false, reason: 'empty' };

  // Zusammenhang (4er-Nachbarschaft) und Randlänge
  const W = width;
  const H = height;
  const isShape = (p: number) => indices[p] === PAL_SHAPE;
  const seen = new Uint8Array(W * H);
  const stack = new Int32Array(W * H);
  let largest = 0;
  let boundary = 0;
  for (let p0 = 0; p0 < W * H; p0++) {
    if (!isShape(p0) || seen[p0]) continue;
    let size = 0;
    let top = 0;
    stack[top++] = p0;
    seen[p0] = 1;
    while (top > 0) {
      const p = stack[--top]!;
      size++;
      const x = p % W;
      const y = (p - x) / W;
      let edge = false;
      for (const [nx, ny] of [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ] as const) {
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) {
          edge = true;
          continue;
        }
        const q = ny * W + nx;
        if (!isShape(q)) {
          edge = true;
          continue;
        }
        if (!seen[q]) {
          seen[q] = 1;
          stack[top++] = q;
        }
      }
      if (edge) boundary++;
    }
    largest = Math.max(largest, size);
  }
  if (largest < INSPECTION_LIMITS.minMainComponent * area) return { ok: false, reason: 'fragmented' };
  if (boundary > INSPECTION_LIMITS.maxBoundaryRatio * area) return { ok: false, reason: 'ragged' };

  // Löcher: Nicht-Umriss-Pixel, die vom Bildrand aus nicht erreichbar sind
  const outside = new Uint8Array(W * H);
  let top = 0;
  const push = (p: number) => {
    if (!outside[p] && !isShape(p)) {
      outside[p] = 1;
      stack[top++] = p;
    }
  };
  for (let x = 0; x < W; x++) {
    push(x);
    push((H - 1) * W + x);
  }
  for (let y = 0; y < H; y++) {
    push(y * W);
    push(y * W + W - 1);
  }
  while (top > 0) {
    const p = stack[--top]!;
    const x = p % W;
    if (x > 0) push(p - 1);
    if (x < W - 1) push(p + 1);
    if (p >= W) push(p - W);
    if (p < (H - 1) * W) push(p + W);
  }
  let holes = 0;
  for (let p = 0; p < W * H; p++) if (!outside[p] && !isShape(p)) holes++;
  if (holes > Math.max(4, INSPECTION_LIMITS.maxHoleShare * area)) return { ok: false, reason: 'holes' };

  // Querschnitte entlang der Achse (1-px-Raster, nächster Pixel): je Querschnitt höchstens ein Abschnitt
  let sections = 0;
  let split = 0;
  for (let t = 0; t <= g.lengthPx + g.extendPx; t += 1) {
    let runs = 0;
    let lastHit = -Infinity;
    for (let j = 0, s = -g.halfPx - tol; s <= g.halfPx + tol; s += 1, j++) {
      const x = Math.floor(g.base.x + g.u.x * t + g.n.x * s);
      const y = Math.floor(g.base.y + g.u.y * t + g.n.y * s);
      if (x < 0 || y < 0 || x >= W || y >= H || !isShape(y * W + x)) continue;
      if (j - lastHit > 3) runs++;
      lastHit = j;
    }
    if (runs > 0) sections++;
    if (runs > 1) split++;
  }
  if (split > Math.max(2, INSPECTION_LIMITS.maxSplitSections * sections)) return { ok: false, reason: 'cross-sections' };

  return { ok: true, info: { shapePx: area, endOffsetMm: (maxT - g.lengthPx) * g.mmPerPx } };
}
