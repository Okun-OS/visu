/**
 * Vorlagenmodell: Import (OBJ/GLB), Lizenzprüfung und Laufzeitformat (ADR-0013).
 */
import { describe, expect, it } from 'vitest';
// @ts-expect-error – reines JS-Modul des Build-Skripts (ohne Typdeklaration)
import { checkLicense, packTemplate, parseGlb, parseObj, suggestAxis } from '../../scripts/lib/template-io.mjs';
import { parseTemplateAsset, templateFits, validateManifest } from '@/rendering/template/format';
import { makeSyntheticTemplate } from '../fixtures/syntheticTemplate';

const LICENSE = {
  title: 'Testvorlage',
  author: 'Testautor',
  source: 'https://example.invalid/model',
  license: 'Test-Lizenz',
  acquired: '2026-12-09',
  allowsModification: true,
  allowsDistributionInApp: true,
  isScanOfRealPerson: false,
  adultContentAllowed: true,
};

function toObj(positions: Float32Array, uvs: Float32Array, indices: Uint32Array): string {
  const lines: string[] = [];
  for (let i = 0; i < positions.length; i += 3) lines.push(`v ${positions[i]} ${positions[i + 1]} ${positions[i + 2]}`);
  for (let i = 0; i < uvs.length; i += 2) lines.push(`vt ${uvs[i]} ${uvs[i + 1]}`);
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i]! + 1, indices[i + 1]! + 1, indices[i + 2]! + 1];
    lines.push(`f ${a}/${a} ${b}/${b} ${c}/${c}`);
  }
  return lines.join('\n');
}

function makeGlb(positions: Float32Array, uvs: Float32Array, indices: Uint32Array, png: Uint8Array): ArrayBuffer {
  const pad4 = (n: number) => (n + 3) & ~3;
  const parts = [positions, uvs, indices, png].map((a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
  const offsets: number[] = [];
  let len = 0;
  for (const p of parts) {
    offsets.push(len);
    len = pad4(len + p.byteLength);
  }
  const bin = new Uint8Array(len);
  parts.forEach((p, i) => bin.set(p, offsets[i]));
  const json = {
    asset: { version: '2.0' },
    buffers: [{ byteLength: len }],
    bufferViews: parts.map((p, i) => ({ buffer: 0, byteOffset: offsets[i], byteLength: p.byteLength })),
    accessors: [
      { bufferView: 0, componentType: 5126, count: positions.length / 3, type: 'VEC3' },
      { bufferView: 1, componentType: 5126, count: uvs.length / 2, type: 'VEC2' },
      { bufferView: 2, componentType: 5125, count: indices.length, type: 'SCALAR' },
    ],
    images: [{ bufferView: 3, mimeType: 'image/png' }],
    textures: [{ source: 0 }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2 }] }],
  };
  const jsonBytes = new TextEncoder().encode(JSON.stringify(json));
  const jsonLen = pad4(jsonBytes.byteLength);
  const total = 12 + 8 + jsonLen + 8 + len;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jsonLen, true);
  dv.setUint32(16, 0x4e4f534a, true);
  out.set(jsonBytes, 20);
  for (let i = jsonBytes.byteLength; i < jsonLen; i++) out[20 + i] = 0x20;
  dv.setUint32(20 + jsonLen, len, true);
  dv.setUint32(24 + jsonLen, 0x004e4942, true);
  out.set(bin, 28 + jsonLen);
  return out.buffer;
}

const synth = makeSyntheticTemplate({ rings: 40, segments: 24 });
const { positions, uvs, indices } = synth.mesh;

