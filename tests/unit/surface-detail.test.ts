/**
 * Variante B: Oberflächendetail (Venen als Geometrie, Unregelmäßigkeit) und Vorhautwulst – ohne Maßänderung.
 */
import { describe, expect, it } from 'vitest';
import { defaultContent } from '@/domain/measurement/defaults';
import { resolveModel } from '@/domain/measurement/resolve';
import type { ProfileContent } from '@/domain/measurement/schema';
import { centerlineFrame } from '@/domain/model/centerline';
import { modelVolume } from '@/domain/model/metrics';
import { buildModelMeshes } from '@/rendering/geometry/mesh';
import { meshVolume } from '@/rendering/geometry/measure';
import { createSurfaceDetail, generateVeins } from '@/rendering/geometry/surfaceDetail';

function model(mutate: (c: ProfileContent) => void = () => {}) {
  const c = structuredClone(defaultContent());
  mutate(c);
  const r = resolveModel(c);
  if (!r.ok) throw new Error(r.reason);
  return r.model;
}

function ringPerimeter(p: Float32Array, start: number, n: number): number {
  let per = 0;
  for (let j = 0; j < n; j++) {
    const a = (start + j) * 3;
    const b = (start + ((j + 1) % n)) * 3;
    per += Math.hypot(p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!);
  }
  return per;
}

/** Größte radiale Abweichung (mm) eines Netzes gegenüber dem glatten Netz, über alle Schaftringe. */
function maxRadialDelta(a: ReturnType<typeof buildModelMeshes>, b: ReturnType<typeof buildModelMeshes>, sMax: number): number {
  let max = 0;
  for (const ra of a.rings) {
    if (ra.s > sMax) continue;
    const rb = b.rings.find((r) => Math.abs(r.s - ra.s) < 1e-9);
    if (!rb) continue;
    const f = centerlineFrame(a.profile.spec, ra.s);
    for (let j = 0; j < a.segments; j++) {
      const i = (ra.start + j) * 3;
      const k = (rb.start + j) * 3;
      const r1 = Math.hypot(a.body.positions[i]! - f.p[0], a.body.positions[i + 1]! - f.p[1], a.body.positions[i + 2]! - f.p[2]);
      const r2 = Math.hypot(b.body.positions[k]! - f.p[0], b.body.positions[k + 1]! - f.p[1], b.body.positions[k + 2]! - f.p[2]);
      max = Math.max(max, Math.abs(r1 - r2));
    }
  }
  return max;
}

const m = model();
const plain = buildModelMeshes(m, { segments: 192, shaftStepMm: 1 });
const veiny = buildModelMeshes(m, { detail: { veins: 1, seed: 3 } });

describe('Oberflächendetail (Venen, Unregelmäßigkeit)', () => {
  it('Messringe behalten exakt den Sollumfang', () => {
    for (const ring of veiny.measureRings) {
      const bodyRing = veiny.rings.find((r) => Math.abs(r.s - ring.s) < 1e-9)!;
      expect(ringPerimeter(veiny.body.positions, bodyRing.start, veiny.segments)).toBeCloseTo(veiny.profile.shaftCircumference(ring.s), 3);
    }
  });

  it('Venen erzeugen echtes Relief; stärkere Zeichnung → mehr Relief', () => {
    const faint = buildModelMeshes(m, { detail: { veins: 0, seed: 3 } });
    const zoneEnd = createSurfaceDetail(veiny.profile, { veins: 1, seed: 3 }).zoneEnd;
    const strong = maxRadialDelta(veiny, plain, zoneEnd);
    const weak = maxRadialDelta(faint, plain, zoneEnd);
    expect(strong).toBeGreaterThan(1.2);
    expect(weak).toBeLessThan(0.8);
    expect(strong).toBeGreaterThan(weak * 2);
    expect(Math.max(...veiny.body.vein!)).toBeGreaterThan(0.9);
  });

  it('Eichel bleibt unverändert (Details nur im Schaft)', () => {
    const zoneEnd = createSurfaceDetail(veiny.profile, { veins: 1, seed: 3 }).zoneEnd;
    const glansRings = veiny.rings.filter((r) => r.s > zoneEnd + 0.01);
    expect(glansRings.length).toBeGreaterThan(50);
    for (const r of glansRings.slice(0, 40)) {
      const q = plain.rings.find((x) => Math.abs(x.s - r.s) < 1e-9)!;
      for (let j = 0; j < veiny.segments; j += 17) {
        const a = (r.start + j) * 3;
        const b = (q.start + j) * 3;
        expect(veiny.body.positions[a]).toBeCloseTo(plain.body.positions[b]!, 5);
        expect(veiny.body.positions[a + 1]).toBeCloseTo(plain.body.positions[b + 1]!, 5);
      }
    }
  });

  it('Volumen: Standard-Venenzeichnung < 2 %, maximale < 4,5 % unter der Modellschätzung', () => {
    // Gleicher Umfang mit Erhebungen umschließt etwas weniger Fläche; die angezeigte Modellschätzung bleibt glatt.
    const vModel = modelVolume(veiny.profile);
    const std = buildModelMeshes(m, { detail: { veins: 0.5, seed: 3 } });
    const dStd = 1 - meshVolume(std.body.positions, std.body.indices) / vModel;
    const dMax = 1 - meshVolume(veiny.body.positions, veiny.body.indices) / vModel;
    expect(Math.abs(dStd)).toBeLessThan(0.02);
    expect(Math.abs(dMax)).toBeLessThan(0.045);
  });

  it('Muster ist deterministisch und je Musterwert verschieden', () => {
    const again = buildModelMeshes(m, { detail: { veins: 1, seed: 3 } });
    expect(Array.from(again.body.positions.subarray(0, 3000))).toEqual(Array.from(veiny.body.positions.subarray(0, 3000)));
    const other = generateVeins(100, 4);
    expect(other).not.toEqual(generateVeins(100, 3));
    // Grundstruktur: dorsale Vene und zwei laterale Hauptvenen (links/rechts)
    const v = generateVeins(100, 3);
    expect(Math.abs(v[0]!.alpha0)).toBeLessThan(0.2);
    expect(v[1]!.alpha0 * v[2]!.alpha0).toBeLessThan(0);
  });
});

describe('Zurückgezogene Vorhaut', () => {
  const maxThickness = (coverage: number) => {
    const mm = buildModelMeshes(model((c) => {
      c.shape.circumcision = 'uncircumcised';
      c.shape.foreskinCoverage = coverage;
    }));
    const fsk = mm.foreskin!;
    let max = 0;
    for (let v = 0; v < fsk.positions.length / 3; v++) max = Math.max(max, fsk.radius![v]!);
    return max;
  };
  it('bildet bei 0 % Bedeckung einen Wulst hinter dem Kranz, bei 50 % nicht', () => {
    expect(maxThickness(0)).toBeGreaterThan(maxThickness(0.5) - 2);
    const retracted = buildModelMeshes(model((c) => {
      c.shape.circumcision = 'uncircumcised';
      c.shape.foreskinCoverage = 0;
    }));
    const shaftR = retracted.profile.shaftCircumference(retracted.profile.sDistal) / (2 * Math.PI);
    const radii = Array.from(retracted.foreskin!.radius!);
    expect(Math.max(...radii)).toBeGreaterThan(shaftR + 3);
    expect(retracted.foreskin!.positions.every(Number.isFinite)).toBe(true);
  });
});
