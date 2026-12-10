'use client';
/**
 * Animator des Ganzkörper-Vergleichs: ein einziges `useFrame` (Priorität −1, vor dem Skelett) bewegt alle Personen –
 * Bild für Bild über Refs, ohne React-Neurendern.
 *
 * - Szene aktiv (`plan`): Ort, Blick, Gehen und Gesten aus dem Plan.
 * - Sonst „Umstellen“: Ändert sich der Platz (Sortieren, ◀ ▶, Hinzufügen/Entfernen) oder endet eine Szene, geht bzw.
 *   gleitet die Person vom gezeigten Ort zum neuen Platz. Neu hinzugekommene Personen laufen von der Seite ein.
 *   Beim Ziehen, beim Wechsel der Anordnung und bei „Bewegung reduzieren“ springen sie sofort.
 * - Schuhe/Podest: Anhebung gleitet, das Podest wächst aus dem Boden; abseits des Platzes steht man auf dem Boden.
 * - Modelle (Penis) folgen dem Beckenknochen (`ViewerModel.transformRef`).
 * Endzustände sind exakt die statischen Plätze und Höhen.
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { PersonArrangement } from '@/domain/comparison/arrangement';
import { headingYaw, motionAt, movesEnd, relocationMoves, walkTo, WALK_IN_SPEED_MM_S, type Move, type MotionState, type Spot } from '@/domain/comparison/choreography';
import { smoothstep } from '@/domain/animation/timeline';
import { evaluatePose, modelTransform, NO_GESTURE, type Gesture, type Placed } from './motion';
import { modelTransformRef, personRefs, type StageRuntime } from './runtime';
import { sceneTime, type ScenePlan, type StagePerson } from './scenes';

export interface AnimatorInput {
  persons: StagePerson[];
  runtime: StageRuntime;
  arrangement: PersonArrangement;
  /** Gerade gezogene Person (folgt dem Zeiger sofort). */
  dragId: string | null;
  plan: ScenePlan | null;
  /** Start der Szene (`performance.now()`, ms) und ob sie übersprungen ist. */
  planClock: { startedAt: number; skipped: boolean } | null;
  /** Vorschau „Was wäre wenn“: gleichmäßig skaliert. */
  preview: { id: string; heightMm: number } | null;
  reduced: boolean;
  onDone: (token: number) => void;
  /** Ende aller laufenden Umstellungen (`performance.now()`, ms). */
  onSettle: (endMs: number) => void;
}

interface Live {
  sp: StagePerson;
  cur: Spot;
  fwDisp: number;
  podDisp: number;
  podiumMm: number;
  /** Gezeigter Anteil der Podesthöhe (wächst aus dem Boden). */
  podiumScale: number;
  gesture: Gesture;
  settle: { moves: Move[]; t0: number; end: number } | null;
  inScene: boolean;
}

/** Zeitkonstante für Anhebung und Podest (s). */
const LIFT_TAU = 0.13;
const near = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z) < 0.5 && Math.abs(a.yaw - b.yaw) < 1e-4;
const still = (s: Spot): MotionState => ({ ...s, gait: 0, stepPhase: 0, amp: 0, moving: false });

/** Exponentielle Annäherung; nahe am Ziel exakt. */
function approach(cur: number, target: number, dt: number, tau: number): number {
  const next = target + (cur - target) * Math.exp(-dt / tau);
  return Math.abs(next - target) < 0.05 ? target : next;
}

