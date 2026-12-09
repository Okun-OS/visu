import { describe, expect, it } from 'vitest';
import { effectiveFootLength, footLengthFromShoeSize, LAST_ALLOWANCE_MM, shoeSizeFromFootLength } from '@/domain/body/feet';
import { humanSpecFromBody } from '@/rendering/human/humanModel';

describe('Schuhgröße ↔ Fußlänge (Näherung)', () => {
  it('EU: Pariser Stich (2/3 cm) minus Zugabe', () => {
    expect(footLengthFromShoeSize('eu', 42)).toBeCloseTo(280 - LAST_ALLOWANCE_MM, 6);
    expect(footLengthFromShoeSize('eu', 45)).toBeCloseTo(300 - LAST_ALLOWANCE_MM, 6);
  });
  it('UK/US Herren: Barleycorn, US = UK + 1', () => {
    // UK 8 → (8 + 25) / 3 Zoll = 11 Zoll = 279,4 mm Leiste
    expect(footLengthFromShoeSize('uk', 8)).toBeCloseTo(279.4 - LAST_ALLOWANCE_MM, 6);
    expect(footLengthFromShoeSize('us', 9)).toBeCloseTo(footLengthFromShoeSize('uk', 8), 6);
  });
  it('Rückrechnung rundet auf halbe Größen und ist mit der Hinrechnung konsistent', () => {
    for (const sys of ['eu', 'uk', 'us'] as const) {
      for (const size of [7, 9.5, 11, 43, 44.5]) {
        if (sys !== 'eu' && size > 20) continue;
        if (sys === 'eu' && size < 30) continue;
        expect(shoeSizeFromFootLength(sys, footLengthFromShoeSize(sys, size))).toBe(size);
      }
    }
    expect(shoeSizeFromFootLength('eu', 271)).toBe(43);
  });
  it('Gemessene Fußlänge hat Vorrang vor der Schuhgröße', () => {
    expect(effectiveFootLength({ footLengthMm: 268, shoeSize: { system: 'eu', size: 46 } })).toEqual({ mm: 268, source: 'measured' });
    expect(effectiveFootLength({ shoeSize: { system: 'eu', size: 42 } })).toEqual({ mm: 265, source: 'shoeSize' });
    expect(effectiveFootLength({})).toBeNull();
  });
  it('Körpervorgabe übernimmt Fuß, Hüfthöhe und Innenbeinlänge', () => {
    const spec = humanSpecFromBody({ heightMm: 1820, legLengthMm: 870, hipHeightMm: 940, shoeSize: { system: 'eu', size: 42 } });
    expect(spec).toMatchObject({ heightMm: 1820, legLengthMm: 870, hipHeightMm: 940, footLengthMm: 265 });
    expect(humanSpecFromBody({}).heightMm).toBe(1780);
  });
});
