// Ein- und Ausgabe für Vorlagenmodelle (ADR-0013): OBJ/GLB einlesen, Lizenzangaben prüfen, eigenes Binärformat packen.
// Reine Funktionen (ohne Dateizugriff), damit sie in Unit-Tests geprüft werden können.

export const TEMPLATE_FORMAT = 'visu-genital-template';
export const TEMPLATE_VERSION = 1;

/**
 * Maskierung des Binärblocks (xorshift32-Schlüsselstrom). Kein Kopierschutz: Sie sorgt nur dafür, dass die
 * ausgelieferte Datei kein direkt verwendbares 3D-/Bildformat ist (übliche Auflage von Stock-Lizenzen:
 * „nicht als eigenständige Datei weitergeben“). Ob das für eine konkrete Lizenz genügt, muss geprüft werden.
 */
export function maskBytes(bytes, seed = 0x56495355) {
  let x = seed >>> 0 || 1;
  for (let i = 0; i < bytes.length; i++) {
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    bytes[i] ^= x & 0xff;
  }
  return bytes;
}

/** Angaben, die als „noch nicht bestätigt“ markiert werden dürfen (nur lokale Vorschau, `--preview`). */
export const VERIFIABLE = ['license', 'allowsModification', 'allowsDistributionInApp', 'isScanOfRealPerson', 'adultContentAllowed'];

/**
 * Pflichtangaben zur Lizenz; ohne sie wird nichts gebaut.
 * Im Vorschaumodus dürfen Angaben, die in `license.unverified` stehen, noch offen sein. Die Vorlage wird dann als
 * Vorschau gekennzeichnet und die App zeigt das sichtbar an. Vor einer Veröffentlichung muss alles bestätigt sein.
 */
export function checkLicense(lic, opts = {}) {
  const problems = [];
  if (!lic || typeof lic !== 'object') return ['Lizenzangaben fehlen (license).'];
  const open = new Set(Array.isArray(lic.unverified) ? lic.unverified.filter((k) => VERIFIABLE.includes(k)) : []);
  if (open.size && !opts.preview) problems.push(`Unbestätigte Angaben (${[...open].join(', ')}): nur als lokale Vorschau mit --preview baubar.`);
  const skip = (k) => opts.preview && open.has(k);
  for (const key of ['title', 'author', 'source', 'license', 'acquired']) {
    if (typeof lic[key] !== 'string' || lic[key].trim().length === 0) problems.push(`license.${key} fehlt.`);
  }
  if (!skip('allowsModification') && lic.allowsModification !== true) problems.push('license.allowsModification muss true sein (Verformung ist eine Bearbeitung).');
  if (!skip('allowsDistributionInApp') && lic.allowsDistributionInApp !== true)
    problems.push('license.allowsDistributionInApp muss true sein (das Modell wird mit der App an Nutzer ausgeliefert).');
  if (!skip('isScanOfRealPerson') && lic.isScanOfRealPerson !== false)
    problems.push('license.isScanOfRealPerson muss false sein (keine Reproduktion realer Personen, siehe Briefing).');
  if (!skip('adultContentAllowed') && lic.adultContentAllowed !== true) problems.push('license.adultContentAllowed muss true sein (Nutzung in einer Erwachsenen-Anwendung).');
  if (lic.attributionRequired === true && (typeof lic.attributionText !== 'string' || !lic.attributionText.trim()))
    problems.push('license.attributionText fehlt, obwohl eine Namensnennung verlangt wird.');
  return problems;
}

/** Wavefront OBJ: v / vt / f (Polygone werden trianguliert, Vertices je (v, vt)-Paar getrennt). */
export function parseObj(text) {
  const pos = [];
  const tex = [];
  const outPos = [];
  const outUv = [];
  const indices = [];
  const map = new Map();
  let anyUv = false;
  const lines = text.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (line.startsWith('v ')) {
      const [, x, y, z] = line.split(/\s+/);
      pos.push([Number(x), Number(y), Number(z)]);
    } else if (line.startsWith('vt ')) {
      const [, u, v] = line.split(/\s+/);
      tex.push([Number(u), Number(v)]);
    } else if (line.startsWith('f ')) {
      const refs = line.split(/\s+/).slice(1).filter(Boolean);
      const ids = refs.map((r) => {
        const [vs, ts] = r.split('/');
        let vi = Number(vs);
        if (vi < 0) vi = pos.length + vi + 1;
        let ti = ts ? Number(ts) : 0;
        if (ti < 0) ti = tex.length + ti + 1;
        const key = `${vi}/${ti}`;
        let id = map.get(key);
        if (id === undefined) {
          const p = pos[vi - 1];
          if (!p) throw new Error(`OBJ: Vertex ${vi} fehlt`);
          id = outPos.length / 3;
          outPos.push(p[0], p[1], p[2]);
          const t = ti ? tex[ti - 1] : undefined;
          if (t) anyUv = true;
          outUv.push(t ? t[0] : 0, t ? t[1] : 0);
          map.set(key, id);
        }
        return id;
      });
      for (let i = 1; i + 1 < ids.length; i++) indices.push(ids[0], ids[i], ids[i + 1]);
    }
  }
  if (indices.length === 0) throw new Error('OBJ enthält keine Flächen.');
  return {
    positions: Float32Array.from(outPos),
    uvs: anyUv ? Float32Array.from(outUv) : null,
    indices: Uint32Array.from(indices),
    images: [],
  };
}

