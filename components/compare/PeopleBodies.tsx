'use client';
/**
 * Ganzkörper-Vergleich: Körper der Personen (platziert) mit Namens-/Größenbeschriftung über dem Kopf,
 * und die Auswertung „reicht bis“ (Scheitel, Augenhöhe, Penisansatz der einen Person am Körper der anderen).
 *
 * Verschieben: Körper mit der Maus/dem Finger greifen und über den Boden ziehen (Kamerasteuerung ist währenddessen
 * pausiert). Ein Klick ohne Bewegung bleibt der Zoom auf das Becken.
 */
import { useThree, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { placePoint } from '@/domain/comparison/arrangement';
import type { ProfileContent } from '@/domain/measurement/schema';
import { formatLength, formatPercent, type LengthUnit } from '@/domain/units';
import { HumanBody } from '@/rendering/HumanBody';
import { HumanHair } from '@/rendering/HumanHair';
import { reachOn, type BodyLevel, type BodyLevelId } from '@/rendering/human/bodyLevels';
import { Label } from '@/rendering/parts/Label';
import { skinTone } from '@/rendering/skin';
import { useT } from '@/i18n';
import type { ScenePerson } from './usePeopleScene';
import { estimateLabelSize, labelShift, useLabelLevels } from './useLabelLevels';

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

/** Zweizeilige Namensbeschriftung: Name (bei „Name · Zusatz“ der erste Teil) und Körpergröße mit Zusatz. */
function labelLines(alias: string, height: string): [string, string] {
  const [name, ...rest] = alias.split(' · ');
  return [name ?? alias, [height, ...rest].join(' · ')];
}

/** Höchstbreite der Beschriftung (px): bei vielen Personen schmaler, längere Namen werden gekürzt (…). */
const LABEL_MAX_W = 230;
const LABEL_MAX_W_CROWDED = 150;

export function PeopleBodies({
  persons,
  items,
  unit,
  showLabels = true,
  onBodyClick,
  onMove,
  onMoveEnd,
}: {
  persons: ScenePerson[];
  items: { id: string; content: ProfileContent; color: string }[];
  unit: LengthUnit;
  showLabels?: boolean;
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

  const labels = useMemo(
    () =>
      persons.map((p) => {
        const eyeX = (p.human.landmarks.eyes[0]!.center[0] + p.human.landmarks.eyes[1]!.center[0]) / 2;
        const lines = labelLines(p.alias, formatLength(p.heightMm, unit));
        const maxW = persons.length > 5 ? LABEL_MAX_W_CROWDED : LABEL_MAX_W;
        return { anchor: placePoint(p.placement, [eyeX - 60, p.heightMm + 30, 0]), lines, maxW, size: estimateLabelSize(lines, maxW, false) };
      }),
    [persons, unit],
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
            <group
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
              <HumanBody
                human={p.human}
                skinColor={tone.body}
                areolaColor={tone.glans}
                hairDensity={HAIR[it.content.appearance.bodyHair]}
                headHair={(it.content.appearance.headHair ?? 'buzz') === 'buzz'}
                medical={false}
              />
              {p.hair && <HumanHair hair={p.hair.asset} positions={p.hair.positions} tint={p.hair.tint} />}
            </group>
            {showLabels && (
              <Label position={label.anchor} testId="person-label">
                <div className="dim-label person" style={{ borderLeftColor: it.color, maxWidth: label.maxW, transform: labelShift(levels[idx] ?? 0, label.size) }}>
                  <b>{label.lines[0]}</b>
                  <span>{label.lines[1]}</span>
                </div>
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

export function ReachList({ persons, unit, baselineId }: { persons: ScenePerson[]; unit: LengthUnit; baselineId: string }): ReactNode {
  const t = useT();
  const tc = t.compare;
  const base = persons.find((p) => p.id === baselineId) ?? persons[0];
  if (!base || persons.length < 2) return null;
  const fmtPct = (x: number) => formatPercent(x, 0);
  const phrase = (levels: readonly BodyLevel[], heightMm: number, y: number) => {
    const r = reachOn(levels, heightMm, y);
    const d = Math.abs(r.offsetMm);
    const where = d <= AT_LEVEL_MM ? tc.levelAt[r.nearest] : (r.offsetMm > 0 ? tc.above : tc.below)(formatLength(d, unit), tc.levelRel[r.nearest]);
    return { where, share: tc.reachShare(fmtPct(r.fractionOfHeight)) };
  };
  const rows: { key: string; label: string; where: string; share: string }[] = [];
  const notes: string[] = [];
  for (const p of persons) if (p.heightAssumed) notes.push(tc.heightAssumed(p.alias, formatLength(p.heightMm, unit)));
  for (const other of persons) {
    if (other.id === base.id) continue;
    const [tall, short] = base.heightMm >= other.heightMm ? [base, other] : [other, base];
    const diff = tall.heightMm - short.heightMm;
    rows.push({
      key: `${other.id}-diff`,
      label: diff < 5 ? tc.heightSame(tall.alias, short.alias) : tc.heightDiff(tall.alias, short.alias, formatLength(diff, unit), `−${fmtPct(diff / tall.heightMm)}`),
      where: '',
      share: '',
    });
    const crown = phrase(tall.levels, tall.heightMm, short.heightMm);
    rows.push({ key: `${other.id}-crown`, label: tc.reachCrown(short.alias, tall.alias), ...crown });
    const eyes = levelY(short.levels, 'eyes');
    if (eyes !== null) rows.push({ key: `${other.id}-eyes`, label: tc.reachEyes(short.alias, tall.alias), ...phrase(tall.levels, tall.heightMm, eyes) });
    const baseT = levelY(tall.levels, 'penisBase');
    const baseS = levelY(short.levels, 'penisBase');
    if (baseT !== null) rows.push({ key: `${other.id}-baseT`, label: tc.reachBase(tall.alias, short.alias), ...phrase(short.levels, short.heightMm, baseT) });
    if (baseS !== null) rows.push({ key: `${other.id}-baseS`, label: tc.reachBase(short.alias, tall.alias), ...phrase(tall.levels, tall.heightMm, baseS) });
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
