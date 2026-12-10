'use client';
/**
 * Ganzkörper-Vergleich: Körper der Personen (platziert) mit Namens-/Größenbeschriftung über dem Kopf,
 * und die Auswertung „reicht bis“ (Scheitel, Augenhöhe, Penisansatz der einen Person am Körper der anderen).
 * Schuhe und Podest heben eine Person an (`placement.y`); Sohlen und Podest stehen darunter am Boden, die
 * Beschriftung zeigt „Körpergröße + Zuschlag = wirksame Höhe“, „reicht bis“ rechnet mit Höhen ab Boden.
 *
 * Verschieben: Körper mit der Maus/dem Finger greifen und über den Boden ziehen (Kamerasteuerung ist währenddessen
 * pausiert). Ein Klick ohne Bewegung bleibt der Zoom auf das Becken.
 */
import { useThree, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { placePoint } from '@/domain/comparison/arrangement';
import { formatStandAdd, podiumBlock, standParts } from '@/domain/comparison/stand';
import type { ProfileContent } from '@/domain/measurement/schema';
import { formatLength, formatPercent, type LengthUnit } from '@/domain/units';
import { HumanBody } from '@/rendering/HumanBody';
import { HumanHair } from '@/rendering/HumanHair';
import { reachOn, type BodyLevel, type BodyLevelId } from '@/rendering/human/bodyLevels';
import { Label } from '@/rendering/parts/Label';
import { skinTone } from '@/rendering/skin';
import { useT } from '@/i18n';
import type { ScenePerson } from './usePeopleScene';
import { Podium, Soles } from './StandProps';
import { estimateLabelSize, labelShift, useLabelLevels } from './useLabelLevels';
import { bindGroup, personRefs, type StageRuntime } from './stage/runtime';

const HAIR: Record<ProfileContent['appearance']['bodyHair'], number> = { none: 0, light: 0.35, medium: 0.65, dense: 1 };

/** Ab dieser Zeigerbewegung (px) gilt ein Druck auf einen Körper als Verschieben statt als Klick. */
const DRAG_THRESHOLD_PX = 4;

interface DragState {
  id: string;
  plane: THREE.Plane;
  /** Abstand Greifpunkt → Standort (x, z). */
  dx: number;
  dz: number;
  startX: number;
  startY: number;
  moved: boolean;
  x: number;
  z: number;
}

function setCursor(c: string): void {
  document.body.style.cursor = c;
}

/**
 * Namensbeschriftung: Name (bei „Name · Zusatz“ der erste Teil) und Körpergröße mit Zusatz. Mit Schuhen/Podest
 * steht die Höhe als Rechnung in einer eigenen Zeile („178,0 cm + 8 cm Absatz = 186,0 cm“), der Zusatz darunter.
 */
function labelLines(alias: string, height: string, standLine: string | null): string[] {
  const [name, ...rest] = alias.split(' · ');
  if (!standLine) return [name ?? alias, [height, ...rest].join(' · ')];
  return [name ?? alias, standLine, ...(rest.length ? [rest.join(' · ')] : [])];
}

/** Höchstbreite der Beschriftung (px): bei vielen Personen schmaler, längere Namen werden gekürzt (…). */
const LABEL_MAX_W = 230;
const LABEL_MAX_W_CROWDED = 150;

export function PeopleBodies({
  persons,
  items,
  unit,
  runtime,
  showLabels = true,
  overlay = false,
  onBodyClick,
  onMove,
  onMoveEnd,
}: {
  persons: ScenePerson[];
  items: { id: string; content: ProfileContent; color: string }[];
  unit: LengthUnit;
  /** Refs für den Animator (Standort, Anhebung, Maßstab, Pose je Person). */
  runtime: StageRuntime;
  showLabels?: boolean;
  /** Überlagert: eingefärbte, durchscheinende Körper ohne Haare. */
  overlay?: boolean;
  /** Klick auf einen Körper (z. B. Zoom auf das Becken). */
  onBodyClick?: () => void;
  /** Verschieben über den Boden (Standort x, z in mm); ohne Angabe nicht verschiebbar. */
  onMove?: (id: string, x: number, z: number) => void;
  /** Ende des Verschiebens mit dem letzten Standort. */
  onMoveEnd?: (id: string, x: number, z: number) => void;
}) {
  const get = useThree((s) => s.get);
  const drag = useRef<DragState | null>(null);
  const hit = useMemo(() => new THREE.Vector3(), []);
  const setControls = (enabled: boolean) => {
    const c = get().controls as unknown as { enabled: boolean } | null;
    if (c) c.enabled = enabled;
  };
  const endDrag = (e: ThreeEvent<PointerEvent> | null) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    if (e) (e.target as unknown as { releasePointerCapture?: (id: number) => void }).releasePointerCapture?.(e.pointerId);
    setControls(true);
    setCursor(onMove ? 'grab' : '');
    if (d.moved) onMoveEnd?.(d.id, d.x, d.z);
  };

  const tc = useT().compare;
  const labels = useMemo(
    () =>
      persons.map((p) => {
        const eyeX = (p.human.landmarks.eyes[0]!.center[0] + p.human.landmarks.eyes[1]!.center[0]) / 2;
        const parts = standParts(p.stand);
        // Umbruch nur zwischen den Gliedern der Rechnung (innerhalb geschützte Leerzeichen)
        const keep = (t: string) => t.replace(/ /g, '\u00a0');
        const standLine = parts.length
          ? [
              formatLength(p.heightMm, unit),
              ...parts.map((x) => `+ ${formatStandAdd(x.mm, unit)} ${x.kind === 'podium' ? tc.podiumWord : tc.footwearWord[x.footwear]}`),
              `= ${formatLength(p.heightMm + p.standMm, unit)}`,
            ]
              .map(keep)
              .join(' ')
          : null;
        const lines = labelLines(p.alias, formatLength(p.heightMm, unit), standLine);
        const maxW = persons.length > 5 ? LABEL_MAX_W_CROWDED : LABEL_MAX_W;
        // Podest-Beschriftung in der Mitte des Podests (in jeder Ansicht auf dem Podest)
        const pod = podiumBlock(p.human.landmarks.feet, p.podiumMm);
        const podiumAnchor = pod ? placePoint({ ...p.placement, y: 0 }, [(pod.min[0] + pod.max[0]) / 2, p.podiumMm / 2, (pod.min[2] + pod.max[2]) / 2]) : null;
        return { anchor: placePoint(p.placement, [eyeX - 60, p.heightMm + 30, 0]), lines, maxW, size: estimateLabelSize(lines, maxW, !!standLine), podiumAnchor };
      }),
    [persons, unit, tc],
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
        const refs = personRefs(runtime, p.id);
        return (
          <group key={p.id}>
            <group
              // Standort am Boden; der Körper ist darin um Schuhe + Podest angehoben (placement.y). Der Animator
              // bewegt die Gruppen Bild für Bild (Gehen, Umstellen, Szenen).
              ref={bindGroup(runtime, p.id, 'outer')}
              position={[p.placement.x, 0, p.placement.z]}
              rotation={[0, p.placement.yaw, 0]}
              {...(onBodyClick
                ? {
                    onClick: (e: ThreeEvent<MouseEvent>) => {
                      // Nur echte Klicks, kein Verschieben der Ansicht oder der Person
                      if (e.delta > DRAG_THRESHOLD_PX) return;
                      e.stopPropagation();
                      onBodyClick();
                    },
                  }
                : {})}
              {...(onMove
                ? {
                    onPointerOver: () => {
                      if (!drag.current) setCursor('grab');
                    },
                    onPointerOut: () => {
                      if (!drag.current) setCursor('');
                    },
                    onPointerDown: (e: ThreeEvent<PointerEvent>) => {
                      if (e.button !== 0) return;
                      e.stopPropagation();
                      (e.target as unknown as { setPointerCapture?: (id: number) => void }).setPointerCapture?.(e.pointerId);
                      const dir = get().camera.getWorldDirection(new THREE.Vector3());
                      // Von oben/schräg: Boden-parallele Ebene durch den Greifpunkt; waagerechte Ansicht: Bildebene
                      const plane =
                        Math.abs(dir.y) > 0.3
                          ? new THREE.Plane(new THREE.Vector3(0, 1, 0), -e.point.y)
                          : new THREE.Plane().setFromNormalAndCoplanarPoint(dir, e.point);
                      drag.current = {
                        id: p.id,
                        plane,
                        dx: p.placement.x - e.point.x,
                        dz: p.placement.z - e.point.z,
                        startX: e.nativeEvent.clientX,
                        startY: e.nativeEvent.clientY,
                        moved: false,
                        x: p.placement.x,
                        z: p.placement.z,
                      };
                      setControls(false);
                    },
                    onPointerMove: (e: ThreeEvent<PointerEvent>) => {
                      const d = drag.current;
                      if (!d || d.id !== p.id) return;
                      e.stopPropagation();
                      if (!d.moved) {
                        if (Math.hypot(e.nativeEvent.clientX - d.startX, e.nativeEvent.clientY - d.startY) < DRAG_THRESHOLD_PX) return;
                        d.moved = true;
                        setCursor('grabbing');
                      }
                      if (!e.ray.intersectPlane(d.plane, hit)) return;
                      d.x = hit.x + d.dx;
                      d.z = hit.z + d.dz;
                      onMove(p.id, d.x, d.z);
                    },
                    onPointerUp: (e: ThreeEvent<PointerEvent>) => {
                      if (!drag.current || drag.current.id !== p.id) return;
                      e.stopPropagation();
                      endDrag(e);
                    },
                    onLostPointerCapture: () => {
                      if (drag.current?.id === p.id) endDrag(null);
                    },
                  }
                : {})}
            >
              <group
                ref={bindGroup(runtime, p.id, 'soles')}
                position={[0, p.podiumMm, 0]}
              >
                {p.footwearMm > 0 && <Soles feet={p.human.landmarks.feet} stand={p.stand} />}
              </group>
              <group
                ref={bindGroup(runtime, p.id, 'lift')}
                position={[0, p.placement.y ?? 0, 0]}
              >
                <group
                  ref={bindGroup(runtime, p.id, 'scale')}
                >
                  <HumanBody
                    human={p.human}
                    skinColor={tone.body}
                    areolaColor={tone.glans}
                    hairDensity={HAIR[it.content.appearance.bodyHair]}
                    headHair={(it.content.appearance.headHair ?? 'buzz') === 'buzz'}
                    medical={false}
                    poseRef={refs.pose}
                    {...(overlay ? { tint: it.color, opacity: 0.42 } : {})}
                  >
                    {/* Haare als Kind des posierten Körpers: folgen Kopf und Brust */}
                    {p.hair && !overlay && <HumanHair hair={p.hair.asset} positions={p.hair.positions} tint={p.hair.tint} />}
                  </HumanBody>
                </group>
              </group>
            </group>
            {p.podiumMm > 0 && (
              // Podest am Platz (bleibt stehen, wenn die Person weggeht; wächst beim Ändern aus dem Boden)
              <group position={[p.placement.x, 0, p.placement.z]} rotation={[0, p.placement.yaw, 0]}>
                <group
                  ref={bindGroup(runtime, p.id, 'podium')}
                >
                  <Podium feet={p.human.landmarks.feet} podiumMm={p.podiumMm} />
                </group>
              </group>
            )}
            <group
              ref={bindGroup(runtime, p.id, 'label')}
            >
            {showLabels && (
              <Label position={label.anchor} testId="person-label">
                <div className="dim-label person" style={{ borderLeftColor: it.color, maxWidth: label.maxW, transform: labelShift(levels[idx] ?? 0, label.size) }}>
                  <b>{label.lines[0]}</b>
                  {label.lines.slice(1).map((l, i) => (
                    <span key={i} className={i === 0 && p.standMm > 0 ? 'stand-line' : undefined}>
                      {l}
                    </span>
                  ))}
                </div>
              </Label>
            )}
            </group>
            {showLabels && label.podiumAnchor && (
              <Label position={label.podiumAnchor} testId="podium-label">
                <div className="dim-label podium-label">{tc.podiumLabel(formatLength(p.podiumMm, unit))}</div>
              </Label>
            )}
          </group>
        );
      })}
    </>
  );
}

