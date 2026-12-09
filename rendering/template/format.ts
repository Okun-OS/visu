/**
 * Laufzeitformat des optionalen Vorlagenmodells (gebaut von scripts/build-genital-template.mjs, ADR-0013).
 * Reine Funktionen ohne three.js.
 */
import type { Vec3 } from '../../domain/model/math';
import type { TemplateHints } from './parameterize';

export const TEMPLATE_FORMAT = 'visu-genital-template';
export const TEMPLATE_VERSION = 1;

export interface TemplateLicense {
  title: string;
  author: string;
  source: string;
  license: string;
  licenseUrl?: string;
  acquired: string;
  allowsModification: true;
  allowsDistributionInApp: true;
  isScanOfRealPerson: false;
  adultContentAllowed: true;
  attributionRequired?: boolean;
  attributionText?: string;
}

export type TextureKind = 'albedo' | 'normal' | 'roughness';

export interface TemplateManifest {
  format: typeof TEMPLATE_FORMAT;
  version: number;
  vertexCount: number;
  indexCount: number;
  hints: TemplateHints;
  /** Beschneidungsstatus der Vorlage (bei Abweichung zeigt die App das parametrische Modell). */
  variant?: 'circumcised' | 'uncircumcised';
  license: TemplateLicense;
  source: { file: string; sha256: string };
  buffers: {
    positions: { byteOffset: number; byteLength: number };
    uvs: { byteOffset: number; byteLength: number } | null;
    indices: { byteOffset: number; byteLength: number };
  };
  textures: { kind: TextureKind; mime: string; byteOffset: number; byteLength: number }[];
}

export interface TemplateAsset {
  manifest: TemplateManifest;
  positions: Float32Array;
  uvs: Float32Array | null;
  indices: Uint32Array;
  textures: { kind: TextureKind; mime: string; bytes: Uint8Array }[];
}

/** Gegenstück zu `maskBytes` im Build-Skript (xorshift32-Schlüsselstrom; kein Kopierschutz). */
export function unmaskBytes(bytes: Uint8Array, seed = 0x56495355): Uint8Array {
  let x = seed >>> 0 || 1;
  for (let i = 0; i < bytes.length; i++) {
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    bytes[i]! ^= x & 0xff;
  }
  return bytes;
}

const isVec3 = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x));

/** Prüft das Manifest; Lizenzangaben sind Pflicht (ohne sie wird die Vorlage nicht verwendet). */
export function validateManifest(m: unknown): m is TemplateManifest {
  if (!m || typeof m !== 'object') return false;
  const o = m as Partial<TemplateManifest>;
  if (o.format !== TEMPLATE_FORMAT || o.version !== TEMPLATE_VERSION) return false;
  if (!o.hints || !isVec3(o.hints.base) || !isVec3(o.hints.tip) || !isVec3(o.hints.dorsal)) return false;
  const l = o.license;
  if (!l || !l.title || !l.author || !l.license || l.allowsModification !== true || l.allowsDistributionInApp !== true) return false;
  if (l.isScanOfRealPerson !== false || l.adultContentAllowed !== true) return false;
  if (!o.buffers?.positions || !o.buffers.indices) return false;
  return Number.isInteger(o.vertexCount) && Number.isInteger(o.indexCount);
}

export function parseTemplateAsset(manifest: unknown, bin: ArrayBuffer): TemplateAsset {
  if (!validateManifest(manifest)) throw new Error('Vorlagenmodell: Manifest ungültig oder Lizenzangaben unvollständig.');
  const bytes = unmaskBytes(new Uint8Array(bin.slice(0)));
  const buf = bytes.buffer;
  const b = manifest.buffers;
  const positions = new Float32Array(buf, b.positions.byteOffset, b.positions.byteLength / 4);
  const uvs = b.uvs ? new Float32Array(buf, b.uvs.byteOffset, b.uvs.byteLength / 4) : null;
  const indices = new Uint32Array(buf, b.indices.byteOffset, b.indices.byteLength / 4);
  if (positions.length !== manifest.vertexCount * 3 || indices.length !== manifest.indexCount) {
    throw new Error('Vorlagenmodell: Datenlänge passt nicht zum Manifest.');
  }
  for (let i = 0; i < indices.length; i++) if (indices[i]! >= manifest.vertexCount) throw new Error('Vorlagenmodell: Index außerhalb.');
  const textures = manifest.textures.map((t) => ({ kind: t.kind, mime: t.mime, bytes: bytes.subarray(t.byteOffset, t.byteOffset + t.byteLength) }));
  return { manifest, positions, uvs, indices, textures };
}
