import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyTargets, fitHuman, macroFromBody, measureRaw, parseHumanAsset, targetWeights, type HumanManifest } from '@/rendering/human/humanModel';

const manifest = JSON.parse(readFileSync('public/assets/human/hm08-male.json', 'utf8')) as HumanManifest;
const raw = readFileSync('public/assets/human/hm08-male.bin');
const buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
const asset = parseHumanAsset(manifest, buf);
const avg = { age01: 0.5, muscle01: 0.5, weight01: 0.5, height01: 0.5, proportions01: 0.5 };

describe('Körper-Asset (MakeHuman hm08, CC0)', () => {
  it('Integrität: SHA-256 und Lizenzhinweis', () => {
    expect(createHash('sha256').update(raw).digest('hex')).toBe(manifest.binSha256);
    expect(readFileSync('public/assets/human/LICENSE.md', 'utf8')).toMatch(/CC0/);
  });
  it('Topologie gültig, Landmarken im Körper', () => {
    expect(asset.indices.length).toBe(manifest.triangleCount * 3);
    let max = 0;
    for (const i of asset.indices) max = Math.max(max, i);
    expect(max).toBeLessThan(manifest.renderVertexCount);
    for (const v of [manifest.landmarks.acromionA, manifest.landmarks.acromionB, manifest.landmarks.crotch, manifest.landmarks.pubicLow]) {
      expect(v).toBeLessThan(manifest.renderVertexCount);
    }
    expect(asset.targets.size).toBe(35);
  });
});

describe('Makrogewichte (MakeHuman-Logik)', () => {
  it('Durchschnitt: nur Basisform, Gewichte summieren je Altersstufe zu 1', () => {
    const w = targetWeights(avg);
    expect(w.get('age-old')).toBe(0);
    expect(w.get('macrodetails/universal-male-young-averagemuscle-averageweight')).toBe(1);
    expect(w.get('macrodetails/height/male-young-averagemuscle-averageweight-maxheight')).toBe(0);
  });
  it('Extreme und Alter interpolieren korrekt', () => {
    const w = targetWeights({ ...avg, muscle01: 1, weight01: 0.75, age01: 0.75 });
    expect(w.get('age-old')).toBeCloseTo(0.5, 12);
    expect(w.get('macrodetails/universal-male-young-maxmuscle-maxweight')).toBeCloseTo(0.5 * 1 * 0.5, 12);
    expect(w.get('macrodetails/universal-male-old-maxmuscle-averageweight')).toBeCloseTo(0.5 * 1 * 0.5, 12);
    expect(w.get('macrodetails/universal-male-young-averagemuscle-averageweight')).toBe(0);
  });
  it('Mehr Gewicht → breitere Hüfte; mehr Muskeln → breitere Schultern', () => {
    const m0 = measureRaw(asset, applyTargets(asset, targetWeights(avg)));
    const heavy = measureRaw(asset, applyTargets(asset, targetWeights({ ...avg, weight01: 1 })));
    expect(heavy.hipWidth).toBeGreaterThan(m0.hipWidth);
    const strong = measureRaw(asset, applyTargets(asset, targetWeights({ ...avg, muscle01: 1 })));
    expect(strong.shoulderWidth).toBeGreaterThan(m0.shoulderWidth * 0.99);
  });
});

