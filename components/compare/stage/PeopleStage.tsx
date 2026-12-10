'use client';
/**
 * Ganzkörper-Vergleich im Viewer mit Animationen: Körper und Beschriftungen (`PeopleBodies`), der Animator
 * (Gehen, Umstellen, Szenen, Anhebung), die Einblendungen der laufenden Szene und die Bühne (Sonne, Höhenlinien).
 * Liest die seltenen Zustandswechsel aus `state/compareAnim` und meldet Kamera-Einstellungen und das Ende von Szenen
 * dorthin zurück.
 */
import { useThree } from '@react-three/fiber';
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import type { PersonArrangement } from '@/domain/comparison/arrangement';
import type { CameraMode } from '@/domain/comparison/comparison';
import type { ProfileContent } from '@/domain/measurement/schema';
import type { LengthUnit } from '@/domain/units';
import type { Bounds } from '@/rendering/parts/Scenery';
import { useCompareAnim } from '@/state/compareAnim';
import { PeopleBodies } from '../PeopleBodies';
import type { ScenePerson } from '../usePeopleScene';
import { personKit } from './motion';
import { type StageRuntime } from './runtime';
import { buildEgoPlan, buildScene, sceneTime, type BuildContext, type StagePerson } from './scenes';
import { SceneVisuals } from './SceneVisuals';
import { HeightLines, SunShadows } from './StageEffects';
import { usePeopleAnimator } from './usePeopleAnimator';

const REDUCED_QUERY = '(prefers-reduced-motion: reduce)';

function subscribeReduced(cb: () => void): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const m = window.matchMedia(REDUCED_QUERY);
  m.addEventListener('change', cb);
  return () => m.removeEventListener('change', cb);
}

/** „Bewegung reduzieren“ (Systemeinstellung), live. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReduced,
    () => typeof window !== 'undefined' && !!window.matchMedia?.(REDUCED_QUERY).matches,
    () => false,
  );
}

export interface PeopleStageProps {
  persons: ScenePerson[];
  items: { id: string; alias: string; content: ProfileContent; color: string }[];
  unit: LengthUnit;
  runtime: StageRuntime;
  arrangement: PersonArrangement;
  view: CameraMode;
  bounds: Bounds | null;
  dragId: string | null;
  /** Zimmertür neben der Reihe (Mitte am Boden), falls eingeblendet. */
  door: { x: number; z: number } | null;
  showLabels: boolean;
  onBodyClick?: () => void;
  onMove?: (id: string, x: number, z: number) => void;
  onMoveEnd?: (id: string, x: number, z: number) => void;
}

export function PeopleStage(props: PeopleStageProps) {
  const { persons, items, unit, runtime, arrangement, view, bounds, dragId, door, showLabels } = props;
  const scene = useCompareAnim((s) => s.scene);
  const egoId = useCompareAnim((s) => s.egoId);
  const egoToken = useCompareAnim((s) => s.egoToken);
  const egoStartedAt = useCompareAnim((s) => s.egoStartedAt);
  const overlay = useCompareAnim((s) => s.overlay);
  const sun = useCompareAnim((s) => s.sun);
  const heightLines = useCompareAnim((s) => s.heightLines);
  const sound = useCompareAnim((s) => s.sound);
  const preview = useCompareAnim((s) => s.whatIfPreview);
  const markDone = useCompareAnim((s) => s.markDone);
  const setSceneShot = useCompareAnim((s) => s.setSceneShot);
  const setEgoShot = useCompareAnim((s) => s.setEgoShot);
  const setEgoInfo = useCompareAnim((s) => s.setEgoInfo);
  const setSettleEnd = useCompareAnim((s) => s.setSettleEnd);
  const size = useThree((s) => s.size);
  const reduced = useReducedMotion();
  // Seitenverhältnis grob gerundet (nur für die Ego-Perspektive; kein Neuaufbau bei jeder Größenänderung)
  const aspect = Math.round((size.width / Math.max(1, size.height)) * 10) / 10;

  const stagePersons: StagePerson[] = useMemo(
    () =>
      persons.flatMap((p) => {
        const kit = personKit(p.human);
        if (!kit) return [];
        const color = items.find((i) => i.id === p.id)?.color ?? '#888';
        return [{ p, kit, color, slot: { x: p.placement.x, z: p.placement.z, yaw: p.placement.yaw } }];
      }),
    [persons, items],
  );
  const ctx: BuildContext = useMemo(() => ({ persons: stagePersons, arrangement, door, aspect }), [stagePersons, arrangement, door, aspect]);

  const plan = useMemo(() => {
    if (egoId) return buildEgoPlan(ctx, egoId, egoToken);
    if (scene) return buildScene(scene.kind, ctx, scene.token, scene.pair);
    return null;
  }, [ctx, egoId, egoToken, scene]);
  const planClock = useMemo(
    () => (egoId ? { startedAt: egoStartedAt, skipped: reduced } : scene ? { startedAt: scene.startedAt, skipped: scene.skipped } : null),
    [egoId, egoStartedAt, reduced, scene],
  );

  // Kamera der Szene bzw. der Ego-Perspektive melden (nur bei Wechsel)
  const shotKey = plan?.shot ? `${plan.shot.kind}:${plan.shot.key}` : '';
  useEffect(() => {
    if (plan?.kind === 'ego') setEgoShot(plan.shot);
    else if (scene) setSceneShot(scene.token, plan?.shot ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shotKey]);
  // Ego-Perspektive: Augenhöhe und Blickwinkel für die Seitenleiste
  useEffect(() => {
    const v = plan?.visuals;
    if (plan?.kind === 'ego' && v?.kind === 'ego') setEgoInfo({ egoId: v.egoId, eyeMm: v.eyeMm, rows: v.items.map((i) => ({ id: i.id, angleRad: i.angleRad, riseMm: i.riseMm })) });
    else setEgoInfo(null);
  }, [plan, setEgoInfo]);
  // Szene nicht möglich (z. B. ohne Tür oder ohne zweite Person): sofort als beendet melden
  useEffect(() => {
    if (scene && !plan) markDone(scene.token);
  }, [scene, plan, markDone]);

  const onDone = useCallback((token: number) => markDone(token), [markDone]);
  usePeopleAnimator({ persons: stagePersons, runtime, arrangement, dragId, plan, planClock, preview, reduced, onDone, onSettle: setSettleEnd });

  const clock = useCallback(() => (plan && planClock ? sceneTime(planClock.startedAt, planClock.skipped, plan.duration, performance.now()) : 0), [plan, planClock]);
  const names = useMemo(() => new Map(items.map((i) => [i.id, i.alias.split(' · ')[0] ?? i.alias])), [items]);

  return (
    <>
      <PeopleBodies
        persons={persons}
        items={items}
        unit={unit}
        runtime={runtime}
        overlay={overlay}
        showLabels={showLabels && !plan?.hideLabels}
        {...(props.onBodyClick ? { onBodyClick: props.onBodyClick } : {})}
        {...(props.onMove ? { onMove: props.onMove } : {})}
        {...(props.onMoveEnd ? { onMoveEnd: props.onMoveEnd } : {})}
      />
      {plan && <SceneVisuals plan={plan} clock={clock} unit={unit} sound={sound} names={names} />}
      {sun && bounds && <SunShadows bounds={bounds} view={view} />}
      {heightLines && stagePersons.length > 0 && <HeightLines persons={stagePersons} unit={unit} alongZ={arrangement === 'sideBySide'} />}
    </>
  );
}
