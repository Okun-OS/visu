/**
 * Alltagsgegenstände für Größenvergleiche: Maße, Größenklassen, Übersetzungen, Standardaufstellung.
 */
import { describe, expect, it } from 'vitest';
import { defaultReferenceLayout, REFERENCE_IDS, referenceById, referenceObjects, referenceSize } from '@/domain/comparison/references';

describe('Alltagsgegenstände', () => {
  it('reichen von klein bis groß und sind in allen Sprachen benannt', () => {
    for (const l of ['de', 'en', 'fr'] as const) {
      const list = referenceObjects(l);
      expect(list).toHaveLength(REFERENCE_IDS.length);
      for (const r of list) {
        expect(r.label.length).toBeGreaterThan(2);
        expect(r.source.length).toBeGreaterThan(2);
        expect(r.dimensionsMm.every((d) => d > 0)).toBe(true);
      }
    }
    const sizes = new Set(referenceObjects().map((r) => r.size));
    expect([...sizes].sort()).toEqual(['large', 'medium', 'small']);
    expect(referenceById('microsd')!.size).toBe('small');
    expect(referenceById('card-id1')!.size).toBe('medium');
    expect(referenceById('a4')!.size).toBe('large');
  });

  it('Bälle aus festgelegtem Umfang (Mitte der Spanne) und genormte Maße', () => {
    expect(referenceById('basketball')!.dimensionsMm[0]).toBeCloseTo(764.5 / Math.PI, 1);
    expect(referenceById('football')!.dimensionsMm[0]).toBeCloseTo(690 / Math.PI, 1);
    expect(referenceById('baseball')!.dimensionsMm[0]).toBeCloseTo((9.125 * 25.4) / Math.PI, 1);
    expect(referenceById('card-id1')!.dimensionsMm.slice(0, 2)).toEqual([85.6, 53.98]);
    expect(referenceById('a3')!.dimensionsMm.slice(0, 2)).toEqual([420, 297]);
    expect(referenceSize([49.9])).toBe('small');
    expect(referenceSize([150])).toBe('medium');
  });

  it('Standardaufstellung: nebeneinander mit 20 mm Abstand', () => {
    const objs = ['coin-eur1', 'card-id1', 'tennisball'].map((id) => referenceById(id)!);
    const pos = defaultReferenceLayout(objs, -100, 5);
    expect(pos[0]).toEqual([5, -100, 0]);
    expect(pos[1]![0]).toBeCloseTo(5 + 23.25 + 20, 6);
    expect(pos[2]![0]).toBeCloseTo(5 + 23.25 + 20 + 85.6 + 20, 6);
  });
});
