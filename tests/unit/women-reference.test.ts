import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { backToBackTouching, placePoint, rearProfile } from '@/domain/comparison/arrangement';
import { BODY_REFERENCES, bodyRefAlias, bodyRefContent, FEMALE_MEAN_MM, isBodyRefId } from '@/domain/measurement/bodyReferences';
import { fitHair, parseHairAsset, type HairManifest } from '@/rendering/human/hair';
import { fitHuman, humanSpecFromBody, parseHumanAsset, type HumanManifest } from '@/rendering/human/humanModel';

const read = (p: string) => {
  const b = readFileSync(p);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};
const femaleManifest = JSON.parse(readFileSync('public/assets/human/hm08-female.json', 'utf8')) as HumanManifest;
const female = parseHumanAsset(femaleManifest, read('public/assets/human/hm08-female.bin'));
const maleManifest = JSON.parse(readFileSync('public/assets/human/hm08-male.json', 'utf8')) as HumanManifest;
const male = parseHumanAsset(maleManifest, read('public/assets/human/hm08-male.bin'));
const hairManifest = JSON.parse(readFileSync('public/assets/human/hair-long01.json', 'utf8')) as HairManifest;
const hair = parseHairAsset(hairManifest, read('public/assets/human/hair-long01.bin'));

describe('Weibliches Körpermodell und Frisur (MakeHuman, CC0)', () => {
  it('Integrität und Lizenzhinweis', () => {
    expect(femaleManifest.sex).toBe('female');
    expect(createHash('sha256').update(readFileSync('public/assets/human/hm08-female.bin')).digest('hex')).toBe(femaleManifest.binSha256);
    expect(createHash('sha256').update(readFileSync('public/assets/human/hair-long01.bin')).digest('hex')).toBe(hairManifest.binSha256);
    const lic = readFileSync('public/assets/human/LICENSE.md', 'utf8');
    expect(lic).toMatch(/Weibliche Variante/);
    expect(JSON.stringify(hairManifest)).toMatch(/CC0/);
  });
  it('Referenzfrauen werden exakt angepasst (Größe, Innenbein, Fuß)', () => {
    for (const r of BODY_REFERENCES) {
      const c = bodyRefContent(r);
      const f = fitHuman(female, humanSpecFromBody(c.bodyParameters));
      expect(f.achieved.heightMm).toBeCloseTo(r.heightMm, 3);
      expect(Math.abs(f.achieved.legLengthMm - c.bodyParameters.legLengthMm!)).toBeLessThan(1);
      expect(Math.abs(f.achieved.footLengthMm - c.bodyParameters.footLengthMm!)).toBeLessThan(0.5);
      expect(f.notes).toHaveLength(0);
    }
  });
  it('Größen: Ø Mikrozensus 2025 (Frauen 18–59), klein/groß ≈ 5./95. Perzentil', () => {
    expect(FEMALE_MEAN_MM).toBe(1671);
    expect(BODY_REFERENCES.map((r) => r.heightMm)).toEqual([1565, 1671, 1777]);
    expect(BODY_REFERENCES.every((r) => isBodyRefId(r.id))).toBe(true);
    expect(bodyRefAlias(BODY_REFERENCES[1]!, 'de')).toBe('Frau Ø (167,1 cm)');
  });
  it('Haare sitzen am Kopf und fallen über die Schultern', () => {
    const f = fitHuman(female, humanSpecFromBody({ heightMm: 1671 }));
    const h = fitHair(hair, f.positions);
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 1; i < h.length; i += 3) {
      minY = Math.min(minY, h[i]!);
      maxY = Math.max(maxY, h[i]!);
    }
    expect(maxY).toBeGreaterThan(1671 - 5);
    expect(maxY).toBeLessThan(1671 + 40);
    expect(minY).toBeLessThan(f.landmarks.acromionA[1]);
    // Größere Person → Frisur skaliert mit
    const g = fitHair(hair, fitHuman(female, humanSpecFromBody({ heightMm: 1777 })).positions);
    let maxY2 = -Infinity;
    for (let i = 1; i < g.length; i += 3) maxY2 = Math.max(maxY2, g[i]!);
    expect(maxY2 - maxY).toBeGreaterThan(80);
  });
});

describe('Rücken an Rücken: Körper berühren sich', () => {
  it('kein Eindringen, aber Kontakt (Abstand der Rückenprofile ≤ 1 cm an der engsten Stelle)', () => {
    const a = fitHuman(male, humanSpecFromBody({ heightMm: 1800 }));
    const b = fitHuman(female, humanSpecFromBody(bodyRefContent(BODY_REFERENCES[1]!).bodyParameters));
    const ra = rearProfile(a.positions, a.renderVertexCount);
    const rb = rearProfile(b.positions, b.renderVertexCount);
    const [pa, pb] = backToBackTouching(ra, rb, [
      { backX: -200, halfWidthZ: 300, tipX: 200 },
      { backX: -200, halfWidthZ: 300, tipX: 200 },
    ]);
    expect(pa).toEqual({ x: 0, z: 0, yaw: 0 });
    expect(pb.yaw).toBeCloseTo(Math.PI, 12);
    // Hinterster Punkt von B (Welt) gegen A je Zelle: nirgends dahinter, irgendwo fast gleich
    let minGap = Infinity;
    for (let i = 0; i < b.renderVertexCount; i++) {
      const w = placePoint(pb, [b.positions[i * 3]!, b.positions[i * 3 + 1]!, b.positions[i * 3 + 2]!]);
      const key = Math.floor(w[1] / 10) * 4096 + Math.floor(w[2] / 15) + 2048;
      const rA = ra.get(key);
      if (rA === undefined) continue;
      minGap = Math.min(minGap, rA - w[0]);
    }
    expect(minGap).toBeGreaterThan(-15);
    expect(minGap).toBeLessThan(10);
  });
});
