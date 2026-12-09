'use client';
/**
 * Sanfter Übergang eines Modells bei Maßänderung (z. B. erigiert ⇄ schlaff) und beim Erscheinen.
 *
 * Reine Darstellung: Die Geometrie ist immer bereits die **endgültige**, maßtreue Form. Während des Übergangs wird sie
 * nur vorübergehend skaliert (Längsachse X: alte ÷ neue Länge, quer: alter ÷ neuer Umfang) und die Pose (Neigung)
 * interpoliert – am Ende steht exakt das berechnete Modell. Bei „Bewegung reduzieren“ (Systemeinstellung) entfällt
 * die Animation.
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef, type ReactNode } from 'react';
import type * as THREE from 'three';

const DURATION_MS = 750;

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

const ease = (t: number) => 1 - Math.pow(1 - t, 3);

interface Anim {
  start: number;
  sx0: number;
  sr0: number;
  e0: number;
  e1: number;
}

export function ModelTransition({ length, girth, elevation, enabled, children }: { length: number; girth: number; elevation: number; enabled: boolean; children: ReactNode }) {
  const outer = useRef<THREE.Group>(null);
  const inner = useRef<THREE.Group>(null);
  const prev = useRef<{ length: number; girth: number; elevation: number } | null>(null);
  const anim = useRef<Anim | null>(null);
  const invalidate = useThree((s) => s.invalidate);

  useEffect(() => {
    const p = prev.current;
    prev.current = { length, girth, elevation };
    if (!enabled || prefersReducedMotion()) {
      anim.current = null;
      return;
    }
    if (!p) {
      // Erscheinen: aus der Basis heraus wachsen
      anim.current = { start: performance.now(), sx0: 0.02, sr0: 0.55, e0: elevation, e1: elevation };
    } else if (Math.abs(p.length - length) > 0.05 || Math.abs(p.girth - girth) > 0.05 || Math.abs(p.elevation - elevation) > 1e-4) {
      // Aktuellen Zwischenstand als Ausgang nehmen (bei schnellem Umschalten kein Sprung)
      const g = inner.current;
      const curSx = g ? g.scale.x : 1;
      const curSr = g ? g.scale.y : 1;
      const curE = outer.current ? outer.current.rotation.z : p.elevation;
      anim.current = {
        start: performance.now(),
        sx0: (curSx * p.length) / Math.max(length, 1e-3),
        sr0: (curSr * p.girth) / Math.max(girth, 1e-3),
        e0: curE,
        e1: elevation,
      };
    } else return;
    // Startzustand sofort setzen (kein Aufblitzen der Endform vor dem ersten Animationsbild)
    const a = anim.current;
    inner.current?.scale.set(a.sx0, a.sr0, a.sr0);
    if (outer.current) outer.current.rotation.z = a.e0;
    invalidate();
  }, [length, girth, elevation, enabled, invalidate]);

  useFrame(() => {
    const a = anim.current;
    const g = inner.current;
    const o = outer.current;
    if (!g || !o) return;
    if (!a) {
      g.scale.set(1, 1, 1);
      o.rotation.z = elevation;
      return;
    }
    const t = Math.min(1, (performance.now() - a.start) / DURATION_MS);
    const k = ease(t);
    const sx = a.sx0 + (1 - a.sx0) * k;
    const sr = a.sr0 + (1 - a.sr0) * k;
    g.scale.set(sx, sr, sr);
    o.rotation.z = a.e0 + (a.e1 - a.e0) * k;
    if (t >= 1) anim.current = null;
    else invalidate();
  });

  return (
    <group ref={outer} rotation={[0, 0, elevation]}>
      <group ref={inner}>{children}</group>
    </group>
  );
}
