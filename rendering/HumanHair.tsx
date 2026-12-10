'use client';
/**
 * Lange Haare (MakeHuman-Frisur „long01“, CC0) an einem angepassten Körper: Strähnen-Flächen mit Alpha-Textur,
 * beidseitig, Farbe über einen Faktor auf der Textur (dunkler/heller Ton je Person).
 */
import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import type { HairAsset } from './human/hair';

const textureCache = new Map<string, THREE.Texture>();

function useHairTexture(url: string): THREE.Texture | null {
  const [tex, setTex] = useState<THREE.Texture | null>(() => textureCache.get(url) ?? null);
  useEffect(() => {
    if (textureCache.has(url)) return;
    let alive = true;
    new THREE.TextureLoader().load(url, (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      textureCache.set(url, t);
      if (alive) setTex(t);
    });
    return () => {
      alive = false;
    };
  }, [url]);
  return tex;
}

export function HumanHair({ hair, positions, tint = '#ffffff' }: { hair: HairAsset; positions: Float32Array; tint?: string }) {
  const texture = useHairTexture(`/assets/human/${hair.manifest.texture}`);
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(hair.uv, 2));
    g.setIndex(new THREE.BufferAttribute(hair.indices, 1));
    g.computeVertexNormals();
    return g;
  }, [hair, positions]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const material = useMemo(
    () =>
      texture
        ? new THREE.MeshStandardMaterial({ map: texture, color: new THREE.Color(tint), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.55, metalness: 0 })
        : null,
    [texture, tint],
  );
  useEffect(() => () => material?.dispose(), [material]);
  if (!material) return null;
  return <mesh geometry={geometry} material={material} castShadow />;
}
