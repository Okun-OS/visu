'use client';
/**
 * Lange Haare (MakeHuman-Frisur „long01“, CC0) an einem angepassten Körper: Strähnen-Flächen mit Alpha-Textur,
 * beidseitig, Farbe über einen Faktor auf der Textur (dunkler/heller Ton je Person).
 *
 * Als Kind eines posierten `HumanBody` folgen die Haare dem Skelett (SkinnedMesh, gleiches Skelett): oberhalb des
 * Schädelansatzes starr am Kopf, Strähnen auf Rücken und Schultern an der Brust, dazwischen weich überblendet
 * (sonst drehten sich lange Haare bei Kopfdrehungen in die Schultern). Ohne Pose normales Mesh wie bisher.
 */
import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import type { HairAsset } from './human/hair';
import type { HumanRig } from './human/rig';
import { bindSkinnedMesh, useHumanSkeleton } from './humanSkeleton';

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

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Skinning der Haare nach Höhe: Kopf (oben) → Hals → Brust (Strähnen auf Rücken/Schultern). */
function hairSkin(positions: Float32Array, rig: HumanRig): { skinIndex: Uint8Array; skinWeight: Uint8Array } {
  const neckBase = rig.byName.neck.head[1];
  const skullBase = rig.byName.head.head[1];
  const L = skullBase - neckBase;
  const bones = [rig.byName.head.index, rig.byName.neck.index, rig.byName.chest.index];
  const n = positions.length / 3;
  const skinIndex = new Uint8Array(n * 4);
  const skinWeight = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const y = positions[i * 3 + 1]!;
    const head = smooth(neckBase + 0.3 * L, skullBase + 0.3 * L, y);
    const chest = 1 - smooth(neckBase - 0.6 * L, neckBase + 0.3 * L, y);
    const wh = Math.round(head * 255);
    const wc = Math.min(255 - wh, Math.round(chest * 255));
    const w = [wh, 255 - wh - wc, wc];
    for (let j = 0; j < 3; j++) {
      skinIndex[i * 4 + j] = bones[j]!;
      skinWeight[i * 4 + j] = w[j]!;
    }
  }
  return { skinIndex, skinWeight };
}

export function HumanHair({ hair, positions, tint = '#ffffff' }: { hair: HairAsset; positions: Float32Array; tint?: string }) {
  const texture = useHairTexture(`/assets/human/${hair.manifest.texture}`);
  const skel = useHumanSkeleton();
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(hair.uv, 2));
    g.setIndex(new THREE.BufferAttribute(hair.indices, 1));
    g.computeVertexNormals();
    if (skel) {
      const skin = hairSkin(positions, skel.rig);
      g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(skin.skinIndex, 4));
      g.setAttribute('skinWeight', new THREE.Uint8BufferAttribute(skin.skinWeight, 4, true));
    }
    return g;
  }, [hair, positions, skel]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const material = useMemo(
    () =>
      texture
        ? new THREE.MeshStandardMaterial({ map: texture, color: new THREE.Color(tint), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.55, metalness: 0 })
        : null,
    [texture, tint],
  );
  useEffect(() => () => material?.dispose(), [material]);
  const skinned = useMemo(() => {
    if (!skel || !material) return null;
    const m = new THREE.SkinnedMesh(geometry, material);
    m.castShadow = true;
    bindSkinnedMesh(m, skel);
    return m;
  }, [skel, geometry, material]);
  if (!material) return null;
  if (skinned) return <primitive object={skinned} />;
  return <mesh geometry={geometry} material={material} castShadow />;
}
