/**
 * Synthetische, aber realistische Testbilder für die Umriss-Prüfung (keine echten Fotos): Seitenansicht eines
 * hautfarbenen Schafts mit Eichel, Zollstock oben bzw. unten anliegend (Nullpunkt am Ansatz), Körper in gleicher
 * Hautfarbe hinter dem Ansatz, optional Hodensack, weicher Schatten, Helligkeitsverlauf, Rauschen, Drehung und eine
 * JPEG-ähnliche Kompression (8×8-DCT, Quantisierung, Farbunterabtastung 4:2:0).
 *
 * Szenenkoordinaten in mm: Ursprung am Ansatz (Nullpunkt des Zollstocks) auf der Schaftachse, x entlang des Schafts,
 * y nach unten. Wahre Spitze bei (len, 0).
 */
import type { PhotoMeasurement } from '@/domain/verification/types';
import type { RgbaImage } from '@/domain/verification/silhouette';

export type Rgb = readonly [number, number, number];

export const SKIN = {
  light: { shaft: [214, 166, 140], glans: [214, 128, 128], body: [226, 182, 158] },
  medium: { shaft: [176, 124, 94], glans: [170, 96, 92], body: [190, 140, 110] },
  dark: { shaft: [104, 70, 52], glans: [112, 58, 60], body: [116, 80, 60] },
} as const satisfies Record<string, { shaft: Rgb; glans: Rgb; body: Rgb }>;

export const BACKGROUNDS = {
  white: [236, 236, 232],
  blue: [52, 88, 150],
  green: [70, 120, 84],
  darkgrey: [42, 44, 48],
  beige: [205, 170, 140],
  /** Wie der mittlere Hautton – darf nicht als Umriss durchgehen. */
  skintone: [178, 126, 96],
} as const satisfies Record<string, Rgb>;

export const RULERS = { white: [244, 241, 230], yellow: [240, 196, 46] } as const satisfies Record<string, Rgb>;

export interface Scene {
  /** Pixel je mm. */
  ppm: number;
  width: number;
  height: number;
  /** Drehung der Szene im Bild (Grad). */
  rotationDeg: number;
  /** Lage des Ansatzes im Bild (Anteil der Bildgröße). */
  origin: [number, number];
  skin: keyof typeof SKIN;
  background: keyof typeof BACKGROUNDS;
  ruler: keyof typeof RULERS;
  /** Zollstock oberhalb oder unterhalb des Schafts; Teilstriche an der dem Schaft zugewandten oder abgewandten Kante. */
  rulerSide: 'above' | 'below';
  tickEdge: 'near' | 'far';
  /** Länge bis zur Spitze und Durchmesser (mm). */
  len: number;
  diameter: number;
  glansLen: number;
  /** Körper hinter dem Ansatz: Abstand der Körperoberfläche vor dem Nullpunkt (mm, > 0 = Körper ragt über den Schnitt). */
  bodyOffset: number;
  scrotum: boolean;
  shadow: boolean;
  /** Helligkeitsverlauf über das Bild (Faktoren ±). */
  gradient: [number, number];
  noise: number;
  /** JPEG-Qualität 1–100 (0 = ohne). */
  jpegQuality: number;
  blur: boolean;
  /** Fehler beim Antippen der Spitze entlang der Achse (mm; > 0 = zu weit). */
  tipError: number;
  seed: number;
}

export const BASE_SCENE: Scene = {
  ppm: 4,
  width: 1280,
  height: 720,
  rotationDeg: 0,
  origin: [0.22, 0.5],
  skin: 'medium',
  background: 'blue',
  ruler: 'white',
  rulerSide: 'above',
  tickEdge: 'near',
  len: 145,
  diameter: 36,
  glansLen: 30,
  bodyOffset: 4,
  scrotum: false,
  shadow: true,
  gradient: [0.18, -0.12],
  noise: 3,
  jpegQuality: 82,
  blur: true,
  tipError: 0,
  seed: 1,
};

/** Kleiner deterministischer Zufallsgenerator (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gauss(r: () => number): number {
  const u = Math.max(1e-9, r());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
/** Deckung aus vorzeichenbehaftetem Abstand (mm) mit 1 px Kantenglättung. */
const cover = (sdMm: number, ppm: number) => clamp(0.5 - sdMm * ppm, 0, 1);

