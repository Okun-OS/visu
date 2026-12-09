'use client';
import { Label } from './Label';
import { Environment, Lightformer, Line } from '@react-three/drei';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { CameraMode } from '@/domain/comparison/comparison';
import type { ReferenceObject } from '@/domain/comparison/references';
import { formatLength, type LengthUnit } from '@/domain/units';

export interface Bounds {
  min: [number, number, number];
  max: [number, number, number];
}

/** Studiobeleuchtung ohne externe Ressourcen (Lightformer statt HDR-Dateien). */
export function Lighting({ medical }: { medical: boolean }) {
  return (
    <>
      <ambientLight intensity={medical ? 0.7 : 0.28} />
      <hemisphereLight args={['#ffffff', '#3a3f4a', medical ? 0.6 : 0.45]} />
      <directionalLight position={[140, 220, 180]} intensity={medical ? 1.1 : 1.7} />
      <directionalLight position={[-160, 90, -140]} intensity={medical ? 0.3 : 0.9} color="#cfe3ff" />
      <directionalLight position={[60, -120, 160]} intensity={0.35} color="#ffe6d6" />
      {!medical && (
        <Environment resolution={128} frames={1}>
          <Lightformer form="rect" intensity={2.2} position={[0, 5, 6]} scale={[10, 4, 1]} />
          <Lightformer form="rect" intensity={1.2} position={[-6, 2, -4]} scale={[4, 6, 1]} color="#d6e6ff" />
          <Lightformer form="circle" intensity={0.6} position={[6, 0, 2]} scale={4} />
        </Environment>
      )}
    </>
  );
}

/** Millimeter-Raster in der zur Ansicht passenden Ebene. */
export function MeasureGrid({ view, bounds, unit }: { view: CameraMode; bounds: Bounds; unit: LengthUnit }) {
  const { minor, major, labels } = useMemo(() => {
    const pad = 40;
    // Rasterweite passend zur Szenengröße (Körperansicht vs. Modellansicht)
    const span = Math.max(bounds.max[0] - bounds.min[0], bounds.max[1] - bounds.min[1], bounds.max[2] - bounds.min[2]);
    const step = unit === 'in' ? (span > 600 ? 25.4 * 2 : 25.4 / 4) : span > 1200 ? 50 : span > 500 ? 20 : 10;
    const majorEvery = unit === 'in' ? (span > 600 ? 6 : 4) : span > 1200 ? 4 : 5;
    // Ebene: Achsen (u,v) und feste Koordinate w
    const axes: { u: 0 | 1 | 2; v: 0 | 1 | 2; w: 0 | 1 | 2; wVal: number } =
      view === 'front'
        ? { u: 2, v: 1, w: 0, wVal: bounds.min[0] - 30 }
        : view === 'top'
          ? { u: 0, v: 2, w: 1, wVal: bounds.min[1] - 30 }
          : view === 'side'
            ? { u: 0, v: 1, w: 2, wVal: bounds.min[2] - 30 }
            : { u: 0, v: 2, w: 1, wVal: bounds.min[1] - 20 };
    const uMin = Math.floor((bounds.min[axes.u] - pad) / step) * step;
    const uMax = Math.ceil((bounds.max[axes.u] + pad) / step) * step;
    const vMin = Math.floor((bounds.min[axes.v] - pad) / step) * step;
    const vMax = Math.ceil((bounds.max[axes.v] + pad) / step) * step;
    const minorPts: number[] = [];
    const majorPts: number[] = [];
    const lbl: { pos: [number, number, number]; text: string }[] = [];
    const push = (arr: number[], u: number, v: number) => {
      const p = [0, 0, 0];
      p[axes.u] = u;
      p[axes.v] = v;
      p[axes.w] = axes.wVal;
      arr.push(p[0]!, p[1]!, p[2]!);
    };
    const isMajor = (x: number) => Math.abs(Math.round(x / step) % majorEvery) === 0;
    for (let u = uMin; u <= uMax + 1e-6; u += step) {
      const arr = isMajor(u) ? majorPts : minorPts;
      push(arr, u, vMin);
      push(arr, u, vMax);
      if (isMajor(u) && axes.u === 0 && u >= 0 && (view === 'side' || view === 'top')) {
        const p: [number, number, number] = [0, 0, 0];
        p[axes.u] = u;
        p[axes.v] = vMin + 4;
        p[axes.w] = axes.wVal;
        lbl.push({ pos: p, text: formatLength(u, unit === 'in' ? 'in' : 'cm', { decimals: 0 }) });
        if (lbl.length > 30) break;
      }
    }
    for (let v = vMin; v <= vMax + 1e-6; v += step) {
      const arr = isMajor(v) ? majorPts : minorPts;
      push(arr, uMin, v);
      push(arr, uMax, v);
    }
    const g = (pts: number[]) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      return geo;
    };
    return { minor: g(minorPts), major: g(majorPts), labels: lbl.slice(0, 40) };
  }, [view, bounds, unit]);
  // Raster wird bei jeder Änderung der Hüllbox neu erzeugt (z. B. beim Verschieben): alte Puffer freigeben
  useEffect(
    () => () => {
      minor.dispose();
      major.dispose();
    },
    [minor, major],
  );

  return (
    <group>
      <lineSegments geometry={minor}>
        <lineBasicMaterial color="#7f8aa0" transparent opacity={0.13} depthWrite={false} />
      </lineSegments>
      <lineSegments geometry={major}>
        <lineBasicMaterial color="#9aa5b8" transparent opacity={0.32} depthWrite={false} />
      </lineSegments>
      {labels.map((l) => (
        <Label key={l.text + l.pos.join(',')} position={l.pos}>
          <div className="grid-label">{l.text}</div>
        </Label>
      ))}
    </group>
  );
}

