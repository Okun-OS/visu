'use client';
/**
 * Neutraler, synthetischer Körperavatar im Gliederpuppen-Stil (keine anatomischen Details).
 * Dient ausschließlich der Proportionsdarstellung. Blickrichtung +X, oben +Y, rechts +Z.
 */
import { Line } from '@react-three/drei';
import { useMemo } from 'react';
import * as THREE from 'three';
import type { AvatarDimensions } from '@/domain/body/proportions';
import type { BodyHair } from '@/domain/measurement/schema';
import { formatLength, type LengthUnit } from '@/domain/units';
import type { Bounds } from './parts/Scenery';
import { Label } from './parts/Label';
import { useT } from '@/i18n';
import { currentTheme } from './palette';

type V3 = [number, number, number];

const UP = new THREE.Vector3(0, 1, 0);

function Limb({ a, b, r, material }: { a: V3; b: V3; r: number; material: THREE.Material }) {
  const { pos, quat, len } = useMemo(() => {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const d = vb.clone().sub(va);
    const len = d.length();
    return { pos: va.add(vb).multiplyScalar(0.5), quat: new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()), len };
  }, [a, b]);
  return (
    <mesh position={pos} quaternion={quat} material={material}>
      <capsuleGeometry args={[r, Math.max(0.1, len), 8, 24]} />
    </mesh>
  );
}

function Blob({ p, s, material }: { p: V3; s: V3; material: THREE.Material }) {
  return (
    <mesh position={p} scale={s} material={material}>
      <sphereGeometry args={[1, 40, 28]} />
    </mesh>
  );
}

const HAIR_DENSITY: Record<BodyHair, number> = { none: 0, light: 900, medium: 2400, dense: 5200 };

/** Prozedurale, dezente Haarstruktur (multiplikative Textur). */
function hairTexture(density: number): THREE.Texture | null {
  if (density === 0 || typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 256, 256);
  let seed = 12345;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.strokeStyle = 'rgba(40,28,20,0.55)';
  g.lineWidth = 0.8;
  for (let i = 0; i < density; i++) {
    const x = rnd() * 256;
    const y = rnd() * 256;
    const a = -Math.PI / 2 + (rnd() - 0.5) * 1.2;
    const l = 2 + rnd() * 3;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 3);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function avatarBounds(d: AvatarDimensions): Bounds {
  const w = Math.max(d.shoulderWidthMm, d.hipWidthMm) / 2 + 0.09 * d.heightMm * d.girth;
  return { min: [-0.12 * d.heightMm * d.girth, 0, -w], max: [0.14 * d.heightMm * d.girth + d.bellyMm, d.heightMm, w] };
}

/** x-Position der Körperoberfläche vorne auf Höhe der Basis. */
export function pubicFrontX(d: AvatarDimensions): number {
  return 0.058 * d.heightMm * d.girth + d.bellyMm * 0.25;
}

export function Avatar({ d, color, hair, unit, showDimensions, view }: { d: AvatarDimensions; color: string; hair: BodyHair; unit: LengthUnit; showDimensions: boolean; view: 'front' | 'side' | 'top' | 'free' }) {
  const H = d.heightMm;
  const g = d.girth;
  const tex = useMemo(() => hairTexture(HAIR_DENSITY[hair]), [hair]);
  const skin = useMemo(() => new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0 }), [color]);
  const hairy = useMemo(() => new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0, ...(tex ? { map: tex } : {}) }), [color, tex]);

  const hipZ = d.hipWidthMm * 0.26;
  const kneeY = d.legLengthMm * 0.52;
  const ankleY = 0.045 * H;
  const hipJointY = d.legLengthMm + 0.02 * H;
  const shY = d.shoulderHeightMm;
  const shZ = d.shoulderWidthMm / 2 - 0.02 * H;
  const armR = 0.026 * H * g * (1 + 0.25 * d.muscle);
  const thighR = 0.05 * H * g;
  const shinR = 0.033 * H * g;
  const elbowY = shY - 0.186 * H;
  const wristY = elbowY - 0.146 * H;
  const armOut = 0.035 * H;

  return (
    <group>
      {/* Beine */}
      {[-1, 1].map((s) => (
        <group key={s}>
          <Limb a={[0, ankleY, s * hipZ * 0.9]} b={[0, kneeY, s * hipZ * 0.95]} r={shinR} material={hairy} />
          <Limb a={[0, kneeY, s * hipZ * 0.95]} b={[0, hipJointY, s * hipZ]} r={thighR} material={hairy} />
          <Blob p={[0.035 * H, ankleY * 0.55, s * hipZ * 0.9]} s={[0.075 * H, 0.025 * H, 0.032 * H]} material={skin} />
        </group>
      ))}
      {/* Becken und Rumpf */}
      <Blob p={[0, d.pubicHeightMm + 0.03 * H, 0]} s={[0.06 * H * g + d.bellyMm * 0.25, 0.075 * H, d.hipWidthMm * 0.55]} material={skin} />
      <Blob p={[0.004 * H + d.bellyMm * 0.4, d.pubicHeightMm + 0.13 * H, 0]} s={[0.065 * H * g + d.bellyMm * 0.6, 0.11 * H, d.hipWidthMm * 0.5 * Math.max(0.9, g * 0.95)]} material={hairy} />
      <Blob p={[0.006 * H, shY - 0.11 * H, 0]} s={[0.07 * H * g * (1 + 0.15 * d.muscle), 0.13 * H, (d.shoulderWidthMm / 2) * 0.9]} material={hairy} />
      {/* Hals und Kopf */}
      <Limb a={[0, shY - 0.01 * H, 0]} b={[0.004 * H, shY + 0.04 * H, 0]} r={0.027 * H * Math.sqrt(g)} material={skin} />
      <Blob p={[0.01 * H, H - d.headHeightMm / 2, 0]} s={[0.46 * d.headHeightMm, 0.5 * d.headHeightMm, 0.4 * d.headHeightMm]} material={skin} />
      {/* Arme */}
      {[-1, 1].map((s) => (
        <group key={`a${s}`}>
          <Blob p={[0, shY - 0.012 * H, s * shZ]} s={[armR * 1.35, armR * 1.35, armR * 1.35]} material={skin} />
          <Limb a={[0, shY - 0.02 * H, s * shZ]} b={[0, elbowY, s * (shZ + armOut)]} r={armR} material={skin} />
          <Limb a={[0, elbowY, s * (shZ + armOut)]} b={[0.02 * H, wristY, s * (shZ + armOut * 1.4)]} r={armR * 0.85} material={hairy} />
          <Blob p={[0.022 * H, wristY - 0.045 * H, s * (shZ + armOut * 1.45)]} s={[0.028 * H, 0.05 * H, 0.013 * H]} material={skin} />
        </group>
      ))}
      {showDimensions && <BodyDimensions d={d} unit={unit} view={view} />}
    </group>
  );
}

