'use client';
/**
 * Fußvergleich: von jedem angepassten Körper (Fußlänge exakt aus der Angabe bzw. aus der Schuhgröße genähert) nur die
 * Füße, im Raster mit den Fersen auf einer Linie, je Person ein Maßband von der Ferse bis zur Zehenspitze und eine
 * Beschriftung (Name, Fußlänge, ungefähre Schuhgröße). Darunter eine Karte mit den Werten und Unterschieden zur Basis –
 * rein sachlich, ohne Wertung.
 */
import { Line } from '@react-three/drei';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { effectiveFootLength, shoeSizeFromFootLength } from '@/domain/body/feet';
import { placePoint } from '@/domain/comparison/arrangement';
import { applyOrder, feetGrid, feetRow, type FeetFootprint } from '@/domain/comparison/lineup';
import type { FeetLayout } from '@/state/compare';
import type { ProfileContent, ShoeSizeSystem } from '@/domain/measurement/schema';
import { formatLength, formatNumber, formatPercent, type LengthUnit, type UnitSystem } from '@/domain/units';
import { HumanBody } from '@/rendering/HumanBody';
import { legSections } from '@/rendering/human/crossSection';
import type { FittedHuman, FootLandmarks } from '@/rendering/human/humanModel';
import { Label } from '@/rendering/parts/Label';
import type { Bounds } from '@/rendering/parts/Scenery';
import { TAPE_MM, tapeTexture } from '@/rendering/parts/TapeMeasure';
import { skinTone } from '@/rendering/skin';
import { useT } from '@/i18n';
import type { FittedPerson } from './usePeopleScene';
import { estimateLabelSize, labelShift, useLabelLevels } from './useLabelLevels';

export type FootBasis = 'measured' | 'shoeSize' | 'model';

export interface FeetPerson {
  id: string;
  alias: string;
  content: ProfileContent;
  human: FittedHuman;
  placement: { x: number; z: number; yaw: number };
  /** Gezeigte Fußlänge (am angepassten Körper, Mittel links/rechts). */
  footMm: number;
  basis: FootBasis;
  /** Körperausschnitt (nur Füße), lokal in mm. */
  crop: { min: [number, number, number]; max: [number, number, number]; fade: number };
  /** Deckflächen der Schnittkante (je Bein konvexe Hülle in x, z) und ihre Höhe. */
  caps: [number, number][][];
  capY: number;
  /** Aufrecht: rechter Fuß, Ferse am Boden, Zehen nach oben; Lage in der Reihe (z) und Fußmaße (lokal). */
  upright?: { rowZ: number; heelX: number; midZ: number; halfW: number; length: number };
  /**
   * Sohle an Sohle: aufrechter Fuß, Sohle in der Ebene x = 0; `mirror` = gegenüberstehender Fuß (um 180° gedreht).
   * Links der rechte Fuß der Basis, rechts der linke Fuß der zweiten Person – beide zeigen der Kamera ihre Außenseite.
   */
  sole?: { mirror: boolean; heelX: number; midZ: number; halfW: number; length: number; depth: number };
}

export interface FeetScene {
  persons: FeetPerson[];
  bounds: Bounds | null;
}

/** Ausschnitt: alles unterhalb von 11 % der Körpergröße (Knöchel bei ≈ 4 %), weich ausgeblendet. */
const CROP_SHARE = 0.11;
/** Aufrecht: kürzerer Ausschnitt (knapp über dem Knöchel), damit nur der Fuß steht. */
const UPRIGHT_SHARE = 0.07;
/** Aufrecht: freier Abstand zwischen den Füßen (Platz für Maßband und Beschriftung), mm. */
const UPRIGHT_GAP_MM = 150;
/** Abstand der Spalten (Platz vor den Zehen) und der Reihen (Beschriftung oben, Maßband unten), mm. */
const GAP_X_MM = 150;
const GAP_Z_MM = 280;
/** Seitenverhältnis der Ansicht im Vergleich (Breite/Höhe, Desktop). */
const VIEW_ASPECT = 1.25;
/** Höchstbreite der Beschriftung (px); längere Namen werden umbrochen. */
const LABEL_MAX_W = 124;
/** Maßband: Abstand vom Fuß und Breite (mm). */
const TAPE_OFFSET_MM = 10;
const TAPE_WIDTH_MM = 18;

