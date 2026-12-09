import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { expandForUV, fitHuman, parseHumanAsset, type HumanManifest } from '@/rendering/human/humanModel';
import { hexToLinear, luminance, pickSkinTexture, TINT_RANGE, type SkinTextureManifest } from '@/rendering/human/skinTextures';
import { SKIN_TONES } from '@/rendering/skin';

const manifest = JSON.parse(readFileSync('public/assets/human/hm08-male.json', 'utf8')) as HumanManifest;
const raw = readFileSync('public/assets/human/hm08-male.bin');
const asset = parseHumanAsset(manifest, raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
const skins = JSON.parse(readFileSync('public/assets/human/skins/skins.json', 'utf8')) as SkinTextureManifest;

describe('Texturkoordinaten des Körpers', () => {
  const human = fitHuman(asset, { heightMm: 1780, macro: { age01: 0.5, muscle01: 0.5, weight01: 0.5, height01: 0.5, proportions01: 0.5 } });
  const g = expandForUV(human)!;

  it('Render-Vertices verweisen auf gültige Körper-Vertices, UVs im Atlas', () => {
    expect(asset.uv).not.toBeNull();
    const uv = asset.uv!;
    expect(uv.base.length).toBe(manifest.uv!.renderVertexCount);
    // Nähte duplizieren nur einen Teil der Vertices
    expect(uv.base.length).toBeGreaterThanOrEqual(manifest.renderVertexCount);
    expect(uv.base.length).toBeLessThan(manifest.renderVertexCount * 1.2);
    for (const b of uv.base) expect(b).toBeLessThan(manifest.renderVertexCount);
    for (const t of uv.uvs) {
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThanOrEqual(1);
    }
    let max = 0;
    for (const i of uv.indices) max = Math.max(max, i);
    expect(max).toBeLessThan(uv.base.length);
    expect(uv.indices.length).toBe(asset.indices.length);
  });

  it('Positionen unverändert übernommen (Maße bleiben exakt), Normalen nahtlos und normiert', () => {
    const uv = asset.uv!;
    for (let r = 0; r < uv.base.length; r += 97) {
      const b = uv.base[r]!;
      for (let k = 0; k < 3; k++) expect(g.positions[r * 3 + k]).toBe(human.positions[b * 3 + k]);
    }
    // Zwei Render-Vertices desselben Körper-Vertex (UV-Naht) haben identische Normalen
    const first = new Map<number, number>();
    let seams = 0;
    for (let r = 0; r < uv.base.length; r++) {
      const b = uv.base[r]!;
      const f = first.get(b);
      if (f === undefined) first.set(b, r);
      else {
        seams++;
        for (let k = 0; k < 3; k++) expect(g.normals[r * 3 + k]).toBe(g.normals[f * 3 + k]);
      }
      expect(Math.hypot(g.normals[r * 3]!, g.normals[r * 3 + 1]!, g.normals[r * 3 + 2]!)).toBeCloseTo(1, 4);
    }
    expect(seams).toBeGreaterThan(100);
  });
});

describe('Hauttexturen (MakeHuman-Community, CC0)', () => {
  it('Lizenz und Dateien vorhanden', () => {
    expect(readFileSync('public/assets/human/skins/LICENSE.md', 'utf8')).toMatch(/CC0/);
    for (const s of skins.skins) {
      for (const src of s.sources) expect(src.license).toBe('CC0');
      for (const f of [s.albedo, s.normal]) expect(statSync(`public/assets/human/skins/${f}`).size).toBeGreaterThan(50_000);
    }
  });

  it('Hautton bleibt Wahl der Person: Farbfaktor trifft den Zielton (linear)', () => {
    for (const tone of SKIN_TONES) {
      const r = pickSkinTexture(tone.body, skins.skins)!;
      const target = hexToLinear(tone.body);
      const mean = r.skin.meanSrgb.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      for (let i = 0; i < 3; i++) {
        expect(r.tint[i]).toBeGreaterThanOrEqual(TINT_RANGE[0]);
        expect(r.tint[i]).toBeLessThanOrEqual(TINT_RANGE[1]);
        expect(mean[i]! * r.tint[i]!).toBeCloseTo(target[i]!, 6);
      }
    }
  });

  it('Helle Töne nutzen die helle, dunkle Töne die dunkle Textur', () => {
    expect(pickSkinTexture(SKIN_TONES[0]!.body, skins.skins)!.skin.id).toBe('light');
    expect(pickSkinTexture(SKIN_TONES[5]!.body, skins.skins)!.skin.id).toBe('dark');
    expect(luminance(hexToLinear('#ffffff'))).toBeCloseTo(1, 6);
    expect(pickSkinTexture('#c99878', [])).toBeNull();
  });
});