function levelY(levels: readonly BodyLevel[], id: BodyLevelId): number | null {
  return levels.find((l) => l.id === id)?.y ?? null;
}

/** Abstand ≤ 15 mm gilt als „auf Höhe“. */
const AT_LEVEL_MM = 15;

/**
 * „Reicht bis“: Höhen ab Boden – die Messpunkte einer Person liegen um ihre Anhebung (Schuhe + Podest) höher. Die Lage
 * am Körper der anderen Person wird in deren Körperkoordinaten bestimmt (Welthöhe minus deren Anhebung); der Anteil
 * bezieht sich auf deren Körpergröße.
 */
export function ReachList({ persons, unit, baselineId }: { persons: ScenePerson[]; unit: LengthUnit; baselineId: string }): ReactNode {
  const t = useT();
  const tc = t.compare;
  const base = persons.find((p) => p.id === baselineId) ?? persons[0];
  if (!base || persons.length < 2) return null;
  const fmtPct = (x: number) => formatPercent(x, 0);
  /** Wo liegt die Welthöhe `y` am Körper von `on`? */
  const phrase = (on: ScenePerson, y: number) => {
    const r = reachOn(on.levels, on.heightMm, y - on.standMm);
    const d = Math.abs(r.offsetMm);
    const where = d <= AT_LEVEL_MM ? tc.levelAt[r.nearest] : (r.offsetMm > 0 ? tc.above : tc.below)(formatLength(d, unit), tc.levelRel[r.nearest]);
    return { where, share: tc.reachShare(fmtPct(r.fractionOfHeight)) };
  };
  const rows: { key: string; label: string; where: string; share: string }[] = [];
  const notes: string[] = [];
  for (const p of persons) if (p.heightAssumed) notes.push(tc.heightAssumed(p.alias, formatLength(p.heightMm, unit)));
  /** Höhe des Scheitels ab Boden (Körpergröße + Schuhe + Podest). */
  const top = (p: ScenePerson) => p.heightMm + p.standMm;
  for (const other of persons) {
    if (other.id === base.id) continue;
    // Körpergrößen (ohne Schuhe/Podest)
    const [bt, bs] = base.heightMm >= other.heightMm ? [base, other] : [other, base];
    const diff = bt.heightMm - bs.heightMm;
    rows.push({
      key: `${other.id}-diff`,
      label: diff < 5 ? tc.heightSame(bt.alias, bs.alias) : tc.heightDiff(bt.alias, bs.alias, formatLength(diff, unit), `−${fmtPct(diff / bt.heightMm)}`),
      where: '',
      share: '',
    });
    // Ab hier Höhen ab Boden
    const [tall, short] = top(base) >= top(other) ? [base, other] : [other, base];
    if (base.standMm > 0 || other.standMm > 0) {
      const d = top(tall) - top(short);
      rows.push({
        key: `${other.id}-eff`,
        label: d < 5 ? tc.effSame(tall.alias, short.alias, formatLength(top(tall), unit)) : tc.effDiff(tall.alias, short.alias, formatLength(d, unit), formatLength(top(tall), unit), formatLength(top(short), unit)),
        where: '',
        share: '',
      });
    }
    rows.push({ key: `${other.id}-crown`, label: tc.reachCrown(short.alias, tall.alias), ...phrase(tall, top(short)) });
    const eyes = levelY(short.levels, 'eyes');
    if (eyes !== null) rows.push({ key: `${other.id}-eyes`, label: tc.reachEyes(short.alias, tall.alias), ...phrase(tall, eyes + short.standMm) });
    const baseT = levelY(tall.levels, 'penisBase');
    const baseS = levelY(short.levels, 'penisBase');
    if (baseT !== null) rows.push({ key: `${other.id}-baseT`, label: tc.reachBase(tall.alias, short.alias), ...phrase(short, baseT + tall.standMm) });
    if (baseS !== null) rows.push({ key: `${other.id}-baseS`, label: tc.reachBase(short.alias, tall.alias), ...phrase(tall, baseS + short.standMm) });
  }
  return (
    <>
      <ul className="reach-list" data-testid="reach-list">
        {rows.map((r) => (
          <li key={r.key}>
            <strong>{r.label}</strong>
            {r.where && <span>{r.where}</span>}
            {r.share && <span className="small muted">{r.share}</span>}
          </li>
        ))}
      </ul>
      {notes.map((n) => (
        <p key={n} className="small muted">
          {n}
        </p>
      ))}
    </>
  );
}
