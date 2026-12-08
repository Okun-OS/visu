import { describe, expect, it } from 'vitest';
import { formatLength, formatVolume, fromMm, MM_PER_INCH, parseDecimal, toMm } from '@/domain/units';

describe('Einheiten', () => {
  it('1 inch entspricht exakt 25,4 mm', () => {
    expect(MM_PER_INCH).toBe(25.4);
    expect(toMm(1, 'in')).toBe(25.4);
    expect(toMm(1, 'cm')).toBe(10);
  });

  it('Roundtrip cm → mm → in → mm → cm verändert die physische Größe nicht', () => {
    for (let i = 0; i < 2000; i++) {
      const cm = 0.5 + i * 0.137;
      const mm = toMm(cm, 'cm');
      const inch = fromMm(mm, 'in');
      const mm2 = toMm(inch, 'in');
      expect(mm2).toBeCloseTo(mm, 9);
      expect(fromMm(mm2, 'cm')).toBeCloseTo(cm, 9);
    }
  });

  it('Anzeige rundet nur die Darstellung, nicht den Wert', () => {
    const mm = 131.234;
    expect(formatLength(mm, 'cm')).toBe('13,1 cm');
    expect(formatLength(mm, 'in')).toBe('5,17 in');
    expect(formatLength(mm, 'mm')).toBe('131 mm');
    expect(mm).toBe(131.234);
  });

  it('Volumen in ml und in³', () => {
    expect(formatVolume(150_000, 'metric')).toBe('150 ml');
    expect(formatVolume(16_387.064, 'imperial')).toBe('1,00 in³');
  });

  it('parseDecimal akzeptiert Komma und Punkt, rät keine Tausendertrennzeichen', () => {
    expect(parseDecimal('13,5')).toBe(13.5);
    expect(parseDecimal(' 13.5 ')).toBe(13.5);
    expect(parseDecimal(',5')).toBe(0.5);
    expect(parseDecimal('1.234,5')).toBeNull();
    expect(parseDecimal('abc')).toBeNull();
    expect(parseDecimal('')).toBeNull();
    expect(parseDecimal('12cm')).toBeNull();
    expect(parseDecimal('−3')).toBe(-3);
  });
});
