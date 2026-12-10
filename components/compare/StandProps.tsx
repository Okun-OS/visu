'use client';
/**
 * Ganzkörper-Vergleich: Sohlen bzw. Absätze unter den Füßen und ein Podest unter einer Person (stilisierte Quader in
 * Originalgröße, Körperkoordinaten der Person) mit dezenten Kantenlinien. Die Beschriftung des Podests setzt
 * PeopleBodies.
 *
 * Getrennt für die Animation: Das **Podest** steht am Platz der Person (und wächst beim Ändern aus dem Boden), die
 * **Sohlen** gehen mit den Füßen (Unterkante bei y = 0 der Gruppe; der Animator hebt sie auf das Podest).
 */
import { Edges } from '@react-three/drei';
import { useMemo } from 'react';
import { podiumBlock, soleBlocks, type Block, type Feet, type PersonStand } from '@/domain/comparison/stand';

const SNEAKER = '#e8e8ec';
const SNEAKER_EDGE = '#9a9aa4';
const HEELS = '#26262c';
const HEELS_EDGE = '#55555f';
const PODIUM = '#8d96a3';
const PODIUM_EDGE = '#c8d0db';

function BlockMesh({ b, color, edge, roughness = 0.75 }: { b: Block; color: string; edge: string; roughness?: number }) {
  const size: [number, number, number] = [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]];
  const center: [number, number, number] = [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
  return (
    <mesh position={center} receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} roughness={roughness} metalness={0} />
      <Edges color={edge} threshold={15} />
    </mesh>
  );
}

/** Podest vom Boden bis zur Podesthöhe (Körperkoordinaten der Person am Platz). */
export function Podium({ feet, podiumMm }: { feet: Feet; podiumMm: number }) {
  const podium = useMemo(() => podiumBlock(feet, podiumMm), [feet, podiumMm]);
  if (!podium) return null;
  return <BlockMesh b={podium} color={PODIUM} edge={PODIUM_EDGE} roughness={0.9} />;
}

/** Sohlen bzw. Absätze unter beiden Füßen, Unterkante bei y = 0. */
export function Soles({ feet, stand }: { feet: Feet; stand: PersonStand }) {
  const soles = useMemo(() => soleBlocks(feet, { ...stand, podium: 'none' }), [feet, stand]);
  const dark = stand.footwear === 'heels';
  if (!soles.length) return null;
  return (
    <>
      {soles.map((b, i) => (
        <BlockMesh key={i} b={b} color={dark ? HEELS : SNEAKER} edge={dark ? HEELS_EDGE : SNEAKER_EDGE} roughness={dark ? 0.45 : 0.8} />
      ))}
    </>
  );
}

/** Podest und Sohlen zusammen (statisch, Körperkoordinaten). */
export function StandProps({ feet, stand, podiumMm, footwearMm }: { feet: Feet; stand: PersonStand; podiumMm: number; footwearMm: number }) {
  return (
    <>
      <Podium feet={feet} podiumMm={podiumMm} />
      {footwearMm > 0 && (
        <group position={[0, podiumMm, 0]}>
          <Soles feet={feet} stand={stand} />
        </group>
      )}
    </>
  );
}
