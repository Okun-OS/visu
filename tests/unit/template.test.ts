/**
 * Vorlagen-Pipeline (ADR-0013): Parametrisierung einer fremden Vorlage und maßtreue Verformung.
 */
import { describe, expect, it } from 'vitest';
import { defaultContent } from '@/domain/measurement/defaults';
import { resolveModel } from '@/domain/measurement/resolve';
import type { ProfileContent } from '@/domain/measurement/schema';
import { centerlineFrame, tipPosition } from '@/domain/model/centerline';
import { coronaRimPerimeter, createModelProfile } from '@/domain/model/profile';
import { axialMap, deformTemplate, placeRigidPart } from '@/rendering/template/deform';
import { parameterizeMorph, parameterizeTemplate, segmentsEnvelopePerimeter, sliceByField } from '@/rendering/template/parameterize';
import { makeSyntheticTemplate } from '../fixtures/syntheticTemplate';

const synth = makeSyntheticTemplate();
const param = parameterizeTemplate(synth.mesh, synth.hints);

function profileFor(mutate: (c: ProfileContent) => void = () => {}) {
  const c = structuredClone(defaultContent());
  mutate(c);
  const r = resolveModel(c);
  if (!r.ok) throw new Error(r.reason);
  return createModelProfile(r.model);
}

/** Umfang des verformten Netzes in der Ebene senkrecht zur Modell-Mittellinie an Stelle s. */
function circumferenceAt(positions: Float32Array, indices: Uint32Array, profile: ReturnType<typeof profileFor>, s: number): number {
  const f = centerlineFrame(profile.spec, s);
  const V = positions.length / 3;
  const field = new Float64Array(V);
  for (let v = 0; v < V; v++) {
    const d0 = positions[v * 3]! - f.p[0];
    const d1 = positions[v * 3 + 1]! - f.p[1];
    const d2 = positions[v * 3 + 2]! - f.p[2];
    const along = d0 * f.t[0] + d1 * f.t[1] + d2 * f.t[2];
    // Nur Nachbarschaft der Ebene berücksichtigen (bei Krümmung schneidet die Ebene sonst ggf. ferne Teile).
    const dist = Math.hypot(d0, d1, d2);
    field[v] = dist < 60 ? along : along > 0 ? 1e6 : -1e6;
  }
  const segs = sliceByField(positions, indices, field, [0], () => ({ p: f.p, u: f.u, w: f.w }))[0]!;
  return segmentsEnvelopePerimeter(segs);
}

describe('Vorlage parametrisieren', () => {
  it('findet Länge und dorsalen Koronarand unabhängig von Einheit, Lage und Eigenkrümmung', () => {
    expect(param.length / 0.001).toBeCloseTo(synth.truth.length, -0.5); // ±1,5 mm (Kappe der Spitze)
    expect(Math.abs(param.coronaDorsalS / 0.001 - synth.truth.crestDorsal)).toBeLessThan(1.5);
    // Querschnittsumfang in der Schaftmitte (ovale Ellipse mit Vene): plausibel um 2π·18 mm
    const i = Math.round(param.stations.s.length * 0.4);
    let per = 0;
    const st = param.stations;
    for (let k = 0; k < st.angles; k++) {
      const a = (k / st.angles) * 2 * Math.PI;
      const b = ((k + 1) / st.angles) * 2 * Math.PI;
      const ra = st.rOuter[i * st.angles + k]!;
      const rb = st.rOuter[i * st.angles + ((k + 1) % st.angles)]!;
      per += Math.hypot(rb * Math.sin(b) - ra * Math.sin(a), rb * Math.cos(b) - ra * Math.cos(a));
    }
    expect(per / 0.001).toBeGreaterThan(105);
    expect(per / 0.001).toBeLessThan(120);
  });

  it('Winkel 0 zeigt nach dorsal, positive Winkel nach rechts', () => {
    // Schräge Korona: dorsal näher an der Basis als ventral (synthetisch 108 vs. 120 mm).
    const n = param.rim.s.length;
    const dorsal = param.rim.s[0]! / 0.001;
    const ventral = param.rim.s[n / 2]! / 0.001;
    expect(ventral - dorsal).toBeGreaterThan(8);
    // Vene rechts-dorsal (θ ≈ 0,4 … 0,8): dort im Mittel größerer Radius als spiegelbildlich links.
    let right = 0;
    let left = 0;
    let nr = 0;
    let nl = 0;
    for (let v = 0; v < param.vertexCount; v++) {
      const s = param.s[v]! / 0.001;
      if (s < 30 || s > 60) continue;
      const th = param.theta[v]!;
      if (th > 0.45 && th < 0.75) {
        right += param.rho[v]!;
        nr++;
      } else if (th < -0.45 && th > -0.75) {
        left += param.rho[v]!;
        nl++;
      }
    }
    expect(right / nr - left / nl).toBeGreaterThan(0.0001);
  });
});

