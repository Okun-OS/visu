'use client';
/**
 * Veranschaulichung „Wie viele Handbreiten?“: dünne Ringe an den Grenzen je einer Handbreite entlang der Mittellinie
 * (ANSUR II, siehe domain/comparison/hands.ts), beginnend an der Basis, mit Nummer bzw. Rest. Keine Füllung – die Haut
 * bleibt vollständig sichtbar. Reine Darstellung – Geometrie und Maße des Modells bleiben unverändert.
 */
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { centerlineFrame } from '@/domain/model/centerline';
import type { ModelProfile } from '@/domain/model/profile';
import { handCount, handsForDisplay } from '@/domain/comparison/hands';
import { Label } from './Label';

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

/** Dünner Ring um die Mittellinie an Stelle s. */
function ring(profile: ModelProfile, s: number, r: number): THREE.TubeGeometry {
  const f = centerlineFrame(profile.spec, s);
  const pts: THREE.Vector3[] = [];
  for (let k = 0; k < 64; k++) {
    const a = (k / 64) * Math.PI * 2;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    pts.push(new THREE.Vector3(f.p[0] + r * (c * f.u[0] + sn * f.w[0]), f.p[1] + r * (c * f.u[1] + sn * f.w[1]), f.p[2] + r * (c * f.u[2] + sn * f.w[2])));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 64, 1.1, 8, true);
}

const defaultFormat = (n: number) => handsForDisplay(n).toFixed(2);

export function HandBands({ profile, breadthMm, color, format = defaultFormat }: { profile: ModelProfile; breadthMm: number; color: string; format?: (n: number) => string }) {
  const L = profile.spec.length;
  const count = handCount(L, breadthMm);
  const bands = useMemo(() => {
    const out: { rings: THREE.TubeGeometry[]; label: [number, number, number]; text: string }[] = [];
    const n = Math.ceil(count.hands - 1e-9);
    for (let i = 0; i < n; i++) {
      const s0 = i * breadthMm;
      const s1 = Math.min(L, (i + 1) * breadthMm);
      if (s1 - s0 < 2) continue;
      const r = maxRadius(profile, s0, s1) + 3;
      const partial = i >= count.full;
      const fm = centerlineFrame(profile.spec, (s0 + s1) / 2);
      const d = r + 14;
      out.push({
        // Ring am Anfang jeder Hand; zusätzlich am Ende der letzten vollen Hand (der Rest endet an der Spitze)
        rings: [ring(profile, Math.max(0.5, s0), r), ...(!partial && i === count.full - 1 ? [ring(profile, s1, r)] : [])],
        label: [fm.p[0] + fm.u[0] * d, fm.p[1] + fm.u[1] * d, fm.p[2] + fm.u[2] * d],
        text: partial ? `+${format(count.hands - count.full)}` : String(i + 1),
      });
    }
    return out;
  }, [profile, breadthMm, L, count.hands, count.full, format]);
  useEffect(() => () => bands.forEach((b) => b.rings.forEach((g) => g.dispose())), [bands]);

  const material = useMemo(() => new THREE.MeshStandardMaterial({ color, roughness: 0.5 }), [color]);
  useEffect(() => () => material.dispose(), [material]);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => invalidate(), [bands, invalidate]);

  return (
    <group>
      {bands.map((b, i) => (
        <group key={i}>
          {b.rings.map((g, k) => (
            <mesh key={k} geometry={g} material={material} />
          ))}
          <Label position={b.label} testId="hand-band-label">
            <div className="dim-label hand" style={{ borderColor: color }}>
              {b.text}
            </div>
          </Label>
        </group>
      ))}
    </group>
  );
}
