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
  allowsModification: boolean;
  allowsDistributionInApp: boolean;
  isScanOfRealPerson: boolean;
  adultContentAllowed: boolean;
  /** Noch nicht bestätigte Angaben (nur lokale Vorschau zulässig). */
  unverified?: string[];
  attributionRequired?: boolean;
  attributionText?: string;
}

export type TextureKind = 'albedo' | 'normal' | 'roughness';

interface BufferRef {
  byteOffset: number;
  byteLength: number;
}

export interface TemplatePartRef {
  vertexCount: number;
  indexCount: number;
  positions: BufferRef;
  uvs: BufferRef | null;
  indices: BufferRef;
}

export interface TemplatePart {
  positions: Float32Array;
  uvs: Float32Array | null;
  indices: Uint32Array;
}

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
    /** Optional: 1 Byte je Vertex, 1 = Eichel (vom Urheber markiert). */
    glansMask?: { byteOffset: number; byteLength: number } | null;
    /** Optional: Zusatzformen gleicher Topologie, z. B. Vorhaut halb/ganz über der Eichel (Stufe 0 … 1). */
    morphs?: { name: 'foreskin'; level: number; byteOffset: number; byteLength: number }[];
  };
  textures: { kind: TextureKind; mime: string; byteOffset: number; byteLength: number }[];
  /** Starre Zusatzteile, z. B. Hodensack (wird nicht verformt, nur mitgeführt und skaliert). */
  parts?: { scrotum?: TemplatePartRef };
  /** Lokale Vorschau: Lizenz/Herkunft noch nicht vollständig bestätigt (Hinweis in der App, nicht veröffentlichen). */
  preview?: boolean;
}

export interface TemplateAsset {
  manifest: TemplateManifest;
  positions: Float32Array;
  uvs: Float32Array | null;
  indices: Uint32Array;
  textures: { kind: TextureKind; mime: string; bytes: Uint8Array }[];
  scrotum: TemplatePart | null;
  glansMask: Uint8Array | null;
  /** Zusatzformen (Stufe aufsteigend). Fehlt die Liste, gibt es nur die Grundform (Stufe 0). */
  morphs: { name: 'foreskin'; level: number; positions: Float32Array }[];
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
  if (!l || !l.title || !l.author || !l.license) return false;
  // Offene Angaben sind nur in einer ausdrücklich gekennzeichneten Vorschau zulässig.
  const open = new Set(o.preview === true && Array.isArray(l.unverified) ? l.unverified : []);
  const ok = (k: string, cond: boolean) => cond || open.has(k);
  if (!ok('allowsModification', l.allowsModification === true) || !ok('allowsDistributionInApp', l.allowsDistributionInApp === true)) return false;
  if (!ok('isScanOfRealPerson', l.isScanOfRealPerson === false) || !ok('adultContentAllowed', l.adultContentAllowed === true)) return false;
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
  const sp = manifest.parts?.scrotum;
  let scrotum: TemplatePart | null = null;
  if (sp) {
    scrotum = {
      positions: new Float32Array(buf, sp.positions.byteOffset, sp.positions.byteLength / 4),
      uvs: sp.uvs ? new Float32Array(buf, sp.uvs.byteOffset, sp.uvs.byteLength / 4) : null,
      indices: new Uint32Array(buf, sp.indices.byteOffset, sp.indices.byteLength / 4),
    };
    if (scrotum.positions.length !== sp.vertexCount * 3) throw new Error('Vorlagenmodell: Teil „scrotum“ passt nicht zum Manifest.');
    for (let i = 0; i < scrotum.indices.length; i++) if (scrotum.indices[i]! >= sp.vertexCount) throw new Error('Vorlagenmodell: Index außerhalb.');
  }
  const gm = b.glansMask;
  const glansMask = gm ? bytes.subarray(gm.byteOffset, gm.byteOffset + gm.byteLength) : null;
  if (glansMask && glansMask.length !== manifest.vertexCount) throw new Error('Vorlagenmodell: Eichelmaske passt nicht zum Manifest.');
  const morphs = (b.morphs ?? [])
    .map((m) => {
      if (!(m.level > 0 && m.level <= 1)) throw new Error('Vorlagenmodell: Stufe einer Zusatzform ungültig.');
      const positions = new Float32Array(buf, m.byteOffset, m.byteLength / 4);
      if (positions.length !== manifest.vertexCount * 3) throw new Error('Vorlagenmodell: Zusatzform passt nicht zum Manifest.');
      return { name: m.name, level: m.level, positions };
    })
    .sort((a, b) => a.level - b.level);
  return { manifest, positions, uvs, indices, textures, scrotum, glansMask, morphs };
}

/**
 * Passt die Vorlage zum Beschneidungsstatus des Modells?
 * - Gleiche Variante: ja.
 * - Unbeschnittene Vorlage, beschnittenes Modell: ja – dargestellt in der Grundstellung (Vorhaut ganz zurückgezogen,
 *   0 % Bedeckung) als Annäherung; die Messwerte kommen ohnehin aus dem parametrischen Modell.
 * - Beschnittene Vorlage, unbeschnittenes Modell: nein (die Vorlage hat keine Vorhaut).
 */
export function templateFits(variant: TemplateManifest['variant'], circumcised: boolean): boolean {
  if (!variant) return true;
  if (variant === 'uncircumcised') return true;
  return circumcised;
}