export interface SyntheticPhoto {
  image: RgbaImage;
  measurement: PhotoMeasurement;
  /** Wahre Spitze (Bildpixel) und wahre Länge entlang der Achse (mm, vom Ansatz). */
  trueTip: { x: number; y: number };
  /** Bildpixel ↔ Szene: Szene (mm) → Bild (px). */
  toImage: (x: number, y: number) => { x: number; y: number };
  /** Bild (px) → Szene (mm). */
  toScene: (x: number, y: number) => { x: number; y: number };
  rulerY: { top: number; bottom: number; tick: number };
}

/** Erzeugt Bild und passende Messung (Marken bei 0 und 100 mm an der Teilstrich-Kante, Ansatz = Nullpunkt). */
export function syntheticPhoto(over: Partial<Scene> = {}): SyntheticPhoto {
  const sc: Scene = { ...BASE_SCENE, ...over };
  const { ppm, width: W, height: H } = sc;
  const rad = (sc.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const ox = sc.origin[0] * W;
  const oy = sc.origin[1] * H;
  const toImage = (x: number, y: number) => ({ x: ox + (x * cos - y * sin) * ppm, y: oy + (x * sin + y * cos) * ppm });
  const toScene = (px: number, py: number) => {
    const dx = (px - ox) / ppm;
    const dy = (py - oy) / ppm;
    return { x: dx * cos + dy * sin, y: -dx * sin + dy * cos };
  };
  const r = sc.diameter / 2;
  const rulerW = 17;
  const gapMm = 0.3;
  const rulerTop = sc.rulerSide === 'above' ? -r - gapMm - rulerW : r + gapMm;
  const rulerBottom = rulerTop + rulerW;
  const nearEdge = sc.rulerSide === 'above' ? rulerBottom : rulerTop;
  const farEdge = sc.rulerSide === 'above' ? rulerTop : rulerBottom;
  const tickY = sc.tickEdge === 'near' ? nearEdge : farEdge;
  const tickDir = tickY === rulerTop ? 1 : -1; // Teilstriche zeigen in den Zollstock hinein
  const rulerEnd = sc.len + 90;
  const skin = SKIN[sc.skin];
  const bg = BACKGROUNDS[sc.background];
  const rulerCol = RULERS[sc.ruler];
  const rand = rng(sc.seed);
  const glansStart = sc.len - sc.glansLen;
  const glansR = r * 1.06;

  const data = new Uint8ClampedArray(W * H * 4);
  const col = new Float64Array(3);
  const mix = (c: Rgb, a: number, k = 1) => {
    if (a <= 0) return;
    for (let i = 0; i < 3; i++) col[i] = col[i]! * (1 - a) + c[i]! * k * a;
  };

  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const dx = (px + 0.5 - ox) / ppm;
      const dy = (py + 0.5 - oy) / ppm;
      const x = dx * cos + dy * sin;
      const y = -dx * sin + dy * cos;
      // Hintergrund mit Verlauf und leichten Falten
      const light = 1 + sc.gradient[0] * (px / W - 0.5) + sc.gradient[1] * (py / H - 0.5);
      const fold = 1 + 0.035 * Math.sin(px * 0.013 + py * 0.004) * Math.sin(py * 0.009);
      for (let i = 0; i < 3; i++) col[i] = bg[i]! * light * fold;
      // Weicher Schatten unter dem Schaft (nur auf dem Hintergrund)
      if (sc.shadow) {
        const sy = y - (r + 7);
        const sx = x < 0 ? -x : x > sc.len ? x - sc.len : 0;
        const dd = Math.hypot(sx, Math.max(0, Math.abs(sy) - 4));
        const k = 1 - 0.38 * Math.exp(-(dd * dd) / (2 * 9 * 9));
        for (let i = 0; i < 3; i++) col[i] = col[i]! * k;
      }
      // Körper hinter dem Ansatz (gleiche Hautfarbe, leicht gekrümmte Oberfläche)
      const bodyX = sc.bodyOffset - 0.0018 * y * y;
      mix(skin.body, cover(x - bodyX, ppm), light * (0.95 - 0.12 * clamp(y / 80, -1, 1)));
      // Hodensack (optional): Ellipse unter dem Ansatz
      if (sc.scrotum) {
        const ex = (x - 10) / 19;
        const ey = (y - (r + 20)) / 24;
        const sd = (Math.hypot(ex, ey) - 1) * 19;
        mix(skin.body, cover(sd, ppm), light * 0.85);
      }
      // Schaft mit zylindrischer Schattierung (oben hell, unten dunkel)
      const shade = (yy: number, rr: number) => 1.08 - 0.42 * ((clamp(yy / rr, -1, 1) + 1) / 2) ** 2;
      const sdShaft = Math.max(Math.abs(y) - r, -10 - x, x - (glansStart + 2));
      mix(skin.shaft, cover(sdShaft, ppm), light * shade(y, r));
      // Eichel: Viertel-Ellipse vom Kranz bis zur Spitze, etwas breiter als der Schaft
      if (x > glansStart - 3) {
        const ex = Math.max(0, x - glansStart) / sc.glansLen;
        const ey = y / glansR;
        const sd = (Math.hypot(ex, ey) - 1) * Math.min(sc.glansLen, glansR);
        mix(skin.glans, cover(sd, ppm), light * shade(y, glansR));
      }
      // Zollstock mit Teilstrichen (1 mm / 5 mm / 10 mm) und Ziffernblöcken
      const sdRuler = Math.max(rulerTop - y, y - rulerBottom, -2 - x, x - rulerEnd);
      const rc = cover(sdRuler, ppm);
      if (rc > 0) {
        mix(rulerCol, rc, light);
        const mm = Math.round(x);
        if (mm >= 0 && mm <= rulerEnd) {
          const tickLen = mm % 10 === 0 ? 6 : mm % 5 === 0 ? 4 : 2.5;
          const sdTick = Math.max(Math.abs(x - mm) - 0.18, tickDir > 0 ? y - (tickY + tickLen) : tickY - tickLen - y, tickDir > 0 ? tickY - y : y - tickY);
          mix([20, 20, 20], cover(sdTick, ppm) * rc, light);
        }
        // „Ziffern“ in der Mitte des Zollstocks bei jeder vollen 10 mm
        const cm = Math.round((x - 3) / 10) * 10 + 3;
        const mid = (rulerTop + rulerBottom) / 2;
        const sdDigit = Math.max(Math.abs(x - cm) - 1.6, Math.abs(y - mid) - 2.6);
        if (cm > 3) mix([25, 25, 25], cover(sdDigit, ppm) * rc, light);
      }
      const o = (py * W + px) * 4;
      data[o] = col[0]!;
      data[o + 1] = col[1]!;
      data[o + 2] = col[2]!;
      data[o + 3] = 255;
    }
  }
  if (sc.blur) boxBlur(data, W, H);
  if (sc.noise > 0) for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c++) data[i + c] = data[i + c]! + gauss(rand) * sc.noise;
  if (sc.jpegQuality > 0) jpegLike(data, W, H, sc.jpegQuality);

  const p = (x: number, y: number) => toImage(x, y);
  const tip = toImage(sc.len, 0);
  const measurement: PhotoMeasurement = {
    kind: 'penisLength',
    valueMm: Math.round(sc.len + sc.tipError),
    scale: { a: p(0, tickY), b: p(100, tickY), distanceMm: 100 },
    points: [p(0, tickY), toImage(sc.len + sc.tipError, 0)],
    image: { width: W, height: H },
    liveCapture: true,
    capturedAt: '2026-12-10T10:00:00.000Z',
    warnings: [],
  };
  return { image: { width: W, height: H, data }, measurement, trueTip: tip, toImage, toScene, rulerY: { top: rulerTop, bottom: rulerBottom, tick: tickY } };
}