function footprint(h: FittedHuman): FeetFootprint {
  const { L, R } = h.landmarks.feet;
  return { heelX: Math.min(L.heel[0], R.heel[0]), toeX: Math.max(L.toe[0], R.toe[0]), minZ: Math.min(L.minZ, R.minZ), maxZ: Math.max(L.maxZ, R.maxZ) };
}

export function useFeetScene(fitted: FittedPerson[], order: readonly string[], layout: FeetLayout = 'grid', pair: readonly [string, string] | null = null): FeetScene {
  return useMemo((): FeetScene => {
    if (!fitted.length) return { persons: [], bounds: null };
    const byId = new Map(fitted.map((f) => [f.id, f]));
    const chosen = applyOrder(
      fitted.map((f) => f.id),
      order,
    ).map((id) => byId.get(id)!);
    if (layout === 'soles') {
      const a = pair ? byId.get(pair[0]) : undefined;
      const b = pair ? byId.get(pair[1]) : undefined;
      if (a && b && a !== b) return solesScene(a, b);
    }
    if (layout === 'upright' || layout === 'soles') return uprightScene(chosen);
    const prints = chosen.map((f) => footprint(f.human));
    const grid = feetGrid(prints, { gapXMm: GAP_X_MM, gapZMm: GAP_Z_MM, snapMm: 50, aspect: VIEW_ASPECT });
    const min: [number, number, number] = [Infinity, 0, Infinity];
    const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    const persons = chosen.map((f, i): FeetPerson => {
      const pl = { ...grid.placements[i]!, yaw: 0 };
      const fp = prints[i]!;
      const H = f.human.achieved.heightMm;
      const top = CROP_SHARE * H;
      // Seitlich Platz für die Beschriftung (mittig über dem Fuß, breiter als der Fuß)
      for (const x of [fp.heelX - 100, fp.toeX + 100])
        for (const z of [fp.minZ - 260, fp.maxZ + TAPE_OFFSET_MM + TAPE_WIDTH_MM + 20]) {
          const w = placePoint(pl, [x, 0, z]);
          min[0] = Math.min(min[0], w[0]);
          min[2] = Math.min(min[2], w[2]);
          max[0] = Math.max(max[0], w[0]);
          max[2] = Math.max(max[2], w[2]);
        }
      max[1] = Math.max(max[1], top);
      const given = effectiveFootLength(f.content.bodyParameters);
      // Scharfe Schnittkante mit Deckfläche knapp darunter (von oben sonst Blick ins offene Bein)
      const capY = top - 1.5;
      const sec = legSections(f.human.positions, f.human.indices, f.human.renderVertexCount, capY);
      return {
        id: f.id,
        alias: f.alias,
        content: f.content,
        human: f.human,
        placement: pl,
        footMm: f.human.achieved.footLengthMm,
        basis: given ? given.source : 'model',
        crop: { min: [-1e5, -100, -1e5], max: [1e5, top, 1e5], fade: 2 },
        caps: [sec.L, sec.R].filter((h) => h.length >= 3),
        capY,
      };
    });
    return { persons, bounds: { min, max } };
  }, [fitted, order, layout, pair]);
}

/** Füße aufrecht in einer Reihe: je Person der rechte Fuß, Ferse am Boden, Zehen nach oben, Sohle zur Kamera (+x). */
function uprightScene(chosen: FittedPerson[]): FeetScene {
  const feet = chosen.map((f) => f.human.landmarks.feet.R);
  const rowZ = feetRow(
    feet.map((r) => r.maxZ - r.minZ),
    UPRIGHT_GAP_MM,
  );
  const min: [number, number, number] = [Infinity, -60, Infinity];
  const max: [number, number, number] = [60, -Infinity, -Infinity];
  const persons = chosen.map((f, i): FeetPerson => {
    const r = feet[i]!;
    const H = f.human.achieved.heightMm;
    const top = UPRIGHT_SHARE * H;
    const halfW = (r.maxZ - r.minZ) / 2;
    const z = rowZ[i]!;
    min[0] = Math.min(min[0], -top - 20);
    min[2] = Math.min(min[2], z - halfW - UPRIGHT_GAP_MM / 2);
    max[2] = Math.max(max[2], z + halfW + UPRIGHT_GAP_MM / 2);
    // Platz über den Zehen für die Beschriftung
    max[1] = Math.max(max[1], r.lengthMm + 150);
    const given = effectiveFootLength(f.content.bodyParameters);
    const capY = top - 1.5;
    const sec = legSections(f.human.positions, f.human.indices, f.human.renderVertexCount, capY);
    return {
      id: f.id,
      alias: f.alias,
      content: f.content,
      human: f.human,
      placement: { x: 0, z, yaw: 0 },
      footMm: f.human.achieved.footLengthMm,
      basis: given ? given.source : 'model',
      // Nur der rechte Fuß (z > 0)
      crop: { min: [-1e5, -100, 0], max: [1e5, top, 1e5], fade: 2 },
      caps: sec.R.length >= 3 ? [sec.R] : [],
      capY,
      upright: { rowZ: z, heelX: r.heel[0], midZ: (r.minZ + r.maxZ) / 2, halfW, length: r.lengthMm },
    };
  });
  return { persons, bounds: { min, max } };
}

