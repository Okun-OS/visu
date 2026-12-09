'use client';
/**
 * Versetzte Beschriftungen im 3D-Vergleich: projiziert die Ankerpunkte in Bildschirm-Pixel und verteilt
 * überlappende Beschriftungen auf Ebenen übereinander (`staggerLevels`). Läuft nur, wenn ein Bild gerendert
 * wird (Kamera, Verschieben, Größe) und aktualisiert den Zustand nur bei Änderungen.
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { staggerLevels } from '@/domain/comparison/lineup';

export interface LabelSize {
  w: number;
  h: number;
}

/**
 * Geschätzte Größe einer Beschriftung (`.dim-label`, erste Zeile 12 px fett, weitere 10–11 px) in Pixeln.
 * Mit `maxW` werden längere Zeilen umbrochen (Beschriftung mit `white-space: normal` und dieser Höchstbreite).
 */
export function estimateLabelSize(lines: readonly string[], maxW?: number, wrap = true): LabelSize {
  const pad = 22;
  const widths = lines.map((l, i) => l.length * (i === 0 ? 7 : 5.9));
  const inner = maxW && wrap ? maxW - pad : Infinity;
  const w = Math.min(Math.max(...widths, 24) + pad, maxW ?? Infinity);
  const h = 8 + widths.reduce((s, tw, i) => s + (i === 0 ? 15 : 13) * Math.max(1, Math.ceil(tw / inner)), 0);
  return { w, h };
}

/** Abstand der Unterkante einer Beschriftung über ihrem Ankerpunkt (px). */
export const LABEL_LIFT_PX = 6;
const GAP_PX = 4;

/** CSS-Verschiebung für eine Beschriftung auf Ebene `level` (Unterkante über dem Anker). */
export function labelShift(level: number, size: LabelSize): string {
  return `translateY(calc(-50% - ${LABEL_LIFT_PX + level * (size.h + GAP_PX)}px))`;
}

export function useLabelLevels(anchors: readonly (readonly [number, number, number])[], sizes: readonly LabelSize[]): number[] {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const [levels, setLevels] = useState<number[]>([]);
  const last = useRef('');
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    const boxes = anchors.map((a, i) => {
      v.set(a[0], a[1], a[2]).project(camera);
      const s = sizes[i] ?? { w: 80, h: 30 };
      return { x: ((v.x + 1) / 2) * size.width, y: ((1 - v.y) / 2) * size.height - LABEL_LIFT_PX, w: s.w, h: s.h };
    });
    const lv = staggerLevels(boxes, GAP_PX);
    const key = lv.join(',');
    if (key !== last.current) {
      last.current = key;
      setLevels(lv);
    }
  });
  return levels;
}
