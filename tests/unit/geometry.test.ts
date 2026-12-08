/**
 * Maßtreue der Geometrie: Alle Prüfungen messen direkt am erzeugten Netz.
 */
import { describe, expect, it } from 'vitest';
import { defaultContent } from '@/domain/measurement/defaults';
import { resolveModel, type ResolvedModel } from '@/domain/measurement/resolve';
import type { ProfileContent } from '@/domain/measurement/schema';
import { computeModelMetrics, modelVolume } from '@/domain/model/metrics';
import { coronaRimPerimeter, createModelProfile } from '@/domain/model/profile';
import { createMonotoneInterpolator, ellipseAxesFromPerimeter, ellipsePerimeter } from '@/domain/model/math';
import { buildModelMeshes } from '@/rendering/geometry/mesh';
import { closedLoopLength, meshVolume, polylineLength, ringPerimeter } from '@/rendering/geometry/measure';

function model(patch: (c: ProfileContent) => void = () => {}): ResolvedModel {
  const c = defaultContent();
  patch(c);
  const r = resolveModel(c);
  if (!r.ok) throw new Error(r.reason);
  return r.model;
}

const VARIANTS: [string, (c: ProfileContent) => void][] = [
  ['gerade, rund', () => {}],
  ['Krümmung 25° dorsal', (c) => (c.shape.curvatureDeg = 25)],
  ['Krümmung 40° links, oval', (c) => {
    c.shape.curvatureDeg = 40;
    c.shape.curvatureDirectionDeg = 270;
    c.shape.crossSectionRatio = 1.2;
  }],
  ['konisch, verjüngt', (c) => {
    c.shape.glansShape = 'conical';
    c.measurements = { lengthMm: 160, circumferenceBaseMm: 130, circumferenceMidMm: 122, circumferenceDistalMm: 112 };
  }],
  ['kurz, schlaff', (c) => {
    c.measurementProtocol.state = 'flaccid';
    c.measurements = { lengthMm: 70, circumferenceMidMm: 92 };
  }],
];

describe('Mathematische Hilfen', () => {
  it('Ramanujan-II: Kreis exakt, Halbachsen-Umkehr exakt', () => {
    expect(ellipsePerimeter(10, 10)).toBeCloseTo(2 * Math.PI * 10, 10);
    const { a, b } = ellipseAxesFromPerimeter(120, 1.2);
    expect(a / b).toBeCloseTo(1.2, 12);
    expect(ellipsePerimeter(a, b)).toBeCloseTo(120, 9);
  });

  it('Monotone Interpolation überschwingt nicht', () => {
    const f = createMonotoneInterpolator([0, 50, 100], [130, 120, 120]);
    for (let x = 0; x <= 100; x += 0.5) {
      expect(f(x)).toBeLessThanOrEqual(130 + 1e-9);
      expect(f(x)).toBeGreaterThanOrEqual(120 - 1e-9);
    }
    expect(f(0)).toBe(130);
    expect(f(50)).toBe(120);
  });
});

describe.each(VARIANTS)('Netz-Maßtreue: %s', (_name, patch) => {
  const m = model(patch);
  const meshes = buildModelMeshes(m);
  const { body, rings, segments } = meshes;

  it('Messringe haben exakt den Sollumfang (am Netz gemessen)', () => {
    for (const ring of meshes.measureRings) {
      const expected = meshes.profile.shaftCircumference(ring.s);
      // Float32-Speicherung: Toleranz 0,1 µm
      expect(closedLoopLength(ring.points)).toBeCloseTo(expected, 4);
      // Der Körper enthält einen Ring an exakt dieser Stelle mit identischem Umfang.
      const bodyRing = rings.find((r) => Math.abs(r.s - ring.s) < 1e-9);
      expect(bodyRing).toBeDefined();
      expect(ringPerimeter(body.positions, bodyRing!.start, segments)).toBeCloseTo(expected, 3);
    }
    const byPos = Object.fromEntries(meshes.measureRings.map((r) => [r.position, closedLoopLength(r.points)]));
    expect(byPos.base).toBeCloseTo(m.circumferenceMm.base, 4);
    expect(byPos.mid).toBeCloseTo(m.circumferenceMm.mid, 4);
    expect(byPos.distal).toBeCloseTo(m.circumferenceMm.distal, 4);
  });

  it('Mittellinie hat die sichtbare Länge; Spitze = Ende der Mittellinie', () => {
    expect(polylineLength(meshes.centerline)).toBeCloseTo(m.visibleLengthMm, 1);
    const apex = body.positions.length / 3 - 2; // vorletzter Vertex = Apex
    const tip = [body.positions[apex * 3]!, body.positions[apex * 3 + 1]!, body.positions[apex * 3 + 2]!];
    expect(tip[0]).toBeCloseTo(meshes.tip[0], 4);
    expect(tip[1]).toBeCloseTo(meshes.tip[1], 4);
    expect(tip[2]).toBeCloseTo(meshes.tip[2], 4);
  });

  it('Gerade Strecke Basis→Spitze entspricht der Sehnenformel', () => {
    const metrics = computeModelMetrics(m);
    expect(Math.hypot(...meshes.tip)).toBeCloseTo(metrics.visibleChordMm, 6);
  });

  it('Netzvolumen stimmt mit der analytischen Volumenintegration überein (< 1 %)', () => {
    const vMesh = meshVolume(body.positions, body.indices);
    const vModel = modelVolume(meshes.profile);
    expect(vMesh).toBeGreaterThan(0);
    expect(Math.abs(vMesh - vModel) / vModel).toBeLessThan(0.01);
  });

  it('Eichelumfang an der schrägen Korona entspricht dem Sollwert', () => {
    expect(coronaRimPerimeter(meshes.profile)).toBeCloseTo(m.glansCircumferenceMm, 2);
    // Am Netz (diskrete Randkurve) innerhalb 1 %.
    expect(Math.abs(closedLoopLength(meshes.rimLoop) - m.glansCircumferenceMm) / m.glansCircumferenceMm).toBeLessThan(0.01);
  });

  it('Netz enthält keine ungültigen Zahlen', () => {
    expect(body.positions.every(Number.isFinite)).toBe(true);
    expect(body.normals.every(Number.isFinite)).toBe(true);
    if (meshes.foreskin) expect(meshes.foreskin.positions.every(Number.isFinite)).toBe(true);
  });
});

