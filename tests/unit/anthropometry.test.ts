import { describe, expect, it } from 'vitest';
import { BODY_STATS, empiricalFractionBelow } from '@/domain/statistics/anthropometry';

describe('ANSUR II Körpermaße (Männer, selbst berechnet)', () => {
  it('Kennzahlen stimmen mit den veröffentlichten Rohdaten überein', () => {
    expect(BODY_STATS.stature).toMatchObject({ n: 4082, mean: 1756.2, sd: 68.6 });
    expect(BODY_STATS.footLength).toMatchObject({ mean: 271.2, sd: 13.1 });
    expect(BODY_STATS.inseam).toMatchObject({ mean: 845.9, sd: 46.5 });
    expect(BODY_STATS.hipHeight).toMatchObject({ mean: 900.9, sd: 49.2 });
    expect(BODY_STATS.weight.mean).toBeCloseTo(85.5, 1);
  });
  it('Perzentile monoton, 101 Werte, Histogramme vollständig', () => {
    for (const s of Object.values(BODY_STATS)) {
      expect(s.percentiles).toHaveLength(101);
      for (let i = 1; i < s.percentiles.length; i++) expect(s.percentiles[i]!).toBeGreaterThanOrEqual(s.percentiles[i - 1]!);
      expect(s.percentiles[0]).toBeCloseTo(s.min, 6);
      expect(s.percentiles[100]).toBeCloseTo(s.max, 6);
      expect(s.histogram.counts.reduce((a, b) => a + b, 0)).toBe(s.n);
    }
  });
  it('Empirischer Anteil darunter: Ränder 0/1, Median ≈ 0,5, monoton', () => {
    const s = BODY_STATS.stature;
    expect(empiricalFractionBelow(s, 1000)).toBe(0);
    expect(empiricalFractionBelow(s, 2500)).toBe(1);
    expect(empiricalFractionBelow(s, s.percentiles[50]!)).toBeCloseTo(0.5, 1);
    expect(empiricalFractionBelow(s, 1870)).toBeGreaterThan(0.9);
    let last = 0;
    for (let v = 1500; v <= 2000; v += 7) {
      const f = empiricalFractionBelow(s, v);
      expect(f).toBeGreaterThanOrEqual(last);
      last = f;
    }
  });
});
