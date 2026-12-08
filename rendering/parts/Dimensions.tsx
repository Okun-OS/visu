'use client';
/**
 * Maßlinien und Messringe. Alle Positionen stammen aus derselben Geometrie wie das Modell,
 * Beschriftungen aus den Modellkennzahlen. Die Darstellung verändert keine Messwerte.
 */
import { Label } from './Label';
import { Line } from '@react-three/drei';
import { useMemo } from 'react';
import type { ModelMetrics } from '@/domain/model/metrics';
import { formatLength, type LengthUnit } from '@/domain/units';
import type { CameraMode } from '@/domain/comparison/comparison';
import type { ModelMeshes } from '../geometry/mesh';

const RING_COLORS = { base: '#f2b84b', mid: '#4fd1c5', distal: '#7aa7ff' } as const;
const RING_LABEL = { base: 'Basis', mid: 'Mitte', distal: 'distal' } as const;

function toPoints(arr: Float32Array, close = false): [number, number, number][] {
  const pts: [number, number, number][] = [];
  for (let i = 0; i < arr.length; i += 3) pts.push([arr[i]!, arr[i + 1]!, arr[i + 2]!]);
  if (close && pts[0]) pts.push(pts[0]);
  return pts;
}

export function Dimensions({
  meshes,
  metrics,
  unit,
  view,
  showCenterline,
  labels = true,
  compact = false,
}: {
  meshes: ModelMeshes;
  metrics: ModelMetrics;
  unit: LengthUnit;
  view: CameraMode;
  showCenterline: boolean;
  labels?: boolean;
  compact?: boolean;
}) {
  const tip = meshes.tip;
  const maxR = Math.max(...metrics.crossSections.map((c) => Math.max(c.widthMm, c.heightMm)), metrics.glansCircumferenceMm / Math.PI) / 2;

  const lengthLine = useMemo(() => {
    const len = Math.hypot(tip[0], tip[1], tip[2]) || 1;
    const d: [number, number, number] = [tip[0] / len, tip[1] / len, tip[2] / len];
    // Versatz senkrecht zur Sehne, bevorzugt dorsal (+Y); in der Draufsicht seitlich (+Z).
    const pref: [number, number, number] = view === 'top' ? [0, 0, -1] : [0, 1, 0];
    const dot = pref[0] * d[0] + pref[1] * d[1] + pref[2] * d[2];
    let o: [number, number, number] = [pref[0] - dot * d[0], pref[1] - dot * d[1], pref[2] - dot * d[2]];
    const ol = Math.hypot(...o) || 1;
    o = [o[0] / ol, o[1] / ol, o[2] / ol];
    const k = maxR + 14;
    const a: [number, number, number] = [o[0] * k, o[1] * k, o[2] * k];
    const b: [number, number, number] = [tip[0] + o[0] * k, tip[1] + o[1] * k, tip[2] + o[2] * k];
    const ext = (p: [number, number, number], from: number, to: number) =>
      [
        [p[0] + o[0] * from, p[1] + o[1] * from, p[2] + o[2] * from],
        [p[0] + o[0] * to, p[1] + o[1] * to, p[2] + o[2] * to],
      ] as [number, number, number][];
    return {
      main: [a, b] as [number, number, number][],
      extA: ext([0, 0, 0], maxR + 4, k + 4),
      extB: ext([tip[0], tip[1], tip[2]], 4, k + 4),
      mid: [(a[0] + b[0]) / 2 + o[0] * 7, (a[1] + b[1]) / 2 + o[1] * 7, (a[2] + b[2]) / 2 + o[2] * 7] as [number, number, number],
    };
  }, [tip, maxR, view]);

  const rings = useMemo(() => meshes.measureRings.map((r) => ({ ...r, pts: toPoints(r.points, true) })), [meshes]);
  const center = useMemo(() => toPoints(meshes.centerline), [meshes]);
  const rim = useMemo(() => toPoints(meshes.rimLoop, true), [meshes]);
  const hidden = metrics.hiddenLengthMm;

  return (
    <group>
      <Line points={lengthLine.main} color="#e8ecf3" lineWidth={1.6} />
      <Line points={lengthLine.extA} color="#e8ecf3" lineWidth={1} transparent opacity={0.6} />
      <Line points={lengthLine.extB} color="#e8ecf3" lineWidth={1} transparent opacity={0.6} />
      {rings.map((r) => (
        <Line key={r.position} points={r.pts} color={RING_COLORS[r.position]} lineWidth={2} depthTest={false} renderOrder={10} />
      ))}
      <Line points={rim} color="#e8ecf3" lineWidth={1} transparent opacity={0.35} />
      {showCenterline && <Line points={center} color="#f2727f" lineWidth={1.2} dashed dashSize={3} gapSize={2} depthTest={false} renderOrder={11} />}
      {hidden > 0 && (
        <Line points={[[0, 0, 0], [-hidden, 0, 0]]} color="#f2727f" lineWidth={1.4} dashed dashSize={2} gapSize={2} depthTest={false} />
      )}
      {labels && (
        <>
          <Label position={lengthLine.mid}>
            <div className="dim-label" data-testid="dim-length">
              {formatLength(metrics.visibleChordMm, unit)}
              <span>gerade</span>
            </div>
          </Label>
          {view !== 'front' &&
            !compact &&
            rings.map((r) => {
              // Beschriftung unterhalb des Rings (ventral bzw. in der Draufsicht seitlich), damit sie die Länge nicht verdeckt.
              const p = view === 'top' ? r.pts.reduce((a, b) => (b[2] > a[2] ? b : a)) : r.pts.reduce((a, b) => (b[1] < a[1] ? b : a));
              const pos: [number, number, number] = view === 'top' ? [p[0], p[1], p[2] + 10] : [p[0], p[1] - 10, p[2]];
              return (
                <Label key={r.position} position={pos}>
                  <div className="dim-label ring" style={{ borderColor: RING_COLORS[r.position] }}>
                    {formatLength(metrics.crossSections.find((c) => c.position === r.position)!.circumferenceMm, unit)}
                    <span>Umfang {RING_LABEL[r.position]}</span>
                  </div>
                </Label>
              );
            })}
          {hidden > 0 && (
            <Label position={[-hidden / 2, -8, 0]}>
              <div className="dim-label hidden-part">
                {formatLength(hidden, unit)}
                <span>Fettpolster</span>
              </div>
            </Label>
          )}
        </>
      )}
    </group>
  );
}
