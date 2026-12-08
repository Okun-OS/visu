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
  /** Venenzeichnung 0 … 1 (nur Darstellung). */
  veins?: number;
  /** Eichelfarbe −1 (blasser) … +1 (kräftiger gerötet). */
  glansTone?: number;
}

/** Synthetisches anatomisches Modell. Material verändert keine Geometrie (nur Shading). */
export function AnatomicalModel({ meshes, skin, medical, tint, opacity = 1, wireframe, veins = 0.5, glansTone = 0 }: AnatomicalModelProps) {
  const tone = skinTone(skin);
  const shaftColor = tint ?? (medical ? MEDICAL_COLORS.shaft : tone.shaft);
  // Eichelfarbe: blasser (Richtung Schafthaut) oder kräftiger gerötet – nur Darstellung
  const toned = useMemo(() => {
    const g = new THREE.Color(tone.glans);
    if (glansTone >= 0) g.lerp(new THREE.Color('#a33f3c'), 0.45 * glansTone);
    else g.lerp(new THREE.Color(tone.shaft), -0.65 * glansTone);
    return `#${g.getHexString()}`;
  }, [tone.glans, tone.shaft, glansTone]);
  const glansColor = tint ?? (medical ? MEDICAL_COLORS.glans : toned);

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
    if (realistic) return createSkinMaterial({ mode: 'genital', color: tone.shaft, accent: tone.glans, sss: 0.7, veins });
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
  }, [realistic, transparent, opacity, wireframe, tone.shaft, tone.glans, veins]);
  // Vorhaut: eigenes Material (doppelseitig); clone() würde die Shader-Erweiterung nicht übernehmen.
  const skinMaterial = useMemo(() => {
    const m = realistic
      ? createSkinMaterial({ mode: 'genital', color: tone.shaft, accent: tone.shaft, sss: 0.7, veins })
      : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, transparent, opacity, depthWrite: !transparent });
    m.side = THREE.DoubleSide;
    return m;
  }, [realistic, transparent, opacity, tone.shaft, veins]);
  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => () => skinMaterial.dispose(), [skinMaterial]);

  return (
    <group>
      <mesh geometry={bodyGeo} material={material} renderOrder={transparent ? 2 : 0} />
      {skinGeo && <mesh geometry={skinGeo} material={skinMaterial} renderOrder={transparent ? 3 : 0} />}
    </group>
  );
}
