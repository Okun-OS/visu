import * as THREE from 'three';
import type { MeshData } from './geometry/mesh';

/** Wandelt reine Netzdaten in eine Three.js-Geometrie mit Vertexfarben (Region-Mischung) um. */
export function toBufferGeometry(mesh: MeshData, colorA: string, colorB: string): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(mesh.normals, 3));
  g.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
  // THREE.Color interpretiert Hex als sRGB und rechnet in den linearen Arbeitsfarbraum um.
  const a = new THREE.Color(colorA);
  const b = new THREE.Color(colorB);
  const colors = new Float32Array((mesh.positions.length / 3) * 3);
  for (let i = 0; i < mesh.region.length; i++) {
    const t = mesh.region[i]!;
    colors[i * 3] = a.r + (b.r - a.r) * t;
    colors[i * 3 + 1] = a.g + (b.g - a.g) * t;
    colors[i * 3 + 2] = a.b + (b.b - a.b) * t;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  // Oberflächenattribute für den Hautshader (Venen, Raphe, Glanz) – ändern keine Geometrie
  if (mesh.surf) g.setAttribute('aSurf', new THREE.BufferAttribute(mesh.surf, 2));
  if (mesh.radius) g.setAttribute('aRadius', new THREE.BufferAttribute(mesh.radius, 1));
  g.setAttribute('aRegion', new THREE.BufferAttribute(mesh.region, 1));
  g.setAttribute('aVein', new THREE.BufferAttribute(mesh.vein ?? new Float32Array(mesh.region.length), 1));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

export function hasWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}