function boxBlur(d: Uint8ClampedArray, W: number, H: number): void {
  const src = Uint8ClampedArray.from(d);
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      for (let c = 0; c < 3; c++) {
        let s = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += src[((y + dy) * W + x + dx) * 4 + c]! * (dx === 0 && dy === 0 ? 4 : dx === 0 || dy === 0 ? 2 : 1);
        d[(y * W + x) * 4 + c] = s / 16;
      }
    }
  }
}

// --- JPEG-ähnliche Kompression (Standard-Quantisierungstabellen, Qualität wie libjpeg) -------------------------------

const Q_LUMA = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99];
const Q_CHROMA = [17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99, 47, 66, 99, 99, 99, 99, 99, 99, ...new Array<number>(32).fill(99)];

const COS = (() => {
  const t = new Float64Array(64);
  for (let x = 0; x < 8; x++) for (let u = 0; u < 8; u++) t[x * 8 + u] = Math.cos(((2 * x + 1) * u * Math.PI) / 16) * (u === 0 ? Math.SQRT1_2 : 1) * 0.5;
  return t;
})();

const blk = new Float64Array(64);
const tmp = new Float64Array(64);
const coef = new Float64Array(64);

function quantBlock(plane: Float64Array, w: number, h: number, bx: number, by: number, q: number[]): void {
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) blk[y * 8 + x] = plane[Math.min(h - 1, by + y) * w + Math.min(w - 1, bx + x)]! - 128;
  for (let y = 0; y < 8; y++) for (let u = 0; u < 8; u++) {
    let s = 0;
    for (let x = 0; x < 8; x++) s += blk[y * 8 + x]! * COS[x * 8 + u]!;
    tmp[y * 8 + u] = s;
  }
  for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) {
    let s = 0;
    for (let y = 0; y < 8; y++) s += tmp[y * 8 + u]! * COS[y * 8 + v]!;
    coef[v * 8 + u] = Math.round(s / q[v * 8 + u]!) * q[v * 8 + u]!;
  }
  for (let v = 0; v < 8; v++) for (let x = 0; x < 8; x++) {
    let s = 0;
    for (let u = 0; u < 8; u++) s += coef[v * 8 + u]! * COS[x * 8 + u]!;
    tmp[v * 8 + x] = s;
  }
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    let s = 0;
    for (let v = 0; v < 8; v++) s += tmp[v * 8 + x]! * COS[y * 8 + v]!;
    if (by + y < h && bx + x < w) plane[(by + y) * w + bx + x] = s + 128;
  }
}

