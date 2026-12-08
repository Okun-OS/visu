'use client';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { SkinToneId } from '@/domain/measurement/schema';
import type { ModelMeshes } from '../geometry/mesh';
import { MEDICAL_COLORS, skinTone } from '../skin';
import { toBufferGeometry } from '../toThree';
import { createSkinMaterial } from '../materials/skin';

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
  const realistic = !medical && !tint;
  const material = useMemo(() => {
    if (realistic) return createSkinMaterial({ mode: 'genital', color: tone.shaft, accent: tone.glans, sss: 0.7 });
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
  }, [realistic, transparent, opacity, wireframe, tone.shaft, tone.glans]);
  // Vorhaut: eigenes Material (doppelseitig); clone() würde die Shader-Erweiterung nicht übernehmen.
  const skinMaterial = useMemo(() => {
    const m = realistic
      ? createSkinMaterial({ mode: 'genital', color: tone.shaft, accent: tone.shaft, sss: 0.7 })
      : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, transparent, opacity, depthWrite: !transparent });
    m.side = THREE.DoubleSide;
    return m;
  }, [realistic, transparent, opacity, tone.shaft]);
  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => () => skinMaterial.dispose(), [skinMaterial]);

  return (
    <group>
      <mesh geometry={bodyGeo} material={material} renderOrder={transparent ? 2 : 0} />
      {skinGeo && <mesh geometry={skinGeo} material={skinMaterial} renderOrder={transparent ? 3 : 0} />}
    </group>
  );
}