describe('Vorlagenmodell: Lizenzprüfung', () => {
  it('baut nur mit vollständigen, passenden Lizenzangaben', () => {
    expect(checkLicense(LICENSE)).toEqual([]);
    expect(checkLicense(undefined).length).toBeGreaterThan(0);
    expect(checkLicense({ ...LICENSE, allowsModification: false }).join(' ')).toMatch(/allowsModification/);
    expect(checkLicense({ ...LICENSE, allowsDistributionInApp: undefined }).join(' ')).toMatch(/allowsDistributionInApp/);
    expect(checkLicense({ ...LICENSE, isScanOfRealPerson: true }).join(' ')).toMatch(/realer Personen/);
    expect(checkLicense({ ...LICENSE, attributionRequired: true }).join(' ')).toMatch(/attributionText/);
  });

  it('Laufzeit lehnt Manifest ohne Lizenzangaben ab', () => {
    const { manifest, bin } = packTemplate({ positions, uvs, indices, images: [], hints: synth.hints, license: LICENSE, source: { file: 'x', sha256: '0' } });
    expect(validateManifest(manifest)).toBe(true);
    expect(validateManifest({ ...manifest, license: { ...LICENSE, isScanOfRealPerson: true } })).toBe(false);
    expect(() => parseTemplateAsset({ ...manifest, license: undefined }, bin.buffer)).toThrow(/Lizenz/);
  });
});

describe('Vorlagenmodell: Vorschaumodus (Lizenz/Herkunft noch offen)', () => {
  const open = { ...LICENSE, isScanOfRealPerson: true, unverified: ['isScanOfRealPerson'] };
  it('ohne --preview wird nicht gebaut, mit --preview nur gekennzeichnet', () => {
    expect(checkLicense(open).join(' ')).toMatch(/--preview/);
    expect(checkLicense(open, { preview: true })).toEqual([]);
    // Nicht gelistete Angaben bleiben Pflicht – auch in der Vorschau
    expect(checkLicense({ ...open, allowsModification: false }, { preview: true }).join(' ')).toMatch(/allowsModification/);
  });
  it('Laufzeit akzeptiert offene Angaben nur mit Vorschau-Kennzeichen', () => {
    const base = { positions, uvs, indices, images: [], hints: synth.hints, license: open, source: { file: 'x', sha256: '0' } };
    expect(validateManifest(packTemplate(base).manifest)).toBe(false);
    const pv = packTemplate({ ...base, preview: true });
    expect(pv.manifest.preview).toBe(true);
    expect(validateManifest(pv.manifest)).toBe(true);
  });
});

describe('Vorlagenmodell: Zusatzteil und Eichelmaske', () => {
  it('Hodensack-Teil und Eichelmaske werden verlustfrei transportiert', () => {
    const small = makeSyntheticTemplate({ rings: 10, segments: 8 });
    const mask = new Uint8Array(positions.length / 3).map((_, i) => (i % 3 === 0 ? 1 : 0));
    const { manifest, bin } = packTemplate({
      positions,
      uvs,
      indices,
      images: [],
      hints: synth.hints,
      license: LICENSE,
      source: { file: 'x', sha256: '0' },
      parts: { scrotum: small.mesh },
      glansMask: mask,
    });
    const asset = parseTemplateAsset(JSON.parse(JSON.stringify(manifest)), bin.buffer.slice(0));
    expect(asset.scrotum!.positions.length).toBe(small.mesh.positions.length);
    expect(Array.from(asset.scrotum!.indices.subarray(0, 9))).toEqual(Array.from(small.mesh.indices.subarray(0, 9)));
    expect(Array.from(asset.glansMask!.subarray(0, 12))).toEqual(Array.from(mask.subarray(0, 12)));
  });
});

describe('Vorlagenmodell: Zusatzformen (Vorhaut-Stufen)', () => {
  it('werden verlustfrei transportiert, aufsteigend sortiert und auf Vertexzahl geprüft', () => {
    const half = positions.map((v) => v + 0.5);
    const full = positions.map((v) => v + 1);
    const { manifest, bin } = packTemplate({
      positions,
      uvs,
      indices,
      images: [],
      hints: synth.hints,
      license: LICENSE,
      source: { file: 'x', sha256: '0' },
      morphs: [
        { name: 'foreskin', level: 1, positions: full },
        { name: 'foreskin', level: 0.5, positions: half },
      ],
    });
    const asset = parseTemplateAsset(JSON.parse(JSON.stringify(manifest)), bin.buffer.slice(0));
    expect(asset.morphs.map((m) => m.level)).toEqual([0.5, 1]);
    expect(asset.morphs[0]!.positions[5]).toBeCloseTo(positions[5]! + 0.5, 5);
    expect(asset.morphs[1]!.positions.length).toBe(positions.length);
    expect(() => packTemplate({ positions, uvs, indices, images: [], hints: synth.hints, license: LICENSE, source: { file: 'x', sha256: '0' }, morphs: [{ name: 'foreskin', level: 1, positions: positions.subarray(3) }] })).toThrow(/Vertexzahl/);
    const bad = JSON.parse(JSON.stringify(manifest));
    bad.buffers.morphs[0].level = 2;
    expect(() => parseTemplateAsset(bad, bin.buffer.slice(0))).toThrow(/Stufe/);
    // Ohne Zusatzformen: leere Liste
    const plain = packTemplate({ positions, uvs, indices, images: [], hints: synth.hints, license: LICENSE, source: { file: 'x', sha256: '0' } });
    expect(parseTemplateAsset(JSON.parse(JSON.stringify(plain.manifest)), plain.bin.buffer.slice(0)).morphs).toEqual([]);
  });
});

