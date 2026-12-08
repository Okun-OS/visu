'use client';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { Appearance } from '@/domain/measurement/schema';
import { buildScrotum } from '../geometry/scrotum';
import { createSkinMaterial } from '../materials/skin';
import { MEDICAL_COLORS, skinTone } from '../skin';
import { toBufferGeometry } from '../toThree';

/** Hodensack (Darstellung). Hängt unabhängig von der Pose des Penis. */
export function Scrotum({ appearance, baseCircumferenceMm, medical }: { appearance: Appearance; baseCircumferenceMm: number; medical: boolean }) {
  const tone = skinTone(appearance.skinTone);
  const mesh = useMemo(
    () => buildScrotum({ baseCircumferenceMm, scale: appearance.scrotumScale ?? 1, hang: appearance.scrotumHang ?? 0.4 }),
    [baseCircumferenceMm, appearance.scrotumScale, appearance.scrotumHang],
  );
  // Skrotalhaut ist meist etwas dunkler und rötlicher pigmentiert als die Schafthaut (Darstellungsannahme).
  const color = useMemo(() => new THREE.Color(tone.shaft).lerp(new THREE.Color(tone.glans), 0.25).multiplyScalar(0.82).getStyle(), [tone.shaft, tone.glans]);
  const geometry = useMemo(() => toBufferGeometry(mesh, color, color), [mesh, color]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const material = useMemo(
    () =>
      medical
        ? new THREE.MeshStandardMaterial({ color: MEDICAL_COLORS.foreskin, roughness: 0.8, transparent: true, opacity: 0.45, depthWrite: false })
        : createSkinMaterial({ mode: 'scrotum', color, sss: 0.6 }),
    [medical, color],
  );
  useEffect(() => () => material.dispose(), [material]);
  return <mesh geometry={geometry} material={material} renderOrder={medical ? 1 : 0} />;
}
