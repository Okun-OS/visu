'use client';
/**
 * Raum-Referenzen im Ganzkörper-Vergleich (3D): stilisierte Grundkörper in Originalgröße neben der Reihe – Zimmertür
 * (Zarge mit lichtem Durchgang), Küchenarbeitsplatte, Hängeschrank, Bartisch, Basketballkorb (Spielbrett, Ring) –
 * und die Raumdecke als durchscheinende Platte über der ganzen Szene. Je Gegenstand eine kleine Beschriftung
 * (Name, Bezugshöhe, Grundlage). Maße und Quellen: `domain/comparison/roomReferences.ts`.
 */
import { Edges, Line } from '@react-three/drei';
import { useMemo, type ReactNode } from 'react';
import * as THREE from 'three';
import { placePoint } from '@/domain/comparison/arrangement';
import {
  BAR_TABLE,
  DOOR,
  RIM,
  RIM_BOARD_X,
  rimRingCenterX,
  roomReferences,
  WALL_CUPBOARD,
  WORKTOP,
  type RoomLayout,
  type RoomRefId,
} from '@/domain/comparison/roomReferences';
import { formatLength, type LengthUnit } from '@/domain/units';
import { Label } from '@/rendering/parts/Label';
import { useLocale } from '@/i18n';
import { estimateLabelSize, labelShift, useLabelLevels } from './useLabelLevels';

const WHITE = '#ece8e1';
const WHITE_EDGE = '#a7a199';
const WOOD = '#7a6a58';
const CABINET = '#d6d0c6';
const METAL = '#858b94';
const RING = '#e0662a';

type V3 = [number, number, number];

/** Quader aus Min/Max (lokal) mit dezenten Kanten. */
function Box({ min, max, color, edge = WHITE_EDGE, opacity }: { min: V3; max: V3; color: string; edge?: string; opacity?: number }) {
  const size: V3 = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  const center: V3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  return (
    <mesh position={center}>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} roughness={0.8} {...(opacity !== undefined ? { transparent: true, opacity, depthWrite: false } : {})} />
      <Edges color={edge} threshold={15} />
    </mesh>
  );
}

function Cylinder({ r, y0, y1, color }: { r: number; y0: number; y1: number; color: string }) {
  return (
    <mesh position={[0, (y0 + y1) / 2, 0]}>
      <cylinderGeometry args={[r, r, y1 - y0, 40]} />
      <meshStandardMaterial color={color} roughness={0.55} metalness={0.2} />
    </mesh>
  );
}

function Door() {
  const hw = DOOR.openingWidthMm / 2 + DOOR.trimMm;
  const cw = DOOR.clearWidthMm / 2;
  const top = DOOR.openingHeightMm + DOOR.trimMm;
  const d = DOOR.depthMm / 2;
  return (
    <>
      <Box min={[-d, 0, -hw]} max={[d, top, -cw]} color={WHITE} />
      <Box min={[-d, 0, cw]} max={[d, top, hw]} color={WHITE} />
      <Box min={[-d, DOOR.clearHeightMm, -cw]} max={[d, top, cw]} color={WHITE} />
    </>
  );
}

function Worktop() {
  const w = WORKTOP.widthMm / 2;
  const dz = WORKTOP.depthMm / 2;
  const t = WORKTOP.topThicknessMm;
  return (
    <>
      {/* Sockel zurückgesetzt, Korpus, Arbeitsplatte */}
      <Box min={[-dz, 0, -w + 10]} max={[dz - 60, 100, w - 10]} color={METAL} edge="#5d636b" />
      <Box min={[-dz, 100, -w]} max={[dz - 20, WORKTOP.heightMm - t, w]} color={CABINET} />
      <Box min={[-dz, WORKTOP.heightMm - t, -w]} max={[dz, WORKTOP.heightMm, w]} color={WOOD} edge="#4d4237" />
    </>
  );
}

function WallCupboard() {
  const w = WALL_CUPBOARD.widthMm / 2;
  const back = -WORKTOP.depthMm / 2;
  return <Box min={[back, WALL_CUPBOARD.bottomMm, -w]} max={[back + WALL_CUPBOARD.depthMm, WALL_CUPBOARD.bottomMm + WALL_CUPBOARD.heightMm, w]} color={CABINET} />;
}

function BarTable() {
  const h = BAR_TABLE.heightMm;
  return (
    <>
      <Cylinder r={BAR_TABLE.baseDiameterMm / 2} y0={0} y1={20} color={METAL} />
      <Cylinder r={30} y0={20} y1={h - BAR_TABLE.topThicknessMm} color={METAL} />
      <Cylinder r={BAR_TABLE.topDiameterMm / 2} y0={h - BAR_TABLE.topThicknessMm} y1={h} color={WOOD} />
    </>
  );
}

