/**
 * Frisur als MakeHuman-Proxy (CC0, siehe scripts/build-human-hair.py): jeder Haar-Vertex hängt an drei Vertices
 * des Körpernetzes (Haar-Hilfsform am Kopf) mit Gewichten und einem Versatz. Der Versatz ist in MakeHuman-Achsen
 * angegeben und wird je Achse mit dem aktuellen Abstand zweier Bezugs-Vertices skaliert (wie in MakeHuman
 * `proxy.py`). Rein rechnerisch, ohne Three.js.
 *
 * Achsen: MakeHuman (x links, y oben, z vorne) → App (x vorne, y oben, z rechts): x_App = z_MH, z_App = −x_MH.
 * Da das Maß je Achse ein Verhältnis aktueller zu gespeicherter Länge ist, fällt der Maßstab heraus.
 */

export interface HairManifest {
  format: 'visu-hair';
  version: number;
  name: string;
  basemesh: string;
  proxyVertexCount: number;
  renderVertexCount: number;
  triangleCount: number;
  /** Bezugs-Vertices (Asset-Nummern) und gespeicherter Abstand je MakeHuman-Achse. */
  scale: Record<'x' | 'y' | 'z', [number, number, number]>;
  refsOffset: number;
  weightsOffset: number;
  offsetsOffset: number;
  renderBaseOffset: number;
  uvOffset: number;
  indicesOffset: number;
  texture: string;
  binSha256: string;
}

export interface HairAsset {
  manifest: HairManifest;
  refs: Uint16Array;
  weights: Float32Array;
  offsets: Float32Array;
  renderBase: Uint16Array;
  uv: Float32Array;
  indices: Uint16Array;
}

export function parseHairAsset(manifest: HairManifest, buf: ArrayBuffer): HairAsset {
  if (manifest.format !== 'visu-hair' || manifest.version !== 1) throw new Error('Unbekanntes Frisur-Format');
  const n = manifest.proxyVertexCount;
  const r = manifest.renderVertexCount;
  return {
    manifest,
    refs: new Uint16Array(buf, manifest.refsOffset, n * 3),
    weights: new Float32Array(buf, manifest.weightsOffset, n * 3),
    offsets: new Float32Array(buf, manifest.offsetsOffset, n * 3),
    renderBase: new Uint16Array(buf, manifest.renderBaseOffset, r),
    uv: new Float32Array(buf, manifest.uvOffset, r * 2),
    indices: new Uint16Array(buf, manifest.indicesOffset, manifest.triangleCount * 3),
  };
}

/**
 * Haar-Positionen (Render-Vertices, App-Achsen, mm) für einen angepassten Körper. `bodyPositions` sind die
 * Positionen aller Asset-Vertices des Körpers (inkl. Haar-Hilfsform) in App-Achsen.
 */
export function fitHair(hair: HairAsset, bodyPositions: Float32Array): Float32Array {
  const P = bodyPositions;
  const at = (i: number, k: number) => P[i * 3 + k]!;
  // Skalierung je MakeHuman-Achse aus den aktuellen Abständen (MH x ↔ App z, MH y ↔ App y, MH z ↔ App x)
  const [xa, xb, xd] = hair.manifest.scale.x;
  const [ya, yb, yd] = hair.manifest.scale.y;
  const [za, zb, zd] = hair.manifest.scale.z;
  const sx = Math.abs(at(xa, 2) - at(xb, 2)) / xd;
  const sy = Math.abs(at(ya, 1) - at(yb, 1)) / yd;
  const sz = Math.abs(at(za, 0) - at(zb, 0)) / zd;
  const n = hair.manifest.proxyVertexCount;
  const proxy = new Float32Array(n * 3);
  for (let v = 0; v < n; v++) {
    let x = 0;
    let y = 0;
    let z = 0;
    for (let j = 0; j < 3; j++) {
      const i = hair.refs[v * 3 + j]!;
      const w = hair.weights[v * 3 + j]!;
      x += w * at(i, 0);
      y += w * at(i, 1);
      z += w * at(i, 2);
    }
    const dx = hair.offsets[v * 3]!;
    const dy = hair.offsets[v * 3 + 1]!;
    const dz = hair.offsets[v * 3 + 2]!;
    proxy[v * 3] = x + dz * sz;
    proxy[v * 3 + 1] = y + dy * sy;
    proxy[v * 3 + 2] = z - dx * sx;
  }
  const r = hair.manifest.renderVertexCount;
  const out = new Float32Array(r * 3);
  for (let k = 0; k < r; k++) {
    const v = hair.renderBase[k]!;
    out[k * 3] = proxy[v * 3]!;
    out[k * 3 + 1] = proxy[v * 3 + 1]!;
    out[k * 3 + 2] = proxy[v * 3 + 2]!;
  }
  return out;
}