/** Radialer Verlauf (Alpha) für den Hautübergang an der Basis – einmalig erzeugt. */
let radialAlpha: THREE.Texture | null = null;
function getRadialAlpha(): THREE.Texture {
  if (radialAlpha) return radialAlpha;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, '#ffffff');
  grd.addColorStop(0.55, '#d0d0d0');
  grd.addColorStop(1, '#000000');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  radialAlpha = new THREE.CanvasTexture(c);
  return radialAlpha;
}

/**
 * Basisebene (Messbeginn am Körper) bei x = 0.
 * Realistisch: weicher Hautübergang (verdeckt die Schnittfläche); medizinisch: transparente Ebene.
 */
export function BasePlane({ radius, medical, skinColor }: { radius: number; medical: boolean; skinColor?: string }) {
  const ring = useMemo(() => {
    const pts: [number, number, number][] = [];
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      pts.push([0, Math.cos(a) * radius, Math.sin(a) * radius]);
    }
    return pts;
  }, [radius]);
  const alpha = useMemo(() => (medical || !skinColor ? null : getRadialAlpha()), [medical, skinColor]);
  return (
    <group>
      {alpha && skinColor ? (
        <mesh rotation={[0, Math.PI / 2, 0]} position={[-0.2, 0, 0]}>
          <circleGeometry args={[radius * 1.15, 64]} />
          <meshStandardMaterial color={skinColor} roughness={0.7} alphaMap={alpha} transparent depthWrite={false} side={THREE.DoubleSide} />
        </mesh>
      ) : (
        <mesh rotation={[0, Math.PI / 2, 0]} position={[-0.3, 0, 0]}>
          <circleGeometry args={[radius, 64]} />
          <meshBasicMaterial color="#7aa7ff" transparent opacity={0.08} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      )}
      <Line points={ring} color="#9aa5b8" lineWidth={1} dashed dashSize={3} gapSize={3} transparent opacity={medical ? 0.6 : 0.35} />
    </group>
  );
}

/** Referenzobjekt mit genormten Maßen. Platzierung erfolgt durch den Aufrufer. */
export function ReferenceObject3D({ obj, unit }: { obj: ReferenceObject; unit: LengthUnit }) {
  const d = obj.dimensionsMm;
  const label = obj.kind === 'sphere' || obj.kind === 'cylinder' ? `Ø ${formatLength(d[0]!, unit)}` : `${formatLength(d[0]!, unit)} × ${formatLength(d[1]!, unit)}`;
  return (
    <group>
      {obj.kind === 'box' && (
        <mesh position={[d[0]! / 2, 0, 0]}>
          <boxGeometry args={[d[0]!, d[1]!, Math.max(d[2]!, 0.4)]} />
          <meshStandardMaterial color={obj.color} roughness={0.6} />
        </mesh>
      )}
      {obj.kind === 'ruler' && <Ruler3D lengthMm={d[0]!} widthMm={d[1]!} />}
      {obj.kind === 'cylinder' && (
        <mesh position={[d[0]! / 2, 0, 0]} rotation={d[1]! > d[0]! ? [0, 0, Math.PI / 2] : [Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[d[0]! / 2, d[0]! / 2, d[1]!, 48]} />
          <meshStandardMaterial color={obj.color} roughness={0.35} metalness={0.4} />
        </mesh>
      )}
      {obj.kind === 'sphere' && (
        <mesh position={[d[0]! / 2, 0, 0]}>
          <sphereGeometry args={[d[0]! / 2, 48, 32]} />
          <meshStandardMaterial color={obj.color} roughness={0.5} />
        </mesh>
      )}
      <Label position={[Math.max(d[0]!, 10) / 2, -((obj.kind === 'box' || obj.kind === 'ruler' ? d[1]! : d[0]!) / 2) - 9, 0]}>
        <div className="dim-label ref">
          {obj.label}
          <span>{label}</span>
        </div>
      </Label>
    </group>
  );
}

function Ruler3D({ lengthMm, widthMm }: { lengthMm: number; widthMm: number }) {
  const ticks = useMemo(() => {
    const pts: number[] = [];
    for (let mm = 0; mm <= lengthMm; mm++) {
      const h = mm % 10 === 0 ? 8 : mm % 5 === 0 ? 5.5 : 3.5;
      pts.push(mm, widthMm / 2, 1.1, mm, widthMm / 2 - h, 1.1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, [lengthMm, widthMm]);
  return (
    <group>
      <mesh position={[lengthMm / 2, 0, 0]}>
        <boxGeometry args={[lengthMm + 6, widthMm, 2]} />
        <meshStandardMaterial color="#e8e2cf" roughness={0.7} />
      </mesh>
      <lineSegments geometry={ticks}>
        <lineBasicMaterial color="#222" />
      </lineSegments>
    </group>
  );
}
