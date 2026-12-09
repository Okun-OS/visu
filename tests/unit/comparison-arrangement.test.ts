import { describe, expect, it } from 'vitest';
import { backToBack, facing, placePoint, sideBySide, tipToTip, type PersonFootprint } from '@/domain/comparison/arrangement';
import { HANDS, handCount, handsForDisplay } from '@/domain/comparison/hands';
import { EXAMPLE_PEOPLE, VEALE_ERECT, exampleAlias, exampleContent, findExample, isExampleId } from '@/domain/measurement/examples';
import { validateProfile } from '@/domain/measurement/validation';

const A: PersonFootprint = { backX: -140, halfWidthZ: 260, tipX: 240 };
const B: PersonFootprint = { backX: -120, halfWidthZ: 230, tipX: 190 };

describe('Anordnung im Vergleich', () => {
  it('Drehung um 180° spiegelt x und z', () => {
    const p = placePoint({ x: 100, z: 5, yaw: Math.PI }, [30, 7, 2]);
    expect(p[0]).toBeCloseTo(70, 9);
    expect(p[1]).toBe(7);
    expect(p[2]).toBeCloseTo(3, 9);
  });

  it('Rücken an Rücken: hinterste Punkte berühren sich, B blickt nach hinten', () => {
    const [pa, pb] = backToBack(A, B);
    expect(pb.yaw).toBeCloseTo(Math.PI, 12);
    const backA = placePoint(pa, [A.backX, 0, 0])[0];
    const backB = placePoint(pb, [B.backX, 0, 0])[0];
    expect(backB).toBeCloseTo(backA, 9);
    // Front von B zeigt von A weg
    expect(placePoint(pb, [B.tipX, 0, 0])[0]).toBeLessThan(backA);
  });

  it('Gegenüber: Spitzen im gewünschten Abstand', () => {
    const [pa, pb] = facing(A, B, 10);
    const tipA = placePoint(pa, [A.tipX, 0, 0])[0];
    const tipB = placePoint(pb, [B.tipX, 0, 0])[0];
    expect(tipB - tipA).toBeCloseTo(10, 9);
    const [, mb] = tipToTip(150, 120, 0);
    expect(placePoint(mb, [120, 0, 0])[0]).toBeCloseTo(150, 9);
  });

  it('Nebeneinander: ohne Überschneidung, zentriert', () => {
    const pl = sideBySide([A, B, A], 80);
    expect(pl[1]!.z - pl[0]!.z).toBeCloseTo(A.halfWidthZ + 80 + B.halfWidthZ, 9);
    expect(pl[2]!.z - pl[1]!.z).toBeCloseTo(B.halfWidthZ + 80 + A.halfWidthZ, 9);
    expect(pl[0]!.z + pl[2]!.z).toBeCloseTo(0, 9);
    expect(sideBySide([], 10)).toEqual([]);
  });
});

describe('Handbreiten (ANSUR II)', () => {
  it('Belegte Mittelwerte, Frauenhand schmaler als Männerhand', () => {
    expect(HANDS.female.breadthMm.mean).toBe(78.2);
    expect(HANDS.male.breadthMm.mean).toBe(88.3);
    expect(HANDS.female.sampleSize).toBe(1986);
    expect(HANDS.male.sampleSize).toBe(4082);
  });
  it('Zählung mit Rest', () => {
    const c = handCount(131.2, 78.2);
    expect(c.full).toBe(1);
    expect(c.remainderMm).toBeCloseTo(53, 6);
    expect(c.hands).toBeCloseTo(1.6777, 3);
    expect(handCount(156.4, 78.2).full).toBe(2);
    expect(handCount(156.4, 78.2).remainderMm).toBeCloseTo(0, 6);
    expect(handCount(-5, 80).hands).toBe(0);
    expect(() => handCount(100, 0)).toThrow();
  });
  it('Anzeige: normal gerundet, aber nie eine volle Hand mehr als passt', () => {
    expect(handsForDisplay(1.359)).toBe(1.36);
    expect(handsForDisplay(1.996)).toBe(1.99);
    expect(handsForDisplay(2)).toBe(2);
    expect(handsForDisplay(0.004)).toBe(0);
  });
});

describe('Beispielpersonen', () => {
  it('Zehn Personen: 5 Körpergrößen × 2 Penisgrößen, Mittelwert ± 1,5 SD (Veale 2015)', () => {
    expect(EXAMPLE_PEOPLE).toHaveLength(10);
    expect(new Set(EXAMPLE_PEOPLE.map((e) => e.id)).size).toBe(10);
    expect([...new Set(EXAMPLE_PEOPLE.map((e) => e.heightMm))]).toEqual([1600, 1700, 1800, 1900, 2000]);
    const small = EXAMPLE_PEOPLE.filter((e) => e.size === 'small');
    const large = EXAMPLE_PEOPLE.filter((e) => e.size === 'large');
    for (const e of small) {
      expect(e.lengthMm).toBeCloseTo(VEALE_ERECT.length.mean - 1.5 * VEALE_ERECT.length.sd, 1);
      expect(e.girthMm).toBeCloseTo(VEALE_ERECT.girth.mean - 1.5 * VEALE_ERECT.girth.sd, 1);
    }
    for (const e of large) {
      expect(e.lengthMm).toBeCloseTo(VEALE_ERECT.length.mean + 1.5 * VEALE_ERECT.length.sd, 1);
      expect(e.girthMm).toBeCloseTo(VEALE_ERECT.girth.mean + 1.5 * VEALE_ERECT.girth.sd, 1);
    }
  });
  it('Gültige, synthetische Profile mit Körpergröße; Namen in allen Sprachen', () => {
    for (const e of EXAMPLE_PEOPLE) {
      const c = exampleContent(e);
      expect(c.provenance).toBe('synthetic');
      expect(c.bodyParameters.heightMm).toBe(e.heightMm);
      const v = validateProfile(c);
      expect(v.issues.filter((i) => i.severity === 'error'), e.id).toEqual([]);
      expect(isExampleId(e.id)).toBe(true);
      expect(findExample(e.id)).toBe(e);
      for (const l of ['de', 'en', 'fr'] as const) expect(exampleAlias(e, l)).toContain(`${e.heightMm / 10} cm`);
    }
    expect(isExampleId('abc')).toBe(false);
  });
});
