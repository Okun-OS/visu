'use client';
/**
 * Veranschaulichung „Wie viele Handbreiten?“: durchscheinende Bänder entlang der Mittellinie, je eine
 * Handbreite (ANSUR II, siehe domain/comparison/hands.ts), beginnend an der Basis. Das letzte Band zeigt den Rest.
 * Reine Darstellung – keine Geometrie oder Maße des Modells werden verändert.
 */
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { centerlineFrame } from '@/domain/model/centerline';
import type { ModelProfile } from '@/domain/model/profile';
import { handCount, handsForDisplay } from '@/domain/comparison/hands';
import { Label } from './Label';

/** Lücke zwischen zwei Händen (mm), nur optisch. */
const GAP = 3;

function maxRadius(profile: ModelProfile, s0: number, s1: number): number {
  let r = 0;
  for (let k = 0; k <= 6; k++) {
    const s = s0 + ((s1 - s0) * k) / 6;
    for (let a = 0; a < 16; a++) {
      const o = profile.localOffset(s, (a / 16) * Math.PI * 2);
      r = Math.max(r, Math.hypot(o.u, o.w));
    }
  }
  return r;
}

const defaultFormat = (n: number) => handsForDisplay(n).toFixed(2);

export function HandBands({ profile, breadthMm, color, format = defaultFormat }: { profile: ModelProfile; breadthMm: number; color: string; format?: (n: number) => string }) {
  const L = profile.spec.length;
  const count = handCount(L, breadthMm);
  const bands = useMemo(() => {
    const out: { geometry: THREE.TubeGeometry; edges: THREE.TubeGeometry[]; mid: [number, number, number]; label: string; partial: boolean }[] = [];
    // Randring an Stelle s: dünner Kreis um die Mittellinie (zeigt Anfang/Ende einer Hand, ohne die Haut zu verdecken)
    const ring = (s: number, r: number) => {
      const f = centerlineFrame(profile.spec, s);
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k < 64; k++) {
        const a = (k / 64) * Math.PI * 2;
        pts.push(new THREE.Vector3(f.p[0] + r * (Math.cos(a) * f.u[0] + Math.sin(a) * f.w[0]), f.p[1] + r * (Math.cos(a) * f.u[1] + Math.sin(a) * f.w[1]), f.p[2] + r * (Math.cos(a) * f.u[2] + Math.sin(a) * f.w[2])));
      }
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 64, 1.1, 8, true);
    };
    const n = Math.ceil(count.hands - 1e-9);
    for (let i = 0; i < n; i++) {
      const s0 = i * breadthMm + GAP / 2;
      const s1 = Math.min(L, (i + 1) * breadthMm - GAP / 2);
      if (s1 - s0 < 2) continue;
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 12; k++) {
        const f = centerlineFrame(profile.spec, s0 + ((s1 - s0) * k) / 12);
        pts.push(new THREE.Vector3(...f.p));
      }
      const r = maxRadius(profile, s0, s1) + 6;
      const geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, r, 48, false);
      const fm = centerlineFrame(profile.spec, (s0 + s1) / 2);
      const top: [number, number, number] = [fm.p[0] + fm.u[0] * (r + 14), fm.p[1] + fm.u[1] * (r + 14), fm.p[2] + fm.u[2] * (r + 14)];
      const partial = i >= count.full;
      out.push({ geometry, edges: [ring(s0, r), ...(partial ? [] : [ring(s1, r)])], mid: top, label: partial ? `+${format(count.hands - count.full)}` : String(i + 1), partial });
    }
    return out;
  }, [profile, breadthMm, L, count.hands, count.full, format]);
  useEffect(
    () => () =>
      bands.forEach((b) => {
        b.geometry.dispose();
        b.edges.forEach((e) => e.dispose());
      }),
    [bands],
  );

  const material = useMemo(
    () => new THREE.MeshStandardMaterial({ color, roughness: 0.6, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide }),
    [color],
  );
  const partialMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color, roughness: 0.6, transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide }),
    [color],
  );
  const edgeMaterial = useMemo(() => new THREE.MeshStandardMaterial({ color, roughness: 0.5 }), [color]);
  useEffect(
    () => () => {
      material.dispose();
      partialMaterial.dispose();
      edgeMaterial.dispose();
    },
    [material, partialMaterial, edgeMaterial],
  );
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => invalidate(), [bands, invalidate]);

  return (
    <group>
      {bands.map((b, i) => (
        <group key={i}>
          <mesh geometry={b.geometry} material={b.partial ? partialMaterial : material} renderOrder={2} />
          {b.edges.map((e, k) => (
            <mesh key={k} geometry={e} material={edgeMaterial} />
          ))}
          <Label position={b.mid} testId="hand-band-label">
            <div className="dim-label hand" style={{ borderColor: color }}>
              {b.label}
            </div>
          </Label>
        </group>
      ))}
    </group>
  );
}
