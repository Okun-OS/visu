'use client';
/**
 * Ganzkörper-Vergleich: Sohlen bzw. Absätze unter den Füßen und ein Podest unter einer Person (stilisierte Quader in
 * Originalgröße, Körperkoordinaten der Person) mit dezenten Kantenlinien. Wird innerhalb der platzierten Gruppe der
 * Person gezeichnet (Boden bei y = 0, Drehung wie die Person); die Höhenbeschriftung des Podests setzt PeopleBodies.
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
    <mesh position={center}>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} roughness={roughness} metalness={0} />
      <Edges color={edge} threshold={15} />
    </mesh>
  );
}

export function StandProps({ feet, stand, podiumMm, footwearMm }: { feet: Feet; stand: PersonStand; podiumMm: number; footwearMm: number }) {
  const soles = useMemo(() => soleBlocks(feet, stand), [feet, stand]);
  const podium = useMemo(() => podiumBlock(feet, podiumMm), [feet, podiumMm]);
  const dark = stand.footwear === 'heels';
  if (!podium && !soles.length) return null;
  return (
    <>
      {podium && <BlockMesh b={podium} color={PODIUM} edge={PODIUM_EDGE} roughness={0.9} />}
      {footwearMm > 0 && soles.map((b, i) => <BlockMesh key={i} b={b} color={dark ? HEELS : SNEAKER} edge={dark ? HEELS_EDGE : SNEAKER_EDGE} roughness={dark ? 0.45 : 0.8} />)}
    </>
  );
}
