'use client';
/**
 * Texturiertes Vorlagenmodell (lizenziert, optional), maßtreu auf das aufgelöste Modell verformt (ADR-0013).
 * Die Geometrie kommt aus `deformTemplate`; Farbe, Relief und Glanz aus den Texturen der Vorlage.
 * Der gewählte Hautton wird über einen Farbfaktor (Ziel ÷ mittlere Texturfarbe) angenähert.
 */
import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import type { SkinToneId } from '@/domain/measurement/schema';
import type { ModelProfile } from '@/domain/model/profile';
import { skinTone } from '../skin';
import { applySkinScattering } from '../materials/skin';
import { deformTemplate } from '../template/deform';
import type { TemplateAsset } from '../template/format';
import type { TemplateParam } from '../template/parameterize';

export interface LoadedTemplate {
  asset: TemplateAsset;
  param: TemplateParam;
}

interface Maps {
  albedo: THREE.Texture | null;
  normal: THREE.Texture | null;
  roughness: THREE.Texture | null;
  meanColor: THREE.Color | null;
}

/** Mittlere Farbe einer Textur (verkleinert abgetastet), linear. */
function meanColorOf(bitmap: ImageBitmap): THREE.Color | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const g = c.getContext('2d');
  if (!g) return null;
  g.drawImage(bitmap, 0, 0, 32, 32);
  const d = g.getImageData(0, 0, 32, 32).data;
  let r = 0;
  let gg = 0;
  let b = 0;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3]! < 128) continue;
    r += d[i]!;
    gg += d[i + 1]!;
    b += d[i + 2]!;
    n++;
  }
  if (!n) return null;
  return new THREE.Color().setRGB(r / n / 255, gg / n / 255, b / n / 255, THREE.SRGBColorSpace);
}

function useTemplateMaps(asset: TemplateAsset): Maps {
  const [maps, setMaps] = useState<Maps>({ albedo: null, normal: null, roughness: null, meanColor: null });
  useEffect(() => {
    let alive = true;
    const created: THREE.Texture[] = [];
    (async () => {
      const next: Maps = { albedo: null, normal: null, roughness: null, meanColor: null };
      for (const t of asset.textures) {
        // flipY wie bei OBJ-/three-Konvention (UV-Ursprung unten links)
        const bmp = await createImageBitmap(new Blob([t.bytes.slice()], { type: t.mime }), { imageOrientation: 'flipY' });
        const tex = new THREE.Texture(bmp);
        tex.flipY = false;
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.anisotropy = 8;
        tex.colorSpace = t.kind === 'albedo' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.needsUpdate = true;
        created.push(tex);
        next[t.kind] = tex;
        if (t.kind === 'albedo') next.meanColor = meanColorOf(bmp);
      }
      if (alive) setMaps(next);
    })().catch(() => {
      /* Texturen optional – ohne sie bleibt die Vorlage einfarbig */
    });
    return () => {
      alive = false;
      created.forEach((t) => t.dispose());
    };
  }, [asset]);
  return maps;
}

export function TemplateModel({
  template,
  profile,
  skin,
  veins = 0.5,
  opacity = 1,
}: {
  template: LoadedTemplate;
  profile: ModelProfile;
  skin: SkinToneId;
  veins?: number;
  opacity?: number;
}) {
  const { asset, param } = template;
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setIndex(new THREE.BufferAttribute(asset.indices, 1));
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(asset.positions.length), 3));
    if (asset.uvs) g.setAttribute('uv', new THREE.BufferAttribute(asset.uvs, 2));
    return g;
  }, [asset]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const invalidate = useThree((s) => s.invalidate);
  // Maßtreue Verformung bei jeder Änderung des Modells
  useMemo(() => {
    const res = deformTemplate(param, profile);
    const attr = geometry.getAttribute('position') as THREE.BufferAttribute;
    (attr.array as Float32Array).set(res.positions);
    attr.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
  }, [geometry, param, profile]);
  // Geometrie wird imperativ geändert → im Bedarfsmodus neu zeichnen
  useEffect(() => invalidate(), [geometry, param, profile, invalidate]);

  const maps = useTemplateMaps(asset);
  const tone = skinTone(skin);
  const material = useMemo(() => {
    const transparent = opacity < 1;
    const m = new THREE.MeshPhysicalMaterial({
      map: maps.albedo,
      normalMap: maps.normal,
      roughnessMap: maps.roughness,
      roughness: maps.roughness ? 1 : 0.5,
      metalness: 0,
      sheen: 0.3,
      sheenRoughness: 0.6,
      clearcoat: 0.12,
      clearcoatRoughness: 0.5,
      transparent,
      opacity,
      depthWrite: !transparent,
    });
    // Hautton annähern: Faktor Ziel ÷ mittlere Texturfarbe (begrenzt), ohne Textur direkt der Hautton.
    const target = new THREE.Color(tone.shaft);
    if (maps.albedo && maps.meanColor) {
      const f = (a: number, b: number) => Math.min(2, Math.max(0.35, a / Math.max(1e-3, b)));
      m.color.setRGB(f(target.r, maps.meanColor.r), f(target.g, maps.meanColor.g), f(target.b, maps.meanColor.b));
    } else if (!maps.albedo) m.color.copy(target);
    if (maps.normal) m.normalScale.set(0.5 + veins, 0.5 + veins);
    return applySkinScattering(m, 0.6);
  }, [maps, tone.shaft, veins, opacity]);
  useEffect(() => () => material.dispose(), [material]);

  return <mesh geometry={geometry} material={material} castShadow receiveShadow />;
}