/** Sohle an Sohle: zwei aufrechte Füße gegenüber, Sohlen in der Ebene x = 0 (Seitenansicht: Bild-x = Welt-x). */
function solesScene(a: FittedPerson, b: FittedPerson): FeetScene {
  const make = (f: FittedPerson, mirror: boolean): FeetPerson => {
    const side = mirror ? 'L' : 'R';
    const foot = f.human.landmarks.feet[side];
    const H = f.human.achieved.heightMm;
    const top = UPRIGHT_SHARE * H;
    const given = effectiveFootLength(f.content.bodyParameters);
    const capY = top - 1.5;
    const sec = legSections(f.human.positions, f.human.indices, f.human.renderVertexCount, capY);
    const hull = mirror ? sec.L : sec.R;
    return {
      id: f.id,
      alias: f.alias,
      content: f.content,
      human: f.human,
      placement: { x: 0, z: 0, yaw: 0 },
      footMm: f.human.achieved.footLengthMm,
      basis: given ? given.source : 'model',
      // Nur der gezeigte Fuß: rechts z > 0, links z < 0
      crop: mirror ? { min: [-1e5, -100, -1e5], max: [1e5, top, 0], fade: 2 } : { min: [-1e5, -100, 0], max: [1e5, top, 1e5], fade: 2 },
      caps: hull.length >= 3 ? [hull] : [],
      capY,
      sole: { mirror, heelX: foot.heel[0], midZ: (foot.minZ + foot.maxZ) / 2, halfW: (foot.maxZ - foot.minZ) / 2, length: foot.lengthMm, depth: top },
    };
  };
  const persons = [make(a, false), make(b, true)];
  const depth = Math.max(...persons.map((p) => p.sole!.depth));
  const len = Math.max(...persons.map((p) => p.sole!.length));
  return { persons, bounds: { min: [-depth - 90, -40, -120], max: [depth + 90, len + 150, 120] } };
}

/** Maßband senkrecht seitlich am Fuß (Seitenansicht, Ebene z = konstant), Skala ab dem Boden; Schrift nie gespiegelt. */
function SideTape({ x0, x1, z, length, unit }: { x0: number; x1: number; z: number; length: number; unit: LengthUnit }) {
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([x0, 0, z, x0, length, z, x1, 0, z, x1, length, z]), 3));
    const u1 = length / TAPE_MM;
    // Bild-rechts = +x: v wächst nach links, damit die Skala lesbar (nicht gespiegelt) ist
    const v0 = x0 < x1 ? 1 : 0;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, v0, u1, v0, 0, 1 - v0, u1, 1 - v0]), 2));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
    g.setIndex([0, 2, 1, 1, 2, 3]);
    return g;
  }, [x0, x1, z, length]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const material = useMemo(() => new THREE.MeshStandardMaterial({ map: tapeTexture(unit), roughness: 0.6, side: THREE.DoubleSide }), [unit]);
  useEffect(() => () => material.dispose(), [material]);
  return <mesh geometry={geometry} material={material} renderOrder={4} />;
}

/** Maßband senkrecht neben dem aufrechten Fuß (in der Frontansicht rechts davon), Skala ab dem Boden. */
function UprightTape({ z, halfW, length, unit }: { z: number; halfW: number; length: number; unit: LengthUnit }) {
  const z0 = z - halfW - TAPE_OFFSET_MM;
  const z1 = z0 - TAPE_WIDTH_MM;
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const x = 2;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([x, 0, z0, x, length, z0, x, 0, z1, x, length, z1]), 3));
    const u1 = length / TAPE_MM;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 1, u1, 1, 0, 0, u1, 0]), 2));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0]), 3));
    g.setIndex([0, 2, 1, 1, 2, 3]);
    return g;
  }, [z0, z1, length]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const material = useMemo(() => new THREE.MeshStandardMaterial({ map: tapeTexture(unit), roughness: 0.6, side: THREE.DoubleSide }), [unit]);
  useEffect(() => () => material.dispose(), [material]);
  const zl = z + halfW + 6;
  return (
    <group>
      <mesh geometry={geometry} material={material} renderOrder={4} />
      <Line points={[[3, 0.5, zl], [3, 0.5, z1]]} color="#f2c230" lineWidth={1.5} />
      <Line points={[[3, length, zl], [3, length, z1]]} color="#f2c230" lineWidth={1.5} />
    </group>
  );
}