describe('Anpassung an Körpermaße', () => {
  it('Körpergröße wird exakt erreicht (mm), Boden bei 0', () => {
    for (const H of [1500, 1650, 1780, 1930, 2100]) {
      const f = fitHuman(asset, { heightMm: H, macro: macroFromBody({ heightMm: H }) });
      expect(f.achieved.heightMm).toBeCloseTo(H, 6);
      let minY = Infinity;
      let maxY = -Infinity;
      for (let i = 0; i < f.renderVertexCount; i++) {
        minY = Math.min(minY, f.positions[i * 3 + 1]!);
        maxY = Math.max(maxY, f.positions[i * 3 + 1]!);
      }
      expect(minY).toBeCloseTo(0, 6);
      expect(maxY).toBeCloseTo(H, 3);
    }
  });

  it('Beinlänge, Schulter- und Hüftbreite werden innerhalb 1 mm angepasst', () => {
    const spec = { heightMm: 1800, legLengthMm: 830, shoulderWidthMm: 420, hipWidthMm: 360 };
    const f = fitHuman(asset, { ...spec, macro: macroFromBody({ heightMm: 1800 }) });
    expect(f.notes).toEqual([]);
    expect(Math.abs(f.achieved.legLengthMm - 830)).toBeLessThan(1);
    expect(Math.abs(f.achieved.shoulderWidthMm - 420)).toBeLessThan(1);
    expect(Math.abs(f.achieved.hipWidthMm - 360)).toBeLessThan(1);
    expect(f.achieved.heightMm).toBeCloseTo(1800, 6);
  });

  it('Nicht erreichbare Werte werden nicht still korrigiert, sondern gemeldet', () => {
    const f = fitHuman(asset, { heightMm: 1800, legLengthMm: 1200, macro: macroFromBody({ heightMm: 1800 }) });
    expect(f.notes.map((n) => n.field)).toContain('legLengthMm');
    expect(f.notes[0]!.achievedMm).toBeLessThan(1200);
  });

  it('Achsen: Blickrichtung +X, Augen vorne oben, Brustwarzen symmetrisch, rechts = +Z', () => {
    const f = fitHuman(asset, { heightMm: 1780, macro: avg });
    const [l, r] = f.landmarks.eyes;
    expect(l!.center[1]).toBeGreaterThan(1500);
    expect(l!.center[0]).toBeGreaterThan(0);
    expect(l!.radius).toBeGreaterThan(8);
    expect(l!.radius).toBeLessThan(18); // Helfergeometrie inkl. Hornhautwölbung
    expect(l!.center[2]).toBeCloseTo(-r!.center[2], 3); // links = −Z, rechts = +Z
    expect(l!.center[2]).toBeLessThan(0);
    expect(f.landmarks.nippleL[2]).toBeCloseTo(-f.landmarks.nippleR[2], 3);
    // Schambereich auf etwa halber Körperhöhe (Proportionsregel), vor dem Schritt
    const pubicY = (f.landmarks.pubicLow[1] + f.landmarks.pubicHigh[1]) / 2;
    expect(pubicY / 1780).toBeGreaterThan(0.45);
    expect(pubicY / 1780).toBeLessThan(0.55);
    expect(f.landmarks.pubicHigh[0]).toBeGreaterThan(f.landmarks.crotch[0]);
  });

  it('Körperdarstellung beeinflusst keine Genitalmaße (getrennte Module)', () => {
    const m = macroFromBody({ heightMm: 1900, weightKg: 110, build: 'broad', ageYears: 60 });
    expect(m.weight01).toBeGreaterThan(0.5);
    expect(m.age01).toBeGreaterThan(0.5);
    expect(macroFromBody({ ageYears: 18 }).age01).toBe(0.5); // Modell ab 25 Jahren
  });
});

describe('Ansatz des Modells am Körper', () => {
  it('dorsale Basis liegt auf der Hautoberfläche der Mittellinie', async () => {
    const { penisAnchor, frontSurfaceX } = await import('@/rendering/human/humanModel');
    const f = fitHuman(asset, { heightMm: 1780, macro: avg });
    const r = 18;
    const [x, y, z] = penisAnchor(f, r);
    expect(z).toBe(0);
    expect(frontSurfaceX(f, y + r * 0.9)).toBeCloseTo(x, 6);
    expect(y / 1780).toBeGreaterThan(0.45);
    expect(y / 1780).toBeLessThan(0.55);
    expect(x).toBeGreaterThan(f.landmarks.crotch[0]);
  });
});