function BasketballRim() {
  const bx = RIM_BOARD_X;
  const front = bx + RIM.boardThicknessMm;
  const bw = RIM.boardWidthMm / 2;
  const tube = 10;
  const ringR = RIM.ringInnerDiameterMm / 2 + tube;
  const cx = rimRingCenterX();
  const rw = RIM.innerRectWidthMm / 2;
  const ry0 = RIM.ringHeightMm;
  const ry1 = RIM.ringHeightMm + RIM.innerRectHeightMm;
  const torus = useMemo(() => new THREE.TorusGeometry(ringR, tube, 12, 64), [ringR]);
  return (
    <>
      {/* Mast und Ausleger hinter dem Brett */}
      <Box min={[bx - 160, 0, -50]} max={[bx - 60, RIM.boardBottomMm + 500, 50]} color={METAL} edge="#5d636b" />
      <Box min={[bx - 60, RIM.boardBottomMm + 300, -40]} max={[bx, RIM.boardBottomMm + 380, 40]} color={METAL} edge="#5d636b" />
      {/* Spielbrett (durchsichtig wie Sicherheitsglas) mit Innenrechteck */}
      <Box min={[bx, RIM.boardBottomMm, -bw]} max={[front, RIM.boardBottomMm + RIM.boardHeightMm, bw]} color="#d9e8f5" edge="#f4f7fb" opacity={0.28} />
      <Line
        points={[
          [front + 1, ry0, -rw],
          [front + 1, ry1, -rw],
          [front + 1, ry1, rw],
          [front + 1, ry0, rw],
          [front + 1, ry0, -rw],
        ]}
        color="#f4f7fb"
        lineWidth={1.5}
      />
      {/* Ringhalter und Ring (Oberkante bei 3 050 mm) */}
      <Box min={[front, ry0 - 2 * tube - 40, -60]} max={[cx - ringR + tube, ry0 - 2 * tube, 60]} color={RING} edge="#9c4318" />
      <mesh geometry={torus} position={[cx, ry0 - tube, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <meshStandardMaterial color={RING} roughness={0.45} metalness={0.3} />
      </mesh>
    </>
  );
}

const OBJECTS: Record<Exclude<RoomRefId, 'ceiling'>, () => ReactNode> = {
  door: Door,
  worktop: Worktop,
  wallCupboard: WallCupboard,
  barTable: BarTable,
  basketballRim: BasketballRim,
};

/** Ankerpunkt der Beschriftung (lokal): die Beschriftung steht darüber, also jeweils über dem Gegenstand. */
const LABEL_LOCAL: Record<Exclude<RoomRefId, 'ceiling'>, V3> = {
  door: [0, DOOR.openingHeightMm + DOOR.trimMm + 40, 0],
  worktop: [0, WORKTOP.heightMm + 40, 0],
  wallCupboard: [0, WALL_CUPBOARD.bottomMm + WALL_CUPBOARD.heightMm + 40, 0],
  barTable: [0, BAR_TABLE.heightMm + 40, 0],
  basketballRim: [RIM_BOARD_X, RIM.boardBottomMm + RIM.boardHeightMm + 40, 0],
};

export function RoomReferences3D({ layout, unit }: { layout: RoomLayout; unit: LengthUnit }) {
  const refs = roomReferences(useLocale());
  const labels = useMemo(() => {
    const out: { key: string; anchor: V3; lines: [string, string] }[] = [];
    const text = (id: RoomRefId): [string, string] => {
      const r = refs.find((x) => x.id === id)!;
      return [r.label, `${formatLength(r.heightMm, unit)} · ${r.basis}`];
    };
    for (const s of layout.slots)
      for (const id of s.ids) out.push({ key: id, anchor: placePoint({ x: s.center[0], z: s.center[2], yaw: s.yaw }, LABEL_LOCAL[id]), lines: text(id) });
    if (layout.ceiling) {
      const c = layout.ceiling;
      // Am Ende der Reihe (rechts im Bild, fern der Personen-Beschriftungen), über der Decke
      out.push({ key: 'ceiling', anchor: layout.axis === 'z' ? [0, c.max[1] + 30, c.min[2] + 420] : [c.max[0] - 420, c.max[1] + 30, 0], lines: text('ceiling') });
    }
    return out.map((l) => ({ ...l, size: estimateLabelSize(l.lines, 220, false) }));
  }, [layout, refs, unit]);
  const levels = useLabelLevels(
    labels.map((l) => l.anchor),
    labels.map((l) => l.size),
  );

  const ceiling = layout.ceiling;
  return (
    <>
      {layout.slots.map((s) => (
        <group key={s.ids.join('+')} position={s.center} rotation={[0, s.yaw, 0]}>
          {s.ids.map((id) => {
            const Obj = OBJECTS[id];
            return <Obj key={id} />;
          })}
        </group>
      ))}
      {ceiling && (
        <>
          <mesh position={[(ceiling.min[0] + ceiling.max[0]) / 2, (ceiling.min[1] + ceiling.max[1]) / 2, (ceiling.min[2] + ceiling.max[2]) / 2]} renderOrder={2}>
            <boxGeometry args={[ceiling.max[0] - ceiling.min[0], ceiling.max[1] - ceiling.min[1], ceiling.max[2] - ceiling.min[2]]} />
            <meshStandardMaterial color="#a9bdd2" transparent opacity={0.14} depthWrite={false} side={THREE.DoubleSide} />
          </mesh>
          <Line
            points={[
              [ceiling.min[0], ceiling.min[1], ceiling.min[2]],
              [ceiling.max[0], ceiling.min[1], ceiling.min[2]],
              [ceiling.max[0], ceiling.min[1], ceiling.max[2]],
              [ceiling.min[0], ceiling.min[1], ceiling.max[2]],
              [ceiling.min[0], ceiling.min[1], ceiling.min[2]],
            ]}
            color="#7f9bb8"
            lineWidth={1.5}
            dashed
            dashSize={60}
            gapSize={40}
          />
        </>
      )}
      {labels.map((l, i) => (
        <Label key={l.key} position={l.anchor} testId="room-ref-label">
          <div className="dim-label room-ref" style={{ transform: labelShift(levels[i] ?? 0, l.size) }}>
            <b>{l.lines[0]}</b>
            <span>{l.lines[1]}</span>
          </div>
        </Label>
      ))}
    </>
  );
}