describe('Vorlagenmodell: Import und Laufzeitformat', () => {
  it('OBJ → Paket → Laufzeit: Geometrie unverändert, Binärblock ist maskiert', () => {
    const mesh = parseObj(toObj(positions, uvs, indices));
    expect(mesh.positions.length).toBe(positions.length);
    expect(mesh.indices.length).toBe(indices.length);
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
    const { manifest, bin } = packTemplate({
      ...mesh,
      images: [{ kind: 'albedo', mime: 'image/png', bytes: png }],
      hints: synth.hints,
      license: LICENSE,
      source: { file: 'model.obj', sha256: 'abc' },
    });
    // Kein lesbares PNG im ausgelieferten Block
    const raw = new Uint8Array(bin);
    const t = manifest.textures[0]!;
    expect(Array.from(raw.subarray(t.byteOffset, t.byteOffset + 4))).not.toEqual([0x89, 0x50, 0x4e, 0x47]);
    const asset = parseTemplateAsset(JSON.parse(JSON.stringify(manifest)), bin.buffer.slice(0));
    expect(asset.positions.length).toBe(positions.length);
    // Paket → Laufzeit verlustfrei (Reihenfolge der OBJ-Vertices folgt den Flächen)
    for (let i = 0; i < mesh.positions.length; i += 97) expect(asset.positions[i]).toBe(mesh.positions[i]);
    const sum = (a: ArrayLike<number>) => Array.from(a).reduce((x, y) => x + y, 0);
    expect(sum(asset.positions)).toBeCloseTo(sum(positions), 3);
    expect(Array.from(asset.indices.subarray(0, 12))).toEqual(Array.from(mesh.indices.subarray(0, 12)));
    expect(Array.from(asset.textures[0]!.bytes)).toEqual(Array.from(png));
  });

  it('GLB (unkomprimiert) mit eingebetteter Textur wird gelesen; UV-Ursprung wird umgerechnet', () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 9, 9]);
    const mesh = parseGlb(makeGlb(positions, uvs, indices, png));
    expect(mesh.positions.length).toBe(positions.length);
    expect(mesh.indices.length).toBe(indices.length);
    expect(mesh.uvs![1]).toBeCloseTo(1 - uvs[1]!, 6);
    expect(mesh.images).toHaveLength(1);
    expect(mesh.images[0].kind).toBe('albedo');
    expect(Array.from(mesh.images[0].bytes)).toEqual(Array.from(png));
  });

  it('Achsenvorschlag liegt entlang der Längsachse der Vorlage', () => {
    const s = suggestAxis(positions);
    const ax = [synth.hints.tip[0] - synth.hints.base[0], synth.hints.tip[1] - synth.hints.base[1], synth.hints.tip[2] - synth.hints.base[2]];
    const l = Math.hypot(...ax);
    const cos = Math.abs((ax[0]! * s.axis[0] + ax[1]! * s.axis[1] + ax[2]! * s.axis[2]) / l);
    expect(cos).toBeGreaterThan(0.97);
  });
});

describe('Vorlage und Beschneidungsstatus', () => {
  it('unbeschnittene Vorlage dient für beide (beschnitten = Grundstellung), beschnittene nur für beschnitten', () => {
    expect(templateFits('uncircumcised', false)).toBe(true);
    expect(templateFits('uncircumcised', true)).toBe(true);
    expect(templateFits('circumcised', true)).toBe(true);
    expect(templateFits('circumcised', false)).toBe(false);
    expect(templateFits(undefined, false)).toBe(true);
  });
});