const COMPONENT = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

/** Binäres glTF 2.0 (GLB) ohne Draco: alle Primitive aller Meshes werden zusammengeführt; Bilder aus dem ersten Material. */
export function parseGlb(buffer) {
  const u8 = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('Keine GLB-Datei.');
  let off = 12;
  let json = null;
  let bin = null;
  while (off < u8.byteLength) {
    const len = dv.getUint32(off, true);
    const type = dv.getUint32(off + 4, true);
    const chunk = u8.subarray(off + 8, off + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(chunk));
    else if (type === 0x004e4942) bin = chunk;
    off += 8 + len;
  }
  if (!json || !bin) throw new Error('GLB unvollständig.');
  if ((json.extensionsUsed ?? []).includes('KHR_draco_mesh_compression')) throw new Error('Draco-komprimierte GLB-Dateien werden nicht unterstützt (bitte unkomprimiert exportieren).');
  const view = (i) => {
    const bv = json.bufferViews[i];
    return { bytes: bin.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength), stride: bv.byteStride ?? 0 };
  };
  const read = (ai) => {
    const acc = json.accessors[ai];
    if (acc.sparse) throw new Error('Sparse-Accessoren werden nicht unterstützt.');
    const C = COMPONENT[acc.componentType];
    const n = SIZE[acc.type];
    const { bytes, stride } = view(acc.bufferView);
    const elem = C.BYTES_PER_ELEMENT * n;
    const step = stride || elem;
    const out = new Float64Array(acc.count * n);
    const ddv = new DataView(bytes.buffer, bytes.byteOffset + (acc.byteOffset ?? 0));
    for (let i = 0; i < acc.count; i++) {
      for (let k = 0; k < n; k++) {
        const o = i * step + k * C.BYTES_PER_ELEMENT;
        let v;
        switch (acc.componentType) {
          case 5126: v = ddv.getFloat32(o, true); break;
          case 5125: v = ddv.getUint32(o, true); break;
          case 5123: v = ddv.getUint16(o, true); break;
          case 5121: v = ddv.getUint8(o); break;
          case 5122: v = ddv.getInt16(o, true); break;
          default: v = ddv.getInt8(o);
        }
        if (acc.normalized && acc.componentType === 5123) v /= 65535;
        if (acc.normalized && acc.componentType === 5121) v /= 255;
        out[i * n + k] = v;
      }
    }
    return out;
  };
  const pos = [];
  const uv = [];
  const idx = [];
  let anyUv = false;
  for (const mesh of json.meshes ?? []) {
    for (const prim of mesh.primitives ?? []) {
      if ((prim.mode ?? 4) !== 4) continue;
      const base = pos.length / 3;
      const p = read(prim.attributes.POSITION);
      for (const x of p) pos.push(x);
      const n = p.length / 3;
      if (prim.attributes.TEXCOORD_0 !== undefined) {
        anyUv = true;
        for (const x of read(prim.attributes.TEXCOORD_0)) uv.push(x);
      } else for (let i = 0; i < n * 2; i++) uv.push(0);
      if (prim.indices !== undefined) for (const i of read(prim.indices)) idx.push(base + i);
      else for (let i = 0; i < n; i++) idx.push(base + i);
    }
  }
  if (idx.length === 0) throw new Error('GLB enthält keine Dreiecke.');
  // glTF-UV: Ursprung oben links → in OBJ/three-Konvention (unten links) umrechnen.
  for (let i = 1; i < uv.length; i += 2) uv[i] = 1 - uv[i];
  const images = [];
  const mat = (json.materials ?? [])[0];
  const imageOf = (texInfo) => {
    if (!texInfo) return null;
    const tex = json.textures?.[texInfo.index];
    const img = tex ? json.images?.[tex.source] : null;
    if (!img || img.bufferView === undefined) return null;
    return { bytes: view(img.bufferView).bytes.slice(), mime: img.mimeType ?? 'image/png' };
  };
  const add = (kind, info) => {
    const im = imageOf(info);
    if (im) images.push({ kind, ...im });
  };
  if (mat) {
    add('albedo', mat.pbrMetallicRoughness?.baseColorTexture);
    add('normal', mat.normalTexture);
    add('roughness', mat.pbrMetallicRoughness?.metallicRoughnessTexture);
  }
  return { positions: Float32Array.from(pos), uvs: anyUv ? Float32Array.from(uv) : null, indices: Uint32Array.from(idx), images };
}

