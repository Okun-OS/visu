import { describe, expect, it } from 'vitest';
import { checkCalibration, ID1_CARD_MM, pixelsPerMmFromReference, type Calibration } from '@/domain/calibration/calibration';
import { compareProtocols, computeDifferences, protocolWarnings, type ComparisonItem } from '@/domain/comparison/comparison';
import { REFERENCE_OBJECTS } from '@/domain/comparison/references';
import { avatarDimensions, bmi } from '@/domain/body/proportions';
import { defaultContent } from '@/domain/measurement/defaults';
import { resolveModel } from '@/domain/measurement/resolve';
import type { ProfileContent } from '@/domain/measurement/schema';
import { computeModelMetrics } from '@/domain/model/metrics';

function item(id: string, patch: (c: ProfileContent) => void = () => {}): ComparisonItem {
  const c = defaultContent();
  patch(c);
  const r = resolveModel(c);
  if (!r.ok) throw new Error(r.reason);
  return { id, alias: id, content: c, metrics: computeModelMetrics(r.model) };
}

describe('Vergleich', () => {
  it('Differenzen absolut und prozentual gegenüber der Basis', () => {
    const a = item('a');
    const b = item('b', (c) => (c.measurements.lengthMm = 150));
    const rows = computeDifferences([a, b], 'a');
    const len = rows.find((r) => r.key === 'length')!;
    expect(len.cells[0]).toMatchObject({ value: 131.2, diffAbs: 0, diffPct: 0 });
    expect(len.cells[1]!.diffAbs).toBeCloseTo(18.8, 9);
    expect(len.cells[1]!.diffPct).toBeCloseTo(18.8 / 131.2, 9);
  });

  it('Fehlende Körpergröße ergibt kein Verhältnis (keine erfundenen Werte)', () => {
    const rows = computeDifferences([item('a'), item('b', (c) => (c.bodyParameters.heightMm = 1800))], 'a');
    const hr = rows.find((r) => r.key === 'heightRatio')!;
    expect(hr.cells[0]!.value).toBeNull();
    expect(hr.cells[1]!.value).toBeCloseTo(131.2 / 1800, 12);
    expect(hr.cells[1]!.diffAbs).toBeNull();
  });

  it('Kamera/Ansicht ist kein Eingang der Kennzahlen (Messdaten bleiben gleich)', () => {
    const a = item('a');
    const b = item('a');
    expect(computeDifferences([a], 'a')).toEqual(computeDifferences([b], 'a'));
  });

  it('Protokollunterschiede werden gekennzeichnet; unbekannt = unsicher', () => {
    const base = defaultContent().measurementProtocol;
    expect(compareProtocols(base, { ...base })).toEqual([]);
    const d = compareProtocols(base, { ...base, state: 'flaccid', lengthReference: 'unknown' });
    expect(d.find((x) => x.field === 'state')?.kind).toBe('mismatch');
    expect(d.find((x) => x.field === 'lengthReference')?.kind).toBe('uncertain');
    const w = protocolWarnings([item('a'), item('b', (c) => (c.measurementProtocol.state = 'stretched'))], 'a');
    expect(w).toHaveLength(1);
    expect(w[0]!.differences[0]!.message).toMatch(/nicht direkt vergleichbar/);
  });

  it('Referenzobjekte haben positive, genormte Maße', () => {
    expect(REFERENCE_OBJECTS.find((r) => r.id === 'card-id1')?.dimensionsMm.slice(0, 2)).toEqual([85.6, 53.98]);
    for (const r of REFERENCE_OBJECTS) expect(r.dimensionsMm.every((d) => d > 0)).toBe(true);
  });
});

describe('Kalibrierung', () => {
  const ctx = { devicePixelRatio: 2, screenWidth: 1440, screenHeight: 900, viewportScale: 1 };
  const cal: Calibration = { id: 'c', pixelsPerMm: pixelsPerMmFromReference(324, ID1_CARD_MM.width), method: 'card', deviceContext: ctx, timestamp: '' };

  it('px/mm aus Referenzbreite', () => {
    expect(cal.pixelsPerMm).toBeCloseTo(324 / 85.6, 12);
    expect(() => pixelsPerMmFromReference(0, 85.6)).toThrow();
  });
  it('gültig bei unverändertem Kontext', () => {
    expect(checkCalibration(cal, ctx).valid).toBe(true);
  });
  it('ungültig bei Zoom-/DPR-Wechsel, anderem Bildschirm oder Pinch-Zoom', () => {
    expect(checkCalibration(cal, { ...ctx, devicePixelRatio: 2.2 }).valid).toBe(false);
    expect(checkCalibration(cal, { ...ctx, screenWidth: 1920 }).valid).toBe(false);
    expect(checkCalibration(cal, { ...ctx, viewportScale: 1.5 }).reasons[0]).toMatch(/Pinch/);
    expect(checkCalibration(null, ctx).valid).toBe(false);
  });
  it('unplausible Werte werden abgelehnt', () => {
    expect(checkCalibration({ ...cal, pixelsPerMm: 50 }, ctx).valid).toBe(false);
  });
});

describe('Körperproportionen', () => {
  it('Annahmen werden gekennzeichnet, gemessene Werte übernommen', () => {
    const d = avatarDimensions({ heightMm: 1800, shoulderWidthMm: 420 });
    expect(d.shoulderWidthMm).toBe(420);
    expect(d.assumptions.map((a) => a.field)).toEqual(['hipWidthMm', 'legLengthMm']);
    expect(avatarDimensions({}).assumptions.map((a) => a.field)).toContain('heightMm');
  });
  it('BMI rechnerisch', () => {
    expect(bmi(81, 1800)).toBeCloseTo(25, 9);
    expect(bmi(undefined, 1800)).toBeNull();
  });
  it('Körperdaten verändern die Genitalmaße des Modells nicht', () => {
    const a = item('a');
    const b = item('b', (c) => {
      c.bodyParameters.heightMm = 2000;
      c.bodyParameters.weightKg = 120;
      c.bodyParameters.build = 'broad';
    });
    expect(b.metrics.visibleArcLengthMm).toBe(a.metrics.visibleArcLengthMm);
    expect(b.metrics.crossSections).toEqual(a.metrics.crossSections);
  });
});