/** Schuhsystem für die Anzeige: EU (metrisch) bzw. US (imperial). */
export function shoeSystemFor(unitSystem: UnitSystem): ShoeSizeSystem {
  return unitSystem === 'imperial' ? 'us' : 'eu';
}

/** Deckfläche der Schnittkante (Dreiecksfächer über der konvexen Hülle) im Hautton. */
function LegCap({ hull, y, color }: { hull: [number, number][]; y: number; color: string }) {
  const geometry = useMemo(() => {
    const pos: number[] = [];
    const [x0, z0] = hull[0]!;
    for (let i = 1; i + 1 < hull.length; i++) {
      const [x1, z1] = hull[i]!;
      const [x2, z2] = hull[i + 1]!;
      pos.push(x0, y, z0, x1, y, z1, x2, y, z2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    return g;
  }, [hull, y]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const material = useMemo(() => {
    const c = new THREE.Color(color);
    return new THREE.MeshStandardMaterial({ color: c, emissive: c.clone().multiplyScalar(0.5), roughness: 0.9, side: THREE.DoubleSide });
  }, [color]);
  useEffect(() => () => material.dispose(), [material]);
  return <mesh geometry={geometry} material={material} />;
}

function formatShoe(size: number): string {
  return formatNumber(size, Number.isInteger(size) ? 0 : 1);
}

const HAIR: Record<ProfileContent['appearance']['bodyHair'], number> = { none: 0, light: 0.35, medium: 0.65, dense: 1 };

/** Maßband flach auf dem Boden neben dem Fuß (außen), Skala ab der Ferse; Endlinien an Ferse und Zehenspitze. */
function FootTape({ foot, unit }: { foot: FootLandmarks; unit: LengthUnit }) {
  const heel = foot.heel[0];
  const toe = foot.toe[0];
  const z0 = foot.maxZ + TAPE_OFFSET_MM;
  const z1 = z0 + TAPE_WIDTH_MM;
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const y = 0.6;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([heel, y, z0, toe, y, z0, heel, y, z1, toe, y, z1]), 3));
    // Skala: Striche (Texturoberkante) zum Fuß hin, Zahlen außen; u = Abstand von der Ferse
    const u1 = (toe - heel) / TAPE_MM;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 1, u1, 1, 0, 0, u1, 0]), 2));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
    g.setIndex([0, 2, 1, 1, 2, 3]);
    return g;
  }, [heel, toe, z0, z1]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const material = useMemo(() => new THREE.MeshStandardMaterial({ map: tapeTexture(unit), roughness: 0.6, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }), [unit]);
  useEffect(() => () => material.dispose(), [material]);
  const zFoot = foot.minZ - 6;
  return (
    <group>
      <mesh geometry={geometry} material={material} renderOrder={4} />
      <Line points={[[heel, 1, zFoot], [heel, 1, z1]]} color="#f2c230" lineWidth={1.5} />
      <Line points={[[toe, 1, zFoot], [toe, 1, z1]]} color="#f2c230" lineWidth={1.5} />
    </group>
  );
}

/** Sohle an Sohle: Unterschied der Zehenspitzen als Klammer in der Mitte mit Beschriftung. */
function SolesDiff({ persons, unit }: { persons: FeetPerson[]; unit: LengthUnit }) {
  const tc = useT().compare;
  const [a, b] = persons;
  if (!a?.sole || !b?.sole) return null;
  const lo = Math.min(a.sole.length, b.sole.length);
  const hi = Math.max(a.sole.length, b.sole.length);
  const z = Math.max(a.sole.halfW, b.sole.halfW) + 8;
  if (hi - lo < 0.5) return null;
  return (
    <group>
      <Line points={[[0, lo, z], [0, hi, z]]} color="#f2c230" lineWidth={2.5} />
      <Label position={[0, hi + 12, z]} testId="soles-diff">
        <div className="dim-label">{tc.feetSolesDiff(formatLength(hi - lo, unit))}</div>
      </Label>
    </group>
  );
}