/** Packt Netz + Bilder in Manifest (JSON) und maskierten Binärblock. */
export function packTemplate({ positions, uvs, indices, images, hints, license, source, variant, parts: extraParts, preview, glansMask, morphs }) {
  const parts = [];
  let offset = 0;
  const push = (bytes) => {
    const pad = (4 - (offset % 4)) % 4;
    if (pad) {
      parts.push(new Uint8Array(pad));
      offset += pad;
    }
    const at = offset;
    parts.push(bytes);
    offset += bytes.byteLength;
    return { byteOffset: at, byteLength: bytes.byteLength };
  };
  const asBytes = (ta) => new Uint8Array(ta.buffer, ta.byteOffset, ta.byteLength);
  const buffers = {
    positions: push(asBytes(positions)),
    uvs: uvs ? push(asBytes(uvs)) : null,
    indices: push(asBytes(indices)),
    glansMask: glansMask ? push(glansMask) : null,
    // Zusatzformen gleicher Topologie (z. B. Vorhaut halb/ganz über der Eichel)
    ...(morphs?.length
      ? {
          morphs: morphs.map((m) => {
            if (m.positions.length !== positions.length) throw new Error(`Zusatzform ${m.name} ${m.level}: Vertexzahl passt nicht`);
            return { name: m.name, level: m.level, ...push(asBytes(m.positions)) };
          }),
        }
      : {}),
  };
  const textures = images.map((im) => ({ kind: im.kind, mime: im.mime, ...push(im.bytes) }));
  // Zusatzteile (z. B. Hodensack): werden nicht verformt, nur starr mitgeführt
  const partRefs = {};
  for (const [name, m] of Object.entries(extraParts ?? {})) {
    partRefs[name] = {
      vertexCount: m.positions.length / 3,
      indexCount: m.indices.length,
      positions: push(asBytes(m.positions)),
      uvs: m.uvs ? push(asBytes(m.uvs)) : null,
      indices: push(asBytes(m.indices)),
    };
  }
  const bin = new Uint8Array(offset);
  let o = 0;
  for (const p of parts) {
    bin.set(p, o);
    o += p.byteLength;
  }
  maskBytes(bin);
  const manifest = {
    format: TEMPLATE_FORMAT,
    version: TEMPLATE_VERSION,
    vertexCount: positions.length / 3,
    indexCount: indices.length,
    hints,
    ...(variant === 'circumcised' || variant === 'uncircumcised' ? { variant } : {}),
    ...(Object.keys(partRefs).length ? { parts: partRefs } : {}),
    ...(preview ? { preview: true } : {}),
    license,
    source,
    buffers,
    textures,
  };
  return { manifest, bin };
}

/** Vorschlag für Basis/Spitze: Endpunkte entlang der Hauptachse (Hauptkomponente). Spitze/Basis muss man prüfen. */
export function suggestAxis(positions) {
  const n = positions.length / 3;
  const c = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) c[k] += positions[i * 3 + k] / n;
  const cov = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    const d = [positions[i * 3] - c[0], positions[i * 3 + 1] - c[1], positions[i * 3 + 2] - c[2]];
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) cov[a * 3 + b] += (d[a] * d[b]) / n;
  }
  let v = [1, 1, 1];
  for (let it = 0; it < 50; it++) {
    const w = [0, 1, 2].map((a) => cov[a * 3] * v[0] + cov[a * 3 + 1] * v[1] + cov[a * 3 + 2] * v[2]);
    const l = Math.hypot(...w) || 1;
    v = w.map((x) => x / l);
  }
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < n; i++) {
    const t = (positions[i * 3] - c[0]) * v[0] + (positions[i * 3 + 1] - c[1]) * v[1] + (positions[i * 3 + 2] - c[2]) * v[2];
    lo = Math.min(lo, t);
    hi = Math.max(hi, t);
  }
  return { center: c, axis: v, endA: c.map((x, k) => x + v[k] * lo), endB: c.map((x, k) => x + v[k] * hi) };
}