export function usePeopleAnimator(input: AnimatorInput): void {
  const inputRef = useRef(input);
  useLayoutEffect(() => {
    inputRef.current = input;
  });
  // Neue Szene, neue Plätze, Vorschau: ein Bild anstoßen (der Viewer rendert nur bei Bedarf)
  const invalidate = useThree((s) => s.invalidate);
  const { plan, persons, preview, arrangement, planClock } = input;
  useEffect(() => {
    invalidate();
  }, [plan, persons, preview, arrangement, planClock, invalidate]);
  const lives = useRef(new Map<string, Live>());
  const seen = useRef<{ persons: StagePerson[] | null; arrangement: PersonArrangement | null; initialized: boolean; doneToken: number; planToken: number; settleEnd: number }>({
    persons: null,
    arrangement: null,
    initialized: false,
    doneToken: 0,
    planToken: 0,
    settleEnd: 0,
  });

  useFrame((state, delta) => {
    const inp = inputRef.current;
    const s = seen.current;
    const nowMs = performance.now();
    const now = nowMs / 1000;
    const dt = Math.min(0.1, Math.max(0, delta));
    const reduced = inp.reduced;
    let active = false;

    // ---- Personen abgleichen (neue Plätze, neue/entfernte Personen) ----
    if (s.persons !== inp.persons || s.arrangement !== inp.arrangement) {
      const arrangementChanged = s.arrangement !== null && s.arrangement !== inp.arrangement;
      const map = lives.current;
      const ids = new Set(inp.persons.map((p) => p.p.id));
      for (const id of [...map.keys()]) if (!ids.has(id)) map.delete(id);
      const minZ = Math.min(...inp.persons.map((p) => p.slot.z));
      for (const sp of inp.persons) {
        const id = sp.p.id;
        const live = map.get(id);
        if (!live) {
          const fresh: Live = {
            sp,
            cur: { ...sp.slot },
            fwDisp: sp.p.footwearMm,
            podDisp: sp.p.podiumMm,
            podiumMm: sp.p.podiumMm,
            podiumScale: 1,
            gesture: { ...NO_GESTURE },
            settle: null,
            inScene: false,
          };
          // Später hinzugekommen: von der Seite einlaufen (nur in der Reihe)
          if (s.initialized && !reduced && !arrangementChanged && inp.arrangement === 'sideBySide') {
            const from: Spot = { x: sp.slot.x, z: minZ - 1800, yaw: headingYaw(0, 1) };
            const moves = walkTo(from, [sp.slot], { start: 0, speed: WALK_IN_SPEED_MM_S, finalYaw: sp.slot.yaw });
            fresh.settle = { moves, t0: now, end: now + movesEnd(moves) };
            fresh.cur = from;
            fresh.podDisp = 0;
          }
          map.set(id, fresh);
          continue;
        }
        const old = live.sp;
        live.sp = sp;
        if (!near(old.slot, sp.slot)) {
          if (arrangementChanged || reduced || inp.dragId === id) {
            live.cur = { ...sp.slot };
            live.settle = null;
          } else if (!live.inScene) {
            const moves = relocationMoves(live.cur, sp.slot);
            live.settle = moves.length ? { moves, t0: now, end: now + movesEnd(moves) } : null;
          }
          // Podest steht am neuen Platz und wächst dort aus dem Boden
          if (sp.p.podiumMm > 0 && !reduced && inp.dragId !== id) live.podiumScale = 0;
        }
        if (sp.p.podiumMm !== live.podiumMm) {
          live.podiumScale = reduced || !(sp.p.podiumMm > 0) ? 1 : Math.min(1, live.podiumMm / sp.p.podiumMm);
          live.podiumMm = sp.p.podiumMm;
        }
        if (reduced) {
          live.fwDisp = sp.p.footwearMm;
          live.podDisp = sp.p.podiumMm;
          live.podiumScale = 1;
        }
      }
      if (inp.persons.length) s.initialized = true;
      s.persons = inp.persons;
      s.arrangement = inp.arrangement;
      active = true;
    }

    // ---- Szene ----
    const plan = inp.plan;
    const t = plan && inp.planClock ? sceneTime(inp.planClock.startedAt, inp.planClock.skipped, plan.duration, nowMs) : 0;
    if (plan) {
      if (s.planToken !== plan.token) {
        s.planToken = plan.token;
        active = true;
      }
      if (t >= plan.duration) {
        if (s.doneToken !== plan.token) {
          s.doneToken = plan.token;
          inp.onDone(plan.token);
        }
      } else active = true;
    }

    // ---- je Person ----
    let settleEnd = 0;
    for (const live of lives.current.values()) {
      const sp = live.sp;
      const id = sp.p.id;
      const refs = personRefs(inp.runtime, id);
      const f = plan ? plan.frame(id, t) : null;
      let motion: MotionState;
      if (f) {
        motion = f.motion;
        live.inScene = true;
        live.settle = null;
      } else {
        if (live.inScene) {
          // Szene vorbei: vom gezeigten Ort zurück an den Platz
          live.inScene = false;
          const moves = reduced ? [] : relocationMoves(live.cur, sp.slot);
          live.settle = moves.length ? { moves, t0: now, end: now + movesEnd(moves) } : null;
          if (!live.settle) live.cur = { ...sp.slot };
        }
        if (live.settle) {
          motion = motionAt(live.settle.moves, now - live.settle.t0, sp.slot);
          if (now >= live.settle.end) {
            live.settle = null;
            motion = still(sp.slot);
          } else settleEnd = Math.max(settleEnd, live.settle.end);
        } else motion = still(sp.slot);
      }
      live.cur = { x: motion.x, z: motion.z, yaw: motion.yaw };
      if (motion.moving) active = true;

      // Gesten: in der Szene exakt, danach weich zurück in die Ruhe
      const g = live.gesture;
      if (f) {
        g.reach = f.reach ?? 0;
        g.duck = f.duck ?? 0;
        g.look = f.look ?? g.look;
        g.lookW = f.look ? (f.lookW ?? 1) : 0;
      } else if (g.reach || g.duck || g.lookW) {
        const k = reduced ? 0 : Math.exp(-dt / 0.28);
        g.reach = g.reach * k < 0.002 ? 0 : g.reach * k;
        g.duck = g.duck * k < 0.002 ? 0 : g.duck * k;
        g.lookW = g.lookW * k < 0.002 ? 0 : g.lookW * k;
        active = true;
      }

      // Anhebung: Schuhe immer, Podest nur am eigenen Platz
      const dist = Math.hypot(live.cur.x - sp.slot.x, live.cur.z - sp.slot.z);
      const podTarget = sp.p.podiumMm * smoothstep(260, 60, dist);
      if (reduced) {
        live.fwDisp = sp.p.footwearMm;
        live.podDisp = podTarget;
        live.podiumScale = 1;
      } else {
        const fw = approach(live.fwDisp, sp.p.footwearMm, dt, LIFT_TAU);
        const pd = approach(live.podDisp, podTarget, dt, LIFT_TAU);
        const ps = approach(live.podiumScale, 1, dt, LIFT_TAU);
        if (fw !== live.fwDisp || pd !== live.podDisp || ps !== live.podiumScale || fw !== sp.p.footwearMm || pd !== podTarget || ps !== 1) active = true;
        live.fwDisp = fw;
        live.podDisp = pd;
        live.podiumScale = ps;
      }
      const lift = live.fwDisp + live.podDisp;

      const scale = f?.scale ?? (inp.preview && inp.preview.id === id && sp.p.heightMm > 0 ? inp.preview.heightMm / sp.p.heightMm : 1);
      const visible = !f?.hidden;
      const placed: Placed = { x: live.cur.x, z: live.cur.z, yaw: live.cur.yaw, lift, scale };
      const pose = evaluatePose(sp.kit, motion, g, placed);
      refs.pose.current = pose;

      if (refs.outer) {
        refs.outer.position.set(placed.x, 0, placed.z);
        refs.outer.rotation.set(0, placed.yaw, 0);
        refs.outer.visible = visible;
      }
      refs.lift?.position.set(0, lift, 0);
      refs.scale?.scale.setScalar(scale);
      if (refs.soles) {
        refs.soles.position.set(0, live.podDisp, 0);
        refs.soles.scale.set(1, sp.p.footwearMm > 0 ? Math.max(1e-3, live.fwDisp / sp.p.footwearMm) : 1, 1);
      }
      refs.podium?.scale.set(1, Math.max(1e-3, live.podiumScale), 1);
      if (refs.label) {
        refs.label.position.set(placed.x - sp.slot.x, lift - sp.p.standMm, placed.z - sp.slot.z);
        refs.label.visible = visible;
      }
      modelTransformRef(inp.runtime, id).current = modelTransform(sp.kit, pose, sp.p.anchor, placed, visible);
    }

    if (Math.abs(settleEnd * 1000 - s.settleEnd) > 1) {
      s.settleEnd = settleEnd * 1000;
      inp.onSettle(settleEnd * 1000);
    }
    if (active) state.invalidate();
  }, -1);
}