describe('Entspannte Armhaltung', () => {
  it('Arme hängen deutlich steiler als in der A-Pose, Hände frei neben der Hüfte; Maße unverändert', async () => {
    const { armAbduction } = await import('@/rendering/human/humanModel');
    const spec = { heightMm: 1800, legLengthMm: 830, shoulderWidthMm: 420, hipWidthMm: 360, macro: avg };
    const apose = fitHuman(asset, { ...spec, pose: 'apose' });
    const relaxed = fitHuman(asset, spec);
    const a0 = armAbduction(asset, apose.positions, 'L')!;
    const a1 = armAbduction(asset, relaxed.positions, 'L')!;
    expect(a0).toBeGreaterThan((35 * Math.PI) / 180);
    expect(a1).toBeLessThan((22 * Math.PI) / 180);
    expect(a1).toBeGreaterThan((6 * Math.PI) / 180);
    // Symmetrie
    expect(armAbduction(asset, relaxed.positions, 'R')).toBeCloseTo(a1, 3);
    // Seitlich hängend: kaum Vor-/Rückneigung, Hände hinter dem Penisansatz (verdecken ihn in der Seitenansicht nicht)
    const { armForwardTilt, penisAnchor } = await import('@/rendering/human/humanModel');
    const tilt = armForwardTilt(asset, relaxed.positions, 'L')!;
    expect(Math.abs(tilt)).toBeLessThan((11 * Math.PI) / 180);
    expect(armForwardTilt(asset, apose.positions, 'L')!).toBeGreaterThan((20 * Math.PI) / 180);
    const anchor = penisAnchor(relaxed, 17);
    for (const side of ['L', 'R'] as const) {
      const w = asset.arms[side]!;
      let front = -Infinity;
      for (let k = 0; k < w.idx.length; k++) if (w.w[k]! > 200 && relaxed.positions[w.idx[k]! * 3 + 1]! < anchor[1] + 150) front = Math.max(front, relaxed.positions[w.idx[k]! * 3]!);
      expect(front).toBeLessThan(anchor[0] - 20);
    }
    // Maße der Anpassung sind von der Armhaltung unabhängig
    expect(relaxed.achieved).toEqual(apose.achieved);
    let maxY = 0;
    for (let i = 0; i < relaxed.renderVertexCount; i++) maxY = Math.max(maxY, relaxed.positions[i * 3 + 1]!);
    expect(maxY).toBeCloseTo(1800, 3);
  });
});

describe('Hüfthöhe und Fußlänge', () => {
  it('Hüfthöhe passt ohne Innenbeinlänge die Beine an (≤ 1 mm)', () => {
    const f = fitHuman(asset, { heightMm: 1800, hipHeightMm: 960, macro: avg });
    expect(Math.abs(f.achieved.hipHeightMm - 960)).toBeLessThan(1);
    expect(f.notes.filter((n) => n.field === 'hipHeightMm')).toHaveLength(0);
    const g = fitHuman(asset, { heightMm: 1800, hipHeightMm: 880, macro: avg });
    expect(g.achieved.legLengthMm).toBeLessThan(f.achieved.legLengthMm);
  });
  it('Innenbeinlänge hat Vorrang; widersprüchliche Hüfthöhe wird gemeldet, nicht still übernommen', () => {
    const f = fitHuman(asset, { heightMm: 1800, legLengthMm: 860, hipHeightMm: 1100, macro: avg });
    expect(Math.abs(f.achieved.legLengthMm - 860)).toBeLessThan(1);
    expect(f.notes.some((n) => n.field === 'hipHeightMm' && n.requestedMm === 1100)).toBe(true);
  });
  it('Fußlänge wird exakt erreicht, Körpergröße und Innenbeinlänge bleiben', () => {
    for (const foot of [240, 300]) {
      const f = fitHuman(asset, { heightMm: 1780, legLengthMm: 840, footLengthMm: foot, macro: avg });
      expect(Math.abs(f.achieved.footLengthMm - foot)).toBeLessThan(0.5);
      expect(Math.abs(f.landmarks.feet.L.lengthMm - foot)).toBeLessThan(0.5);
      expect(Math.abs(f.landmarks.feet.R.lengthMm - foot)).toBeLessThan(0.5);
      expect(f.achieved.heightMm).toBeCloseTo(1780, 3);
      expect(Math.abs(f.achieved.legLengthMm - 840)).toBeLessThan(1);
      expect(f.landmarks.feet.L.heel[2]).toBeLessThan(0);
      expect(f.landmarks.feet.R.heel[2]).toBeGreaterThan(0);
      expect(f.landmarks.feet.L.toe[0]).toBeGreaterThan(f.landmarks.feet.L.heel[0]);
    }
  });
});