function jpegLike(d: Uint8ClampedArray, W: number, H: number, quality: number): void {
  const scale = quality < 50 ? 5000 / quality : 200 - 2 * quality;
  const qt = (base: number[]) => base.map((v) => clamp(Math.floor((v * scale + 50) / 100), 1, 255));
  const ql = qt(Q_LUMA);
  const qc = qt(Q_CHROMA);
  const Y = new Float64Array(W * H);
  const cw = Math.ceil(W / 2);
  const ch = Math.ceil(H / 2);
  const Cb = new Float64Array(cw * ch);
  const Cr = new Float64Array(cw * ch);
  const cnt = new Float64Array(cw * ch);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4;
    const R = d[o]!;
    const G = d[o + 1]!;
    const B = d[o + 2]!;
    Y[y * W + x] = 0.299 * R + 0.587 * G + 0.114 * B;
    const c = (y >> 1) * cw + (x >> 1);
    Cb[c] = Cb[c]! + 128 - 0.168736 * R - 0.331264 * G + 0.5 * B;
    Cr[c] = Cr[c]! + 128 + 0.5 * R - 0.418688 * G - 0.081312 * B;
    cnt[c] = cnt[c]! + 1;
  }
  for (let i = 0; i < cw * ch; i++) {
    Cb[i] = Cb[i]! / cnt[i]!;
    Cr[i] = Cr[i]! / cnt[i]!;
  }
  for (let by = 0; by < H; by += 8) for (let bx = 0; bx < W; bx += 8) quantBlock(Y, W, H, bx, by, ql);
  for (let by = 0; by < ch; by += 8) for (let bx = 0; bx < cw; bx += 8) {
    quantBlock(Cb, cw, ch, bx, by, qc);
    quantBlock(Cr, cw, ch, bx, by, qc);
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4;
    const c = (y >> 1) * cw + (x >> 1);
    const yy = Y[y * W + x]!;
    const cb = Cb[c]! - 128;
    const cr = Cr[c]! - 128;
    d[o] = yy + 1.402 * cr;
    d[o + 1] = yy - 0.344136 * cb - 0.714136 * cr;
    d[o + 2] = yy + 1.772 * cb;
  }
}