describe('Invarianzen', () => {
  it('Krümmung ändert Bogenlänge, Umfänge und Volumen nicht (gleiches Bogenlängen-Protokoll)', () => {
    const straight = model((c) => (c.measurementProtocol.lengthPath = 'alongCurvature'));
    const curved = model((c) => {
      c.measurementProtocol.lengthPath = 'alongCurvature';
      c.shape.curvatureDeg = 35;
    });
    expect(curved.visibleLengthMm).toBe(straight.visibleLengthMm);
    const vs = meshVolume(buildModelMeshes(straight).body.positions, buildModelMeshes(straight).body.indices);
    const cm = buildModelMeshes(curved);
    const vc = meshVolume(cm.body.positions, cm.body.indices);
    expect(Math.abs(vs - vc) / vs).toBeLessThan(0.005);
  });

  it('Seitenverhältnis ändert den Umfang nicht, nur die Form', () => {
    const round = buildModelMeshes(model());
    const oval = buildModelMeshes(model((c) => (c.shape.crossSectionRatio = 1.25)));
    for (let i = 0; i < 3; i++) {
      expect(closedLoopLength(oval.measureRings[i]!.points)).toBeCloseTo(closedLoopLength(round.measureRings[i]!.points), 4);
    }
    const metrics = computeModelMetrics(model((c) => (c.shape.crossSectionRatio = 1.25)));
    // Anatomische Querschnittsform (Schwellkörper) verändert Breite/Höhe nur geringfügig gegenüber der Ellipse
    expect(Math.abs(metrics.crossSections[1]!.widthMm / metrics.crossSections[1]!.heightMm - 1.25)).toBeLessThan(0.08);
  });

  it('Vorhautschale existiert nur unbeschnitten', () => {
    expect(buildModelMeshes(model()).foreskin).toBeNull();
    expect(buildModelMeshes(model((c) => (c.shape.circumcision = 'uncircumcised'))).foreskin).not.toBeNull();
  });

  it('Kennzahlen: Zylinder-Kontrollvolumen ist plausibel nahe am Modellvolumen', () => {
    const metrics = computeModelMetrics(model());
    const ratio = metrics.volumeModelMm3 / metrics.volumeCylinderMm3;
    expect(ratio).toBeGreaterThan(0.85);
    expect(ratio).toBeLessThan(1.05);
  });

  it('Profil ist deterministisch', () => {
    const a = createModelProfile(model((c) => (c.shape.curvatureDeg = 12)));
    const b = createModelProfile(model((c) => (c.shape.curvatureDeg = 12)));
    expect(a.rimEquivalentCircumference).toBe(b.rimEquivalentCircumference);
  });
});

describe('Formregler (Modellannahmen) erhalten die Maße', () => {
  it.each([
    ['Kranz flach', (c: ProfileContent) => (c.shape.coronaProminence = 0)],
    ['Kranz ausgeprägt', (c: ProfileContent) => (c.shape.coronaProminence = 1)],
    ['ohne Unterseitenwulst', (c: ProfileContent) => (c.shape.ventralRidge = 0)],
    ['starker Unterseitenwulst', (c: ProfileContent) => (c.shape.ventralRidge = 1)],
  ])('%s: Messringe und Eichelumfang exakt', (_n, patch) => {
    const m = model(patch);
    const meshes = buildModelMeshes(m);
    for (const ring of meshes.measureRings) {
      expect(closedLoopLength(ring.points)).toBeCloseTo(meshes.profile.shaftCircumference(ring.s), 4);
    }
    expect(coronaRimPerimeter(meshes.profile)).toBeCloseTo(m.glansCircumferenceMm, 2);
    expect(Math.hypot(...meshes.tip)).toBeCloseTo(computeModelMetrics(m).visibleChordMm, 6);
  });

  it('Standardwerte entsprechen dem bisherigen Modell', () => {
    const a = createModelProfile(model());
    const b = createModelProfile(model((c) => {
      c.shape.coronaProminence = 0.5;
      c.shape.ventralRidge = 0.5;
    }));
    expect(a.rimEquivalentCircumference).toBe(b.rimEquivalentCircumference);
  });
});