export function FeetBodies({ persons, items, unit, unitSystem }: { persons: FeetPerson[]; items: { id: string; content: ProfileContent; color: string }[]; unit: LengthUnit; unitSystem: UnitSystem }) {
  const tc = useT().compare;
  const system = shoeSystemFor(unitSystem);
  const labels = useMemo(
    () =>
      persons.map((p) => {
        const fp = footprint(p.human);
        const shoe = tc.shoeSize(tc.shoeSystem[system], formatShoe(shoeSizeFromFootLength(system, p.footMm)));
        const lines = [...p.alias.split(' · '), `${formatLength(p.footMm, unit)} · ${shoe}`, ...(p.basis === 'measured' ? [] : [tc.feetBasisShort[p.basis]])];
        const anchor: [number, number, number] = p.sole
          ? [(p.sole.mirror ? 1 : -1) * (p.sole.depth / 2 + 30), p.sole.length + 28, 0]
          : p.upright
          ? [0, p.upright.length + 28, p.upright.rowZ]
          : placePoint(p.placement, [(fp.heelX + fp.toeX) / 2, CROP_SHARE * p.human.achieved.heightMm + 10, fp.minZ - 20]);
        return { anchor, lines, size: estimateLabelSize(lines, LABEL_MAX_W), nameLines: p.alias.split(' · ').length };
      }),
    [persons, unit, system, tc],
  );
  const levels = useLabelLevels(
    labels.map((l) => l.anchor),
    labels.map((l) => l.size),
  );
  return (
    <>
      {persons.map((p, idx) => {
        const it = items.find((x) => x.id === p.id);
        if (!it) return null;
        const tone = skinTone(it.content.appearance.skinTone);
        const label = labels[idx]!;
        return (
          <group key={p.id}>
            {p.sole ? (
              <>
                {/* Ferse an den Ursprung, Zehen nach oben (um z gedreht); gegenüber zusätzlich um 180° um y */}
                <group rotation={[0, p.sole.mirror ? Math.PI : 0, 0]} position={[p.sole.mirror ? 0.5 : -0.5, 0, 0]}>
                  <group rotation={[0, 0, Math.PI / 2]}>
                    <group position={[-p.sole.heelX, 0, -p.sole.midZ]}>
                      <HumanBody
                        human={p.human}
                        skinColor={tone.body}
                        areolaColor={tone.glans}
                        hairDensity={HAIR[it.content.appearance.bodyHair]}
                        headHair={false}
                        medical={false}
                        crop={p.crop}
                        showEyes={false}
                      />
                      {p.caps.map((hull, i) => (
                        <LegCap key={i} hull={hull} y={p.capY} color={tone.body} />
                      ))}
                    </group>
                  </group>
                </group>
                <SideTape
                  x0={(p.sole.mirror ? 1 : -1) * (p.sole.depth + 14)}
                  x1={(p.sole.mirror ? 1 : -1) * (p.sole.depth + 14 + TAPE_WIDTH_MM)}
                  z={p.sole.halfW + 4}
                  length={p.sole.length}
                  unit={unit}
                />
                <Line
                  points={[
                    [0, p.sole.length, p.sole.halfW + 6],
                    [(p.sole.mirror ? 1 : -1) * (p.sole.depth + 14 + TAPE_WIDTH_MM), p.sole.length, p.sole.halfW + 6],
                  ]}
                  color={it.color}
                  lineWidth={2}
                />
              </>
            ) : p.upright ? (
              <>
                {/* Ferse an den Ursprung, dann um +90° um z drehen: Zehen nach oben, Sohle zur Kamera (+x) */}
                <group position={[0, 0, p.upright.rowZ]} rotation={[0, 0, Math.PI / 2]}>
                  <group position={[-p.upright.heelX, 0, -p.upright.midZ]}>
                    <HumanBody
                      human={p.human}
                      skinColor={tone.body}
                      areolaColor={tone.glans}
                      hairDensity={HAIR[it.content.appearance.bodyHair]}
                      headHair={false}
                      medical={false}
                      crop={p.crop}
                      showEyes={false}
                    />
                    {p.caps.map((hull, i) => (
                      <LegCap key={i} hull={hull} y={p.capY} color={tone.body} />
                    ))}
                  </group>
                </group>
                <UprightTape z={p.upright.rowZ} halfW={p.upright.halfW} length={p.upright.length} unit={unit} />
              </>
            ) : (
            <group position={[p.placement.x, 0, p.placement.z]}>
              <HumanBody
                human={p.human}
                skinColor={tone.body}
                areolaColor={tone.glans}
                hairDensity={HAIR[it.content.appearance.bodyHair]}
                headHair={false}
                medical={false}
                crop={p.crop}
                showEyes={false}
              />
              {p.caps.map((hull, i) => (
                <LegCap key={i} hull={hull} y={p.capY} color={tone.body} />
              ))}
              <FootTape foot={p.human.landmarks.feet.R} unit={unit} />
            </group>
            )}
            <Label position={label.anchor} testId="foot-label">
              <div className="dim-label person feet" style={{ borderLeftColor: it.color, maxWidth: LABEL_MAX_W, transform: labelShift(levels[idx] ?? 0, label.size) }}>
                {label.lines.slice(0, label.nameLines).map((l, i) => (
                  <b key={i}>{l}</b>
                ))}
                {label.lines.slice(label.nameLines).map((l, i) => (
                  <span key={i}>{l}</span>
                ))}
              </div>
            </Label>
          </group>
        );
      })}
      <SolesDiff persons={persons} unit={unit} />
    </>
  );
}