export interface BodyLineDims {
  heightMm: number;
  legLengthMm: number;
  shoulderWidthMm: number;
  hipWidthMm: number;
  shoulderHeightMm: number;
  pubicHeightMm: number;
}

export function BodyDimensions({ d, unit, view }: { d: BodyLineDims; unit: LengthUnit; view: string }) {
  const tv = useT().studio.viewer;
  const light = currentTheme() === 'light';
  const H = d.heightMm;
  const z = Math.max(d.shoulderWidthMm, d.hipWidthMm) / 2 + 0.12 * H;
  const x = 0.2 * H;
  const lineH: V3[] = view === 'side' ? [[x, 0, 0], [x, H, 0]] : [[0, 0, -z], [0, H, -z]];
  const sh: V3[] = [[0.15 * H, d.shoulderHeightMm + 0.02 * H, -d.shoulderWidthMm / 2], [0.15 * H, d.shoulderHeightMm + 0.02 * H, d.shoulderWidthMm / 2]];
  const leg: V3[] = view === 'side' ? [[-0.12 * H, 0, 0], [-0.12 * H, d.legLengthMm, 0]] : [[0, 0, z], [0, d.legLengthMm, z]];
  const pub: V3[] = view === 'side' ? [[-0.2 * H, d.pubicHeightMm, 0], [0.25 * H, d.pubicHeightMm, 0]] : [[0, d.pubicHeightMm, -z * 0.8], [0, d.pubicHeightMm, z * 0.8]];
  const mid = (l: V3[]): V3 => [(l[0]![0] + l[1]![0]) / 2, (l[0]![1] + l[1]![1]) / 2, (l[0]![2] + l[1]![2]) / 2];
  return (
    <group>
      <Line points={lineH} color={light ? '#3c4657' : '#e8ecf3'} lineWidth={1.4} />
      <Label position={mid(lineH)}>
        <div className="dim-label">
          {formatLength(H, unit)}
          <span>{tv.height}</span>
        </div>
      </Label>
      <Line points={leg} color={light ? '#2f5fd0' : '#7aa7ff'} lineWidth={1.2} />
      <Label position={mid(leg)}>
        <div className="dim-label">
          {formatLength(d.legLengthMm, unit)}
          <span>{tv.legLength}</span>
        </div>
      </Label>
      <Line points={pub} color={light ? '#a86a00' : '#f2b84b'} lineWidth={1} dashed dashSize={10} gapSize={8} />
      {view !== 'side' && (
        <>
          <Line points={sh} color={light ? '#0b7a70' : '#4fd1c5'} lineWidth={1.2} />
          <Label position={[0.15 * H, d.shoulderHeightMm + 0.06 * H, 0]}>
            <div className="dim-label">
              {formatLength(d.shoulderWidthMm, unit)}
              <span>{tv.shoulderWidth}</span>
            </div>
          </Label>
        </>
      )}
    </group>
  );
}
