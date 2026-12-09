'use client';
/**
 * Querschnitt-Scheiben: die tatsächliche Querschnittsform mehrerer Modelle an derselben Messposition (Basis, Schaftmitte,
 * unter der Eichel), konzentrisch übereinander in der Ebene senkrecht zur Längsachse. Umriss als Ring, Fläche leicht
 * gefüllt (Legende mit Umfang und Breite × Höhe außerhalb des Bildes). Blick von vorne: rechts der Person erscheint links.
 */
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import type { ModelProfile } from '@/domain/model/profile';

export interface SectionItem {
  key: string;
  profile: ModelProfile;
  /** Bogenlänge der Messposition (mm). */
  sMm: number;
  color: string;
}

const SAMPLES = 128;

/** Umriss in Bildkoordinaten (w = lateral → Z, u = dorsal → Y). */
function outline(profile: ModelProfile, s: number): { w: number; u: number }[] {
  const pts: { w: number; u: number }[] = [];
  for (let i = 0; i < SAMPLES; i++) pts.push(profile.localOffset(s, (i / SAMPLES) * Math.PI * 2));
  return pts;
}

export function sectionBounds(items: SectionItem[]): { min: [number, number, number]; max: [number, number, number] } {
  let r = 10;
  for (const it of items) for (const p of outline(it.profile, it.sMm)) r = Math.max(r, Math.abs(p.w), Math.abs(p.u));
  return { min: [-5, -r - 25, -r - 25], max: [5, r + 30, r + 25] };
}

export function CrossSectionRings({ items }: { items: SectionItem[] }) {
  const shapes = useMemo(
    () =>
      items.map((it, i) => {
        const pts = outline(it.profile, it.sMm);
        // Punkte direkt in der Y-Z-Ebene (x = 0)
        const v3 = pts.map((p) => new THREE.Vector3(0, p.u, p.w));
        const line = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(v3, true), SAMPLES, 0.45, 6, true);
        const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(p.w, p.u)));
        const fill = new THREE.ShapeGeometry(shape, 1);
        return { line, fill, color: it.color, key: it.key, i };
      }),
    [items],
  );
  useEffect(
    () => () =>
      shapes.forEach((s) => {
        s.line.dispose();
        s.fill.dispose();
      }),
    [shapes],
  );
  const invalidate = useThree((st) => st.invalidate);
  useEffect(() => invalidate(), [shapes, invalidate]);

  return (
    <group>
      {shapes.map((s, i) => (
        <group key={s.key}>
          <mesh geometry={s.line} renderOrder={3}>
            <meshBasicMaterial color={s.color} />
          </mesh>
          {/* Shape liegt in X-Y (w, u) → um −90° um Y drehen: (w, u, 0) → (0, u, w) */}
          <mesh geometry={s.fill} rotation={[0, -Math.PI / 2, 0]} position={[-0.2 - i * 0.05, 0, 0]} renderOrder={1}>
            <meshBasicMaterial color={s.color} transparent opacity={0.1} depthWrite={false} side={THREE.DoubleSide} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