/** Karte unter dem Viewer: Fußlänge, ungefähre Schuhgröße, Grundlage und Unterschiede zur Basis. */
export function FeetCard({
  persons,
  items,
  baselineId,
  unit,
  unitSystem,
}: {
  persons: FeetPerson[];
  items: { id: string; color: string }[];
  baselineId: string;
  unit: LengthUnit;
  unitSystem: UnitSystem;
}) {
  const tc = useT().compare;
  const system = shoeSystemFor(unitSystem);
  if (!persons.length) return null;
  const base = persons.find((p) => p.id === baselineId) ?? persons[0]!;
  const color = (id: string) => items.find((i) => i.id === id)?.color ?? 'transparent';
  return (
    <div className="card" data-testid="feet-card">
      <div className="card-head">
        <h2>{tc.feetTitle}</h2>
      </div>
      <div className="card-body stack">
        <p className="small muted">{tc.feetIntro}</p>
        <div className="table-wrap">
          <table className="table feet-table" data-testid="feet-table">
            <thead>
              <tr>
                <th>{tc.feetPerson}</th>
                <th className="num">{tc.feetLength}</th>
                <th className="num">{tc.feetShoe}</th>
                <th>{tc.feetBasis}</th>
              </tr>
            </thead>
            <tbody>
              {persons.map((p) => {
                const given = p.content.bodyParameters.shoeSize;
                return (
                  <tr key={p.id}>
                    <td>
                      <span className="legend-swatch" style={{ background: color(p.id), display: 'inline-block', marginRight: 6 }} aria-hidden />
                      {p.alias}
                      {p.id === base.id && <span className="badge" style={{ marginLeft: 6 }}>{tc.baseBadge}</span>}
                    </td>
                    <td className="num">{formatLength(p.footMm, unit)}</td>
                    <td className="num">{tc.shoeSize(tc.shoeSystem[system], formatShoe(shoeSizeFromFootLength(system, p.footMm)))}</td>
                    <td>
                      <span className={`badge${p.basis === 'measured' ? ' accent' : p.basis === 'shoeSize' ? ' info' : ''}`}>{tc.feetBasisLabel[p.basis]}</span>
                      {p.basis === 'shoeSize' && given && <span className="small muted"> {tc.feetShoeGiven(`${tc.shoeSystem[given.system]} ${formatShoe(given.size)}`)}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {persons.length > 1 && (
          <ul className="reach-list" data-testid="feet-diffs">
            {persons
              .filter((p) => p.id !== base.id)
              .map((p) => {
                const d = p.footMm - base.footMm;
                const pct = `${d > 0 ? '+' : '−'}${formatPercent(Math.abs(d) / base.footMm, 1)}`;
                const text =
                  Math.abs(d) < 0.5
                    ? tc.feetSame(p.alias, base.alias)
                    : (d > 0 ? tc.feetLonger : tc.feetShorter)(p.alias, base.alias, formatLength(Math.abs(d), unit), pct);
                return <li key={p.id}>{text}</li>;
              })}
          </ul>
        )}
        <p className="small faint">{tc.feetNote}</p>
      </div>
    </div>
  );
}