describe('Vorlage mit Eichelmaske', () => {
  it('Kranz aus der Maske: auch wenn der Schaft breiter ist als die Eichel', () => {
    // Maske: alle Vertices ab dem (schrägen) Kranzbeginn der synthetischen Vorlage
    const P = synth.mesh.positions;
    const mask = new Uint8Array(P.length / 3);
    for (let v = 0; v < mask.length; v++) mask[v] = param.s[v]! / 0.001 > 108 + 12 * (1 - Math.cos(param.theta[v]!)) * 0.5 ? 1 : 0;
    const pm = parameterizeTemplate(synth.mesh, synth.hints, { glansMask: mask });
    expect(Math.abs(pm.coronaDorsalS / 0.001 - synth.truth.crestDorsal)).toBeLessThan(1.5);
    const n = pm.rim.s.length;
    expect(pm.rim.s[n / 2]! - pm.rim.s[0]!).toBeGreaterThan(0.008); // schräg: ventral weiter distal
  });
});

describe('Zusatzform (Vorhaut) im Rahmen der Grundform', () => {
  it('Grundform als Zusatzform ergibt dieselbe Parametrisierung und Verformung', () => {
    const m = parameterizeMorph(param, synth.mesh.positions);
    expect(m.stations).toBe(param.stations);
    expect(m.rim).toBe(param.rim);
    for (let v = 0; v < param.vertexCount; v += 37) {
      expect(m.s[v]).toBeCloseTo(param.s[v]!, 5);
      expect(m.rho[v]).toBeCloseTo(param.rho[v]!, 5);
    }
    const p = profileFor();
    const a = deformTemplate(param, p).positions;
    const b = deformTemplate(m, p).positions;
    for (let i = 0; i < a.length; i += 101) expect(b[i]).toBeCloseTo(a[i]!, 4);
  });
  it('Punkte über die Spitze hinaus bleiben vor der Spitze (Vorhaut-Überstand) und Vertexzahl wird geprüft', () => {
    const moved = synth.mesh.positions.slice();
    // Alle Punkte 2 Einheiten entlang der Achse Basis→Spitze verschieben
    const ax = synth.hints.tip.map((t, i) => t - synth.hints.base[i]!);
    const len = Math.hypot(...ax);
    for (let v = 0; v < moved.length / 3; v++) for (let k = 0; k < 3; k++) moved[v * 3 + k] = moved[v * 3 + k]! + (ax[k]! / len) * 2;
    const m = parameterizeMorph(param, moved);
    let maxS = 0;
    for (let v = 0; v < m.vertexCount; v++) maxS = Math.max(maxS, m.s[v]!);
    expect(maxS).toBeGreaterThan(param.length + 1.5);
    expect(() => parameterizeMorph(param, moved.subarray(3))).toThrow(/Vertexzahl/);
  });
});

describe('Starre Zusatzteile', () => {
  it('Basis wird zum Ursprung, Schaftachse zu +X, Dorsalrichtung zu +Y', () => {
    const h = synth.hints;
    const pts = new Float32Array([...h.base, ...h.tip, h.base[0] + h.dorsal[0] * 0.01, h.base[1] + h.dorsal[1] * 0.01, h.base[2] + h.dorsal[2] * 0.01]);
    const out = placeRigidPart(pts, { base: h.base, tip: h.tip, dorsal: h.dorsal }, 1000);
    expect(Math.hypot(out[0]!, out[1]!, out[2]!)).toBeLessThan(1e-3); // Float32-Genauigkeit
    expect(out[3]).toBeGreaterThan(100); // Spitze vorn
    expect(Math.abs(out[5]!)).toBeLessThan(1);
    expect(out[7]).toBeCloseTo(10, 3); // 10 mm dorsal = oben
  });
});

