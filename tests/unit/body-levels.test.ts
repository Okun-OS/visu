import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fitHuman, macroFromBody, parseHumanAsset, penisAnchor, type HumanManifest } from '@/rendering/human/humanModel';
import { bodyLevels, reachOn, type BodyLevelId } from '@/rendering/human/bodyLevels';

const manifest = JSON.parse(readFileSync('public/assets/human/hm08-male.json', 'utf8')) as HumanManifest;
const raw = readFileSync('public/assets/human/hm08-male.bin');
const asset = parseHumanAsset(manifest, raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
const person = (b: { heightMm: number; legLengthMm?: number; weightKg?: number }) => {
  const h = fitHuman(asset, { heightMm: b.heightMm, ...(b.legLengthMm ? { legLengthMm: b.legLengthMm } : {}), macro: macroFromBody(b) });
  return { h, levels: bodyLevels(h, penisAnchor(h, 17)[1]) };
};
const ORDER: BodyLevelId[] = ['crown', 'eyes', 'noseTip', 'chin', 'shoulder', 'nipples', 'navel', 'penisBase', 'crotch', 'knee'];

describe('Körper-Messpunkte für den Größenvergleich', () => {
  it.each([[1500], [1780], [2050]])('%i mm: alle Punkte vorhanden, anatomische Reihenfolge, plausible Anteile', (H) => {
    const { levels } = person({ heightMm: H });
    expect(levels.map((l) => l.id)).toEqual(ORDER);
    const f = Object.fromEntries(levels.map((l) => [l.id, l.y / H])) as Record<BodyLevelId, number>;
    expect(f.crown).toBeCloseTo(1, 3);
    // Grobe anatomische Bereiche (Anteil der Körpergröße), keine Referenzdaten – nur Plausibilität
    expect(f.eyes).toBeGreaterThan(0.91);
    expect(f.chin).toBeGreaterThan(0.83);
    expect(f.chin).toBeLessThan(0.9);
    expect(f.navel).toBeGreaterThan(0.55);
    expect(f.navel).toBeLessThan(0.67);
    expect(f.knee).toBeGreaterThan(0.25);
    expect(f.knee).toBeLessThan(0.32);
    // Kinn ≈ 10–14 cm unter den Augen (Gesichtshöhe skaliert mit)
    const eyes = levels.find((l) => l.id === 'eyes')!.y;
    const chin = levels.find((l) => l.id === 'chin')!.y;
    expect(eyes - chin).toBeGreaterThan(90);
    expect(eyes - chin).toBeLessThan(150);
  });

  it('Proportionen gehen ein: längere Beine → Schritt, Nabel und Knie höher bei gleicher Größe', () => {
    const long = Object.fromEntries(person({ heightMm: 1780, legLengthMm: 900 }).levels.map((l) => [l.id, l.y]));
    const short = Object.fromEntries(person({ heightMm: 1780, legLengthMm: 780 }).levels.map((l) => [l.id, l.y]));
    expect(long.crotch! - short.crotch!).toBeGreaterThan(80);
    expect(long.navel!).toBeGreaterThan(short.navel!);
    expect(long.knee!).toBeGreaterThan(short.knee!);
    expect(long.crown!).toBeCloseTo(short.crown!, 3);
  });

  it('„Reicht bis“: Scheitel einer 25 cm kleineren Person liegt bei der größeren zwischen Kinn und Schulter', () => {
    const tall = person({ heightMm: 1900 });
    const r = reachOn(tall.levels, 1900, 1650);
    expect(['chin', 'shoulder']).toContain(r.nearest);
    expect(r.above && r.below).toBeTruthy();
    expect(r.above!.y).toBeGreaterThanOrEqual(1650);
    expect(r.below!.y).toBeLessThan(1650);
    expect(r.fractionOfHeight).toBeCloseTo(1650 / 1900, 9);
    // Gleiche Differenz, kleinere Person: reicht relativ tiefer
    const small = person({ heightMm: 1750 });
    const r2 = reachOn(small.levels, 1750, 1500);
    expect(r2.fractionOfHeight).toBeLessThan(r.fractionOfHeight);
    // Über dem Scheitel: nur „darüber“-Bezug
    const over = reachOn(tall.levels, 1900, 1950);
    expect(over.above).toBeNull();
    expect(over.nearest).toBe('crown');
    expect(over.offsetMm).toBeCloseTo(50, 6);
  });
});
