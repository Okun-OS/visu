/**
 * Synthetische Vorlage für Tests der Vorlagen-Pipeline (ADR-0013). Eigene Geometrie, keine fremden Rechte.
 *
 * Absichtlich „unbequem“: andere Einheit (Meter), beliebige Lage/Drehung im Raum, Eigenkrümmung nach ventral,
 * ovaler Querschnitt, eine Vene als radiale Erhebung, schräger Koronarand mit Überhang und Furche.
 */
import type { Vec3 } from '@/domain/model/math';
import type { TemplateHints, TemplateMesh } from '@/rendering/template/parameterize';

export interface SyntheticTemplate {
  mesh: TemplateMesh & { uvs: Float32Array };
  hints: TemplateHints;
  /** Kennwerte in mm (vor Einheit/Transformation). */
  truth: { length: number; crestDorsal: number; rimRadius: number };
}

const DEG = Math.PI / 180;

export function makeSyntheticTemplate(opts: { rings?: number; segments?: number } = {}): SyntheticTemplate {
  const L = 140; // mm, Bogenlänge der Mittellinie
  const bend = 12 * DEG; // Eigenkrümmung nach ventral
  const rings = opts.rings ?? 280;
  const seg = opts.segments ?? 96;
  const kappa = bend / L;
  const center = (s: number): { p: Vec3; t: Vec3; n: Vec3 } => {
    // Kreisbogen in der x-y-Ebene, Krümmung nach −y (ventral)
    const a = kappa * s;
    return {
      p: [Math.sin(a) / kappa, -(1 - Math.cos(a)) / kappa, 0],
      t: [Math.cos(a), -Math.sin(a), 0],
      n: [Math.sin(a), Math.cos(a), 0], // dorsal (senkrecht zur Tangente)
    };
  };
  const coronaStart = (th: number) => 108 + 12 * (1 - Math.cos(th)) * 0.5; // dorsal 108, ventral 120
  const shaftR = (s: number) => 19 - (1.5 * Math.min(s, 100)) / 100; // 19 → 17,5
  const radius = (s: number, th: number): number => {
    const sc = coronaStart(th);
    let r = shaftR(Math.min(s, sc));
    // Vene: schmale Erhebung, leicht schraubenförmig
    const tv = 0.4 + 0.004 * s;
    const dth = Math.atan2(Math.sin(th - tv), Math.cos(th - tv));
    if (s > 10 && s < 95) r += 0.8 * Math.exp(-((dth / 0.06) ** 2));
    // Furche vor der Korona
    if (s > sc - 6 && s <= sc) r -= 1.5 * Math.sin(((s - (sc - 6)) / 6) * Math.PI * 0.5);
    if (s > sc) {
      const G = L - sc;
      const u = (s - sc) / G;
      const rimR = 20;
      const crest = 0.08;
      if (u <= crest) {
        const k = u / crest;
        r = shaftR(sc) - 1.5 + (rimR - (shaftR(sc) - 1.5)) * (k * k * (3 - 2 * k));
      } else {
        const v = (u - crest) / (1 - crest);
        r = rimR * Math.pow(Math.max(0, 1 - Math.pow(v, 2.2)), 1 / 2.2);
      }
    }
    return r;
  };

  // Beliebige Lage: Drehung um (1, 2, 3) um 70°, Verschiebung, Einheit Meter.
  const axis = (() => {
    const v: Vec3 = [1, 2, 3];
    const l = Math.hypot(...v);
    return [v[0] / l, v[1] / l, v[2] / l] as const;
  })();
  const ang = 70 * DEG;
  const c = Math.cos(ang);
  const sn = Math.sin(ang);
  const rot = (p: Vec3): Vec3 => {
    const [x, y, z] = axis;
    const d = x * p[0] + y * p[1] + z * p[2];
    const cr: Vec3 = [y * p[2] - z * p[1], z * p[0] - x * p[2], x * p[1] - y * p[0]];
    return [p[0] * c + cr[0] * sn + x * d * (1 - c), p[1] * c + cr[1] * sn + y * d * (1 - c), p[2] * c + cr[2] * sn + z * d * (1 - c)];
  };
  const T: Vec3 = [0.3, -0.12, 0.05];
  const place = (p: Vec3): Vec3 => {
    const r = rot(p);
    return [r[0] * 0.001 + T[0], r[1] * 0.001 + T[1], r[2] * 0.001 + T[2]];
  };

  const sMax = L - 0.4;
  const pos: number[] = [];
  const uv: number[] = [];
  for (let j = 0; j <= rings; j++) {
    const s = (j / rings) * sMax;
    const f = center(s);
    const b: Vec3 = [0, 0, 1]; // rechts
    for (let i = 0; i < seg; i++) {
      const th = (i / seg) * Math.PI * 2;
      const r = radius(s, th);
      const w = r * 1.05 * Math.sin(th);
      const u = (r / 1.05) * Math.cos(th);
      const p: Vec3 = [f.p[0] + f.n[0] * u + b[0] * w, f.p[1] + f.n[1] * u + b[1] * w, f.p[2] + f.n[2] * u + b[2] * w];
      pos.push(...place(p));
      uv.push(i / seg, j / rings);
    }
  }
  const apexIndex = pos.length / 3;
  const apex = center(L).p;
  pos.push(...place(apex));
  uv.push(0.5, 1);

  const idx: number[] = [];
  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < seg; i++) {
      const a = j * seg + i;
      const b2 = j * seg + ((i + 1) % seg);
      const c2 = (j + 1) * seg + i;
      const d = (j + 1) * seg + ((i + 1) % seg);
      idx.push(a, c2, b2, b2, c2, d);
    }
  }
  for (let i = 0; i < seg; i++) idx.push(rings * seg + i, apexIndex, rings * seg + ((i + 1) % seg));

  const dorsalDir = rot([0, 1, 0]);
  return {
    mesh: { positions: Float32Array.from(pos), indices: Uint32Array.from(idx), uvs: Float32Array.from(uv) },
    hints: { base: place(center(0).p), tip: place(apex), dorsal: dorsalDir },
    truth: { length: L, crestDorsal: 108 + 0.08 * 32, rimRadius: 20 },
  };
}
