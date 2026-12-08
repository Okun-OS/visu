'use client';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { SkinToneId } from '@/domain/measurement/schema';
import type { ModelMeshes } from '../geometry/mesh';
import { MEDICAL_COLORS, skinTone } from '../skin';
import { toBufferGeometry } from '../toThree';

export interface AnatomicalModelProps {
  meshes: ModelMeshes;
  skin: SkinToneId;
  medical: boolean;
  /** Einfärbung für Überlagerungen im Vergleich (ersetzt Hautton). */
  tint?: string;
  opacity?: number;
  wireframe?: boolean;
}

/** Synthetisches anatomisches Modell. Material verändert keine Geometrie (nur Shading). */
export function AnatomicalModel({ meshes, skin, medical, tint, opacity = 1, wireframe }: AnatomicalModelProps) {
  const tone = skinTone(skin);
  const shaftColor = tint ?? (medical ? MEDICAL_COLORS.shaft : tone.shaft);
  const glansColor = tint ?? (medical ? MEDICAL_COLORS.glans : tone.glans);

  const bodyGeo = useMemo(() => toBufferGeometry(meshes.body, shaftColor, glansColor), [meshes, shaftColor, glansColor]);
  const skinGeo = useMemo(
    () => (meshes.foreskin ? toBufferGeometry(meshes.foreskin, shaftColor, shaftColor) : null),
    [meshes, shaftColor],
  );
  useEffect(() => () => bodyGeo.dispose(), [bodyGeo]);
  useEffect(() => () => skinGeo?.dispose(), [skinGeo]);

  const transparent = opacity < 1;
  const material = useMemo(() => {
    if (medical || tint) {
      return new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.75,
        metalness: 0,
        transparent,
        opacity,
        depthWrite: !transparent,
        wireframe: !!wireframe,
        side: THREE.FrontSide,
      });
    }
    return new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.52,
      metalness: 0,
      sheen: 0.55,
      sheenRoughness: 0.55,
      sheenColor: new THREE.Color(tone.glans).lerp(new THREE.Color('#ffffff'), 0.35),
      clearcoat: 0.12,
      clearcoatRoughness: 0.55,
      transparent,
      opacity,
      depthWrite: !transparent,
      side: THREE.FrontSide,
    });
  }, [medical, tint, transparent, opacity, wireframe, tone.glans]);
  const skinMaterial = useMemo(() => {
    const m = material.clone();
    m.side = THREE.DoubleSide;
    return m;
  }, [material]);
  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => () => skinMaterial.dispose(), [skinMaterial]);

  return (
    <group>
      <mesh geometry={bodyGeo} material={material} renderOrder={transparent ? 2 : 0} />
      {skinGeo && <mesh geometry={skinGeo} material={skinMaterial} renderOrder={transparent ? 3 : 0} />}
    </group>
  );
}