describe('Vorlage maßtreu verformen', () => {
  const cases: [string, (c: ProfileContent) => void][] = [
    ['Standardprofil', () => {}],
    [
      'lang, dick, gekrümmt',
      (c) => {
        c.measurements.lengthMm = 170;
        c.measurements.circumferenceBaseMm = 140;
        c.measurements.circumferenceMidMm = 132;
        c.measurements.circumferenceDistalMm = 125;
        c.shape.curvatureDeg = 25;
        c.shape.curvatureDirectionDeg = 0;
      },
    ],
    [
      'kurz, schmal, oval',
      (c) => {
        c.measurements.lengthMm = 95;
        c.measurements.circumferenceMidMm = 98;
        c.measurements.glansCircumferenceMm = 105;
        c.shape.crossSectionRatio = 1.15;
      },
    ],
  ];

  it.each(cases)('%s: Umfänge, Länge und Eichelumfang stimmen', (_name, mutate) => {
    const profile = profileFor(mutate);
    const res = deformTemplate(param, profile);
    const P = res.positions;
    const idx = synth.mesh.indices;
    for (const s of [Math.max(1, profile.sBase + 1), profile.sMid, profile.sDistal]) {
      const target = profile.shaftCircumference(s);
      const got = circumferenceAt(P, idx, profile, s);
      expect(Math.abs(got / target - 1), `Umfang bei s=${s.toFixed(1)}: ${got.toFixed(2)} statt ${target.toFixed(2)}`).toBeLessThan(0.006);
    }
    // Spitze am Ort des Modells
    const tip = tipPosition(profile.spec);
    const apex = synth.mesh.positions.length / 3 - 1;
    const d = Math.hypot(P[apex * 3]! - tip[0], P[apex * 3 + 1]! - tip[1], P[apex * 3 + 2]! - tip[2]);
    expect(d).toBeLessThan(1.5);
    // Eichelumfang: Rand des verformten Netzes gegen den Sollwert (Rand des parametrischen Modells)
    const target = coronaRimPerimeter(profile);
    expect(Math.abs(target / profile.model.glansCircumferenceMm - 1)).toBeLessThan(0.01);
    expect(res.glansScale).toBeGreaterThan(0);
    const rimPer = deformedRimPerimeter(P, profile);
    expect(Math.abs(rimPer / profile.model.glansCircumferenceMm - 1), `Rand ${rimPer.toFixed(1)} mm`).toBeLessThan(0.02);
  });

  it('ist schnell genug für die Oberfläche (≈ 27 000 Vertices)', () => {
    const profile = profileFor();
    const t0 = performance.now();
    deformTemplate(param, profile);
    expect(performance.now() - t0).toBeLessThan(400);
  });
});

/** Koronarand des verformten Netzes: je Winkel der Punkt größten Radius in der Eichelzone (gegen die Modell-Mittellinie). */
function deformedRimPerimeter(P: Float32Array, profile: ReturnType<typeof profileFor>): number {
  const { map } = axialMap(param, profile);
  const bins = 96;
  const best = new Float64Array(bins).fill(-1);
  const pts: [number, number, number][] = Array.from({ length: bins }, () => [0, 0, 0]);
  const crest = profile.spec.length - profile.model.glansLengthMm * (1 - profile.rimFraction);
  const V = P.length / 3;
  for (let v = 0; v < V; v++) {
    const sM = map(param.s[v]!);
    if (sM < crest - 4) continue;
    const f = centerlineFrame(profile.spec, sM);
    const dx = P[v * 3]! - f.p[0];
    const dy = P[v * 3 + 1]! - f.p[1];
    const dz = P[v * 3 + 2]! - f.p[2];
    const dw = dx * f.w[0] + dy * f.w[1] + dz * f.w[2];
    const du = dx * f.u[0] + dy * f.u[1] + dz * f.u[2];
    const r = Math.hypot(dw, du);
    const k = Math.floor(((Math.atan2(dw, du) / (2 * Math.PI) + 1) % 1) * bins) % bins;
    if (r > best[k]!) {
      best[k] = r;
      pts[k] = [P[v * 3]!, P[v * 3 + 1]!, P[v * 3 + 2]!];
    }
  }
  // Nur belegte Winkel; leichte Glättung gegen das Zickzack der Ringabstände (wie bei der Parametrisierung).
  const filled = pts.filter((_, k) => best[k]! > 0);
  const n = filled.length;
  const sm = filled.map((q, k) => {
    const a = filled[(k - 1 + n) % n]!;
    const c = filled[(k + 1) % n]!;
    return [(a[0] + 2 * q[0] + c[0]) / 4, (a[1] + 2 * q[1] + c[1]) / 4, (a[2] + 2 * q[2] + c[2]) / 4] as const;
  });
  let per = 0;
  for (let k = 0; k < n; k++) {
    const a = sm[k]!;
    const b = sm[(k + 1) % n]!;
    per += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  }
  return per;
}
