'use client';
/**
 * Maßband am Modell: ein gelbes Band mit Skala liegt seitlich entlang der Mittellinie (von der Basis bis zur Spitze,
 * also die sichtbare Bogenlänge) und rollt sich beim Einblenden bzw. bei Längenänderung ab. Am Ende zeigt eine
 * Beschriftung die Länge. Skala in cm (mm-Striche) oder inch (1/8-Striche), passend zur gewählten Einheit.
 * Reine Darstellung – keine Maße werden verändert. Bei „Bewegung reduzieren“ erscheint das Band ohne Animation.
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { centerlineFrame } from '@/domain/model/centerline';
import type { ModelProfile } from '@/domain/model/profile';
import type { LengthUnit } from '@/domain/units';
import { Label } from './Label';
import { prefersReducedMotion } from './ModelTransition';

/** Länge der Skala auf der Textur (mm); längere Modelle sind nicht plausibel. */
export const TAPE_MM = 400;
const PX_PER_MM = 8;
const WIDTH_MM = 9;
const SEGMENTS = 96;
const UNROLL_MS = 900;

const textures = new Map<LengthUnit, THREE.CanvasTexture>();

/** Gemeinsame Skalen-Textur (je Einheit einmal erzeugt), auch für das Maßband am Fuß. */
export function tapeTexture(unit: LengthUnit): THREE.CanvasTexture {
  const cached = textures.get(unit);
  if (cached) return cached;
  const c = document.createElement('canvas');
  c.width = TAPE_MM * PX_PER_MM;
  c.height = 96;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f2c230';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#1f1a10';
  g.strokeStyle = '#1f1a10';
  g.font = 'bold 30px system-ui, sans-serif';
  g.textAlign = 'center';
  if (unit === 'in') {
    const step = 25.4 / 8;
    for (let i = 0; i * step <= TAPE_MM; i++) {
      const x = i * step * PX_PER_MM;
      const len = i % 8 === 0 ? 52 : i % 4 === 0 ? 38 : i % 2 === 0 ? 26 : 16;
      g.fillRect(x - 1, 0, 2, len);
      if (i % 8 === 0 && i > 0) g.fillText(String(i / 8), x, 86);
    }
  } else {
    for (let mm = 0; mm <= TAPE_MM; mm++) {
      const x = mm * PX_PER_MM;
      const len = mm % 10 === 0 ? 50 : mm % 5 === 0 ? 34 : 18;
      g.fillRect(x - 1, 0, mm % 10 === 0 ? 3 : 2, len);
      if (mm % 10 === 0 && mm > 0) g.fillText(String(mm / 10), x, 86);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  textures.set(unit, t);
  return t;
}

/** Seitlicher Abstand der Oberfläche von der Mittellinie an Stelle s (Richtung `side` · w). */
function lateralRadius(profile: ModelProfile, s: number, side: 1 | -1): number {
  let r = 0;
  for (let a = 0; a < 24; a++) {
    const o = profile.localOffset(s, (a / 24) * Math.PI * 2);
    if (o.w * side > r && Math.abs(o.u) < Math.abs(o.w)) r = o.w * side;
  }
  return r;
}

export function TapeMeasure({ profile, unit, side = 1, label }: { profile: ModelProfile; unit: LengthUnit; side?: 1 | -1; label?: string }) {
  const L = profile.spec.length;
  const geometry = useMemo(() => {
    const pos = new Float32Array((SEGMENTS + 1) * 2 * 3);
    const uv = new Float32Array((SEGMENTS + 1) * 2 * 2);
    const idx: number[] = [];
    for (let i = 0; i <= SEGMENTS; i++) {
      const s = (L * i) / SEGMENTS;
      const f = centerlineFrame(profile.spec, s);
      const r = lateralRadius(profile, Math.min(L - 0.5, Math.max(0.5, s)), side) + 1.4;
      for (let k = 0; k < 2; k++) {
        const v = (k === 0 ? -1 : 1) * (WIDTH_MM / 2);
        const j = (i * 2 + k) * 3;
        // Band liegt seitlich an (Normale = ±w), quer zur Längsachse entlang u (dorsal)
        pos[j] = f.p[0] + f.w[0] * r * side + f.u[0] * v;
        pos[j + 1] = f.p[1] + f.w[1] * r * side + f.u[1] * v;
        pos[j + 2] = f.p[2] + f.w[2] * r * side + f.u[2] * v;
        uv[(i * 2 + k) * 2] = s / TAPE_MM;
        uv[(i * 2 + k) * 2 + 1] = k === 0 ? 0 : 1;
      }
      if (i < SEGMENTS) {
        const a = i * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }, [profile, L, side]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const material = useMemo(() => new THREE.MeshStandardMaterial({ map: tapeTexture(unit), roughness: 0.55, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }), [unit]);
  useEffect(() => () => material.dispose(), [material]);

  // Abrollen: sichtbarer Anteil wächst von 0 auf die volle Länge
  const start = useRef(0);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    start.current = prefersReducedMotion() ? -Infinity : performance.now();
    invalidate();
  }, [geometry, invalidate]);
  useFrame(() => {
    const t = Math.min(1, (performance.now() - start.current) / UNROLL_MS);
    const k = 1 - Math.pow(1 - t, 3);
    geometry.setDrawRange(0, Math.max(0, Math.round(SEGMENTS * k)) * 6);
    if (t < 1) invalidate();
  });

  const end = centerlineFrame(profile.spec, L);
  const rEnd = lateralRadius(profile, Math.max(0.5, L - 3), side) + 1.4;
  const labelPos: [number, number, number] = [end.p[0] + end.t[0] * 14 + end.w[0] * rEnd * side, end.p[1] + end.t[1] * 14 + end.w[1] * rEnd * side, end.p[2] + end.t[2] * 14 + end.w[2] * rEnd * side];

  return (
    <group>
      <mesh geometry={geometry} material={material} renderOrder={4} />
      {label && (
        <Label position={labelPos} testId="tape-label">
          <div className="dim-label tape">{label}</div>
        </Label>
      )}
    </group>
  );
}
