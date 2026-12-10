/**
 * Szenen des Ganzkörper-Vergleichs als Pläne: je Person ein Zustand zur Zeit t (Ort, Blick, Gehen, Gesten,
 * Maßstab) plus die Daten für die Einblendungen (Messlatten, Säulen, Wand mit Marken, Hand, Blickwinkel) und die
 * Kamera-Einstellung. Abläufe und Zeiten aus `domain/comparison/choreography.ts`; Endzustände sind exakt die
 * berechneten Werte (Plätze, Größen, Reichhöhen, Berührung).
 */
import { easeInOutCubic, easeInOutSine, progress, smoothstep } from '@/domain/animation/timeline';
import type { PersonArrangement } from '@/domain/comparison/arrangement';
import {
  backToBackContact,
  backToBackPlan,
  doorDuckShare,
  doorPlan,
  egoView,
  encounterPlan,
  gaze,
  GROW_TIMING,
  headingYaw,
  growHeight,
  growStartMm,
  measureDuration,
  measureSchedule,
  motionAt,
  movesEnd,
  REACH_TIMING,
  walkInPlan,
  walkTo,
  type Move,
  type MotionState,
  type Spot,
} from '@/domain/comparison/choreography';
import { DOOR } from '@/domain/comparison/roomReferences';
import type { PersonStand } from '@/domain/comparison/stand';
import type { Vec3 } from '@/rendering/human/rig';
import type { CameraShot } from '@/rendering/ModelViewer';
import type { SceneKind } from '@/state/compareAnim';
import type { ScenePerson } from '../usePeopleScene';
import { toWorld, type PersonKit, type Placed } from './motion';

/** Person auf der Bühne: Szene-Daten, Körper-Kit, Farbe und Platz. */
export interface StagePerson {
  p: ScenePerson;
  kit: PersonKit;
  color: string;
  slot: Spot;
}

/** Zustand einer Person in einer Szene. */
export interface SceneFrame {
  motion: MotionState;
  scale?: number;
  reach?: number;
  duck?: number;
  look?: Vec3 | null;
  lookW?: number;
  /** Ausgeblendet (Ego-Perspektive: man sieht sich nicht selbst). */
  hidden?: boolean;
}

export interface MeasureItem {
  id: string;
  color: string;
  /** Platz (mit Anhebung) für die Weltlage von Latte und Pfosten. */
  placed: Placed;
  crown: Vec3;
  /** Rückseite und Vorderseite des Körpers (lokal x). */
  backX: number;
  frontX: number;
  /** Pfosten hinter der Person; „Rücken an Rücken“ davor (dahinter steht die andere Person). */
  postSide: 'back' | 'front';
  heightMm: number;
  standMm: number;
  drop: number;
  land: number;
  counted: number;
}

export interface BarItem {
  id: string;
  color: string;
  /** Fußpunkt der Säule (Welt). */
  base: Vec3;
  heightMm: number;
  startMm: number;
}

export interface ReachItem {
  id: string;
  color: string;
  /** Marke an der Wand (Welt, Höhe ab Boden). */
  mark: Vec3;
  reachMm: number;
  /** Reichhöhe über der Standfläche (Körper) und Anhebung. */
  bodyReachMm: number;
  standMm: number;
  /** Richtung entlang der Wand (Breite der Marke). */
  along: 'x' | 'z';
}

export interface ReachWall {
  center: Vec3;
  width: number;
  height: number;
  /** Normale der Wand zeigt zur Kamera: x (Frontansicht) oder z (Seitenansicht). */
  facing: 'x' | 'z';
}

export interface HandData {
  tallId: string;
  shortId: string;
  /** Scheitel (Welt) beider bei Berührung. */
  tallCrown: Vec3;
  shortCrown: Vec3;
  /** Unterschied der Scheitelhöhen über dem Boden (mm, exakt). */
  diffMm: number;
  /** Unterschied der Körpergrößen (ohne Schuhe/Podest). */
  bodyDiffMm: number;
  contact: number;
}

export interface GazeItem {
  id: string;
  color: string;
  anchor: Vec3;
  angleRad: number;
  riseMm: number;
  otherId: string;
}

export type SceneVisuals =
  | { kind: 'none' }
  | { kind: 'measure'; items: MeasureItem[] }
  | { kind: 'grow'; items: BarItem[]; startMm: number }
  | { kind: 'reach'; items: ReachItem[]; wall: ReachWall }
  | { kind: 'hand'; hand: HandData }
  | { kind: 'gaze'; items: GazeItem[]; at: number }
  | { kind: 'ego'; items: GazeItem[]; egoId: string; eyeMm: number };

export interface ScenePlan {
  kind: SceneKind | 'ego';
  token: number;
  duration: number;
  /** Zustand je Person (`null`: Person bleibt an ihrem Platz). */
  frame: (id: string, t: number) => SceneFrame | null;
  /** Namensschilder währenddessen ausblenden. */
  hideLabels: boolean;
  shot: CameraShot | null;
  visuals: SceneVisuals;
}

export interface BuildContext {
  persons: StagePerson[];
  arrangement: PersonArrangement;
  /** Zimmertür (Frontansicht neben der Reihe): Mitte am Boden. */
  door: { x: number; z: number } | null;
  /** Seitenverhältnis der Ansicht (Ego-Perspektive). */
  aspect: number;
}

const still = (s: Spot): MotionState => ({ ...s, gait: 0, stepPhase: 0, amp: 0, moving: false });
const placedAt = (s: Spot, lift: number, scale = 1): Placed => ({ x: s.x, z: s.z, yaw: s.yaw, lift, scale });

/** Hinterste/vorderste Körperpunkte der Reihe und Ausdehnung (Welt, ohne Drehung genähert). */
function rowExtent(ps: readonly StagePerson[]) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const s of ps) {
    const r = Math.max(-s.p.bb.min[0], s.p.bb.max[0], s.p.foot.tipX, s.p.foot.halfWidthZ);
    minX = Math.min(minX, s.slot.x - r);
    maxX = Math.max(maxX, s.slot.x + r);
    minZ = Math.min(minZ, s.slot.z - s.p.foot.halfWidthZ);
    maxZ = Math.max(maxZ, s.slot.z + s.p.foot.halfWidthZ);
  }
  return { minX, maxX, minZ, maxZ };
}

function withMoves(byId: Map<string, Move[]>, slots: Map<string, Spot>, extra?: (id: string, t: number, m: MotionState) => Partial<SceneFrame>) {
  return (id: string, t: number): SceneFrame | null => {
    const moves = byId.get(id);
    if (!moves) return null;
    const motion = motionAt(moves, t, slots.get(id));
    return { motion, ...(extra ? extra(id, t, motion) : {}) };
  };
}

// --------------------------------------------------------------------------------------------- Szenen --

function walkIn(ctx: BuildContext, token: number): ScenePlan {
  const slots = ctx.persons.map((s) => s.slot);
  let plan: { moves: Move[][]; duration: number };
  if (ctx.arrangement === 'sideBySide' || slots.length < 2) plan = walkInPlan(slots);
  else {
    // Paar (Seitenansicht): jede Person kommt von ihrer eigenen Seite herein
    const cx = slots.reduce((a, s) => a + s.x, 0) / slots.length;
    const moves = slots.map((s, i) => {
      const out = Math.sign(s.x - cx) || (i === 0 ? -1 : 1);
      const from: Spot = { x: s.x + out * 2600, z: s.z, yaw: headingYaw(-out, 0) };
      return walkTo(from, [s], { start: i * 0.35, finalYaw: s.yaw });
    });
    plan = { moves, duration: Math.max(...moves.map(movesEnd)) };
  }
  const byId = new Map(ctx.persons.map((s, i) => [s.p.id, plan.moves[i]!]));
  return {
    kind: 'walkIn',
    token,
    duration: plan.duration + 0.15,
    frame: withMoves(byId, new Map(ctx.persons.map((s) => [s.p.id, s.slot]))),
    hideLabels: false,
    shot: null,
    visuals: { kind: 'none' },
  };
}

function measure(ctx: BuildContext, token: number): ScenePlan {
  const sched = measureSchedule(ctx.persons.length);
  const items: MeasureItem[] = ctx.persons.map((s, i) => ({
    id: s.p.id,
    color: s.color,
    placed: placedAt(s.slot, s.p.standMm),
    crown: s.kit.crown,
    backX: s.p.bb.min[0],
    frontX: Math.max(s.p.bb.max[0], s.p.foot.tipX),
    postSide: ctx.arrangement === 'backToBack' && ctx.persons.length === 2 ? 'front' : 'back',
    heightMm: s.p.heightMm,
    standMm: s.p.standMm,
    ...sched[i]!,
  }));
  return {
    kind: 'measure',
    token,
    duration: measureDuration(ctx.persons.length),
    frame: () => null,
    hideLabels: true,
    shot: null,
    visuals: { kind: 'measure', items },
  };
}

function grow(ctx: BuildContext, token: number): ScenePlan {
  const h0 = growStartMm(ctx.persons.map((s) => s.p.heightMm));
  const k = (t: number) => progress(t, GROW_TIMING.delay, GROW_TIMING.duration, easeInOutCubic);
  const scales = new Map(ctx.persons.map((s) => [s.p.id, s]));
  const side = ctx.arrangement === 'sideBySide';
  const items: BarItem[] = ctx.persons.map((s) => {
    // Säule in der Lücke rechts im Bild (Frontansicht) bzw. vor der Person (Paar, Seitenansicht)
    const local: Vec3 = side ? [0, 0, -(s.p.foot.halfWidthZ + 45)] : [Math.max(s.p.bb.max[0], s.p.foot.tipX) + 140, 0, 0];
    const w = toWorld(placedAt(s.slot, 0), local);
    return { id: s.p.id, color: s.color, base: [w[0], s.p.standMm, w[2]], heightMm: s.p.heightMm, startMm: h0 };
  });
  return {
    kind: 'grow',
    token,
    duration: GROW_TIMING.end,
    frame: (id, t) => {
      const s = scales.get(id);
      if (!s) return null;
      return { motion: still(s.slot), scale: growHeight(s.p.heightMm, h0, k(t)).scale };
    },
    hideLabels: true,
    shot: null,
    visuals: { kind: 'grow', items, startMm: h0 },
  };
}

function reach(ctx: BuildContext, token: number): ScenePlan {
  const side = ctx.arrangement === 'sideBySide' || ctx.persons.length < 2;
  const ext = rowExtent(ctx.persons);
  const k = (t: number) => progress(t, REACH_TIMING.delay, REACH_TIMING.raise, easeInOutSine);
  const items: ReachItem[] = ctx.persons.map((s) => {
    const body = s.kit.reachMm();
    const y = body + s.p.standMm;
    return {
      id: s.p.id,
      color: s.color,
      mark: side ? [ext.minX - 110, y, s.slot.z] : [s.slot.x, y, ext.minZ - 160],
      reachMm: y,
      bodyReachMm: body,
      standMm: s.p.standMm,
      along: side ? 'z' : 'x',
    };
  });
  const maxReach = Math.max(...items.map((i) => i.reachMm));
  const wallH = maxReach + 350;
  const wall: ReachWall = side
    ? { center: [ext.minX - 125, wallH / 2, (ext.minZ + ext.maxZ) / 2], width: ext.maxZ - ext.minZ + 700, height: wallH, facing: 'x' }
    : { center: [(ext.minX + ext.maxX) / 2, wallH / 2, ext.minZ - 175], width: ext.maxX - ext.minX + 700, height: wallH, facing: 'z' };
  const byId = new Map(ctx.persons.map((s) => [s.p.id, s]));
  const shot: CameraShot = side
    ? { kind: 'ortho', key: `reach-${token}`, center: [0, wallH / 2, wall.center[2]], dir: [1, 0, 0], width: wall.width + 500, height: wallH + 300 }
    : { kind: 'ortho', key: `reach-${token}`, center: [wall.center[0], wallH / 2, 0], dir: [0, 0, 1], width: wall.width + 500, height: wallH + 300 };
  return {
    kind: 'reach',
    token,
    duration: REACH_TIMING.end,
    frame: (id, t) => {
      const s = byId.get(id);
      return s ? { motion: still(s.slot), reach: k(t) } : null;
    },
    hideLabels: true,
    shot,
    visuals: { kind: 'reach', items, wall },
  };
}

/** Ohne Podest (auf der Bühne steht man auf dem Boden, nur mit Schuhen). */
const noPodium = (st: PersonStand): PersonStand => ({ ...st, podium: 'none' });

/** Bühne vor der Reihe (Frontansicht) oder die Paar-Aufstellung selbst. */
function pairStage(ctx: BuildContext, ids: [string, string], kind: 'backToBack' | 'encounter') {
  const a = ctx.persons.find((s) => s.p.id === ids[0]);
  const b = ctx.persons.find((s) => s.p.id === ids[1]);
  if (!a || !b) return null;
  const inPlace = ctx.arrangement !== 'sideBySide' && ctx.persons.length === 2;
  const ext = rowExtent(ctx.persons);
  const origin = inPlace ? { x: a.slot.x, z: a.slot.z } : { x: ext.maxX + 2700, z: (ext.minZ + ext.maxZ) / 2 };
  return { a, b, inPlace, origin, kind };
}

function backToBackScene(ctx: BuildContext, token: number, ids: [string, string]): ScenePlan | null {
  const st = pairStage(ctx, ids, 'backToBack');
  if (!st) return null;
  const { a, b, inPlace, origin } = st;
  // Berührung wie die statische Anordnung (auf der Bühne ohne Podest)
  const sa = inPlace ? a.p.stand : noPodium(a.p.stand);
  const sb = inPlace ? b.p.stand : noPodium(b.p.stand);
  let cA: Spot;
  let cB: Spot;
  if (inPlace && ctx.arrangement === 'backToBack') {
    cA = a.slot;
    cB = b.slot;
  } else {
    const pl = backToBackContact({ rear: a.p.rear, foot: a.p.foot, feet: a.p.human.landmarks.feet, stand: sa }, { rear: b.p.rear, foot: b.p.foot, feet: b.p.human.landmarks.feet, stand: sb });
    cA = { x: origin.x + pl[0].x, z: origin.z + pl[0].z, yaw: pl[0].yaw };
    cB = { x: origin.x + pl[1].x, z: origin.z + pl[1].z, yaw: pl[1].yaw };
  }
  const plan = backToBackPlan(cA, cB, inPlace ? {} : { startA: a.slot, startB: b.slot });
  const liftA = inPlace ? a.p.standMm : a.p.footwearMm;
  const liftB = inPlace ? b.p.standMm : b.p.footwearMm;
  const crownA = toWorld(placedAt(cA, liftA), a.kit.crown);
  const crownB = toWorld(placedAt(cB, liftB), b.kit.crown);
  const aTall = crownA[1] >= crownB[1];
  const hand: HandData = {
    tallId: aTall ? a.p.id : b.p.id,
    shortId: aTall ? b.p.id : a.p.id,
    tallCrown: aTall ? crownA : crownB,
    shortCrown: aTall ? crownB : crownA,
    diffMm: Math.abs(crownA[1] - crownB[1]),
    bodyDiffMm: Math.abs(a.p.heightMm - b.p.heightMm),
    contact: plan.contact,
  };
  const byId = new Map([
    [a.p.id, plan.moves[0]],
    [b.p.id, plan.moves[1]],
  ]);
  const topMax = Math.max(crownA[1], crownB[1]);
  const mid = { x: (cA.x + cB.x) / 2, z: (cA.z + cB.z) / 2 };
  return {
    kind: 'backToBack',
    token,
    duration: plan.duration,
    frame: withMoves(
      byId,
      new Map([
        [a.p.id, a.slot],
        [b.p.id, b.slot],
      ]),
    ),
    hideLabels: true,
    // Platz über den Köpfen für Hand, Maßlinie und Beschriftung (und den Kapiteltitel der Show)
    shot: { kind: 'ortho', key: `b2b-${token}`, center: [mid.x, (topMax + 700) / 2, mid.z], dir: [0, 0, 1], width: Math.abs(cA.x - cB.x) + 1500, height: topMax + 900, durationMs: 1300 },
    visuals: { kind: 'hand', hand },
  };
}

function encounterScene(ctx: BuildContext, token: number, ids: [string, string]): ScenePlan | null {
  const st = pairStage(ctx, ids, 'encounter');
  if (!st) return null;
  const { a, b, inPlace, origin } = st;
  // Achse: A auf der Seite +u. In der Paar-Aufstellung bleibt die Seitenverteilung wie gezeigt.
  const axis = inPlace ? { x: a.slot.x - b.slot.x || 1, z: a.slot.z - b.slot.z } : { x: 1, z: 0 };
  const center = inPlace ? { x: (a.slot.x + b.slot.x) / 2, z: (a.slot.z + b.slot.z) / 2 } : origin;
  const plan = encounterPlan(center, axis, inPlace ? {} : { startA: a.slot, startB: b.slot });
  const liftA = inPlace ? a.p.standMm : a.p.footwearMm;
  const liftB = inPlace ? b.p.standMm : b.p.footwearMm;
  const eyeA = toWorld(placedAt(plan.finalA, liftA), a.kit.eye);
  const eyeB = toWorld(placedAt(plan.finalB, liftB), b.kit.eye);
  const gA = gaze(eyeA, eyeB);
  const gB = gaze(eyeB, eyeA);
  const byId = new Map([
    [a.p.id, plan.moves[0]],
    [b.p.id, plan.moves[1]],
  ]);
  const lookW = (t: number) => smoothstep(plan.look, plan.look + 0.9, t);
  const above = (e: Vec3, s: StagePerson): Vec3 => [e[0], e[1] - s.kit.eye[1] + s.kit.crown[1] + 170, e[2]];
  const items: GazeItem[] = [
    { id: a.p.id, color: a.color, anchor: above(eyeA, a), angleRad: gA.angle, riseMm: gA.riseMm, otherId: b.p.id },
    { id: b.p.id, color: b.color, anchor: above(eyeB, b), angleRad: gB.angle, riseMm: gB.riseMm, otherId: a.p.id },
  ];
  const mid: Vec3 = [(eyeA[0] + eyeB[0]) / 2, (eyeA[1] + eyeB[1]) / 2, (eyeA[2] + eyeB[2]) / 2];
  return {
    kind: 'encounter',
    token,
    duration: plan.duration,
    frame: withMoves(
      byId,
      new Map([
        [a.p.id, a.slot],
        [b.p.id, b.slot],
      ]),
      (id, t) => ({ look: id === a.p.id ? eyeB : eyeA, lookW: lookW(t) }),
    ),
    hideLabels: true,
    shot: {
      kind: 'ortho',
      key: `encounter-${token}`,
      center: [mid[0], mid[1] + 60, mid[2]],
      dir: [0, 0, 1],
      width: gA.horizontalMm + 900,
      height: Math.abs(gA.riseMm) + 800,
      durationMs: 1500,
    },
    visuals: { kind: 'gaze', items, at: plan.look + 0.5 },
  };
}

function doorScene(ctx: BuildContext, token: number): ScenePlan | null {
  const door = ctx.door;
  if (!door || ctx.arrangement !== 'sideBySide') return null;
  const plan = doorPlan(
    ctx.persons.map((s) => s.slot),
    door.z,
    { doorX: door.x },
  );
  const byId = new Map(ctx.persons.map((s, i) => [s.p.id, plan.moves[i]!]));
  const duckMax = new Map(
    ctx.persons.map((s) => {
      const walking = s.p.heightMm + s.p.footwearMm;
      if (walking <= DOOR.clearHeightMm) return [s.p.id, 0];
      // Scheitel (auf Schuhen) 15 mm unter dem Sturz
      const t = s.kit.duckFor(DOOR.clearHeightMm - s.p.footwearMm - 15);
      return [s.p.id, t ?? 1];
    }),
  );
  return {
    kind: 'door',
    token,
    duration: plan.duration + 0.2,
    frame: withMoves(
      byId,
      new Map(ctx.persons.map((s) => [s.p.id, s.slot])),
      (id, _t, m) => ({ duck: (duckMax.get(id) ?? 0) * doorDuckShare(m, door.z, door.x) }),
    ),
    hideLabels: true,
    shot: { kind: 'ortho', key: `door-${token}`, center: [door.x - 100, 1150, door.z + 500], dir: [0.82, 0.16, -0.55], width: 4300, height: 2700, durationMs: 1300 },
    visuals: { kind: 'none' },
  };
}

/** Ego-Perspektive: Kamera in den Augen einer Person, die anderen schauen sie an. */
export function buildEgoPlan(ctx: BuildContext, egoId: string, token: number): ScenePlan | null {
  const ego = ctx.persons.find((s) => s.p.id === egoId);
  if (!ego) return null;
  const others = ctx.persons.filter((s) => s !== ego);
  const eyeY = ego.kit.eye[1] + ego.p.standMm;
  let eye: Vec3;
  let target: Vec3;
  if (ctx.arrangement === 'sideBySide' || !others.length) {
    // Mittig vor der Reihe, so weit weg, dass alle ins Bild passen
    const ext = rowExtent(others.length ? others : ctx.persons);
    const v = egoView({ minZ: ext.minZ, maxZ: ext.maxZ, frontX: ext.maxX }, eyeY, { aspect: ctx.aspect, fovDeg: EGO_FOV_DEG });
    eye = v.eye;
    target = v.target;
  } else {
    // Paar: aus den eigenen Augen, Blick waagerecht zum Gegenüber
    eye = toWorld(placedAt(ego.slot, ego.p.standMm), ego.kit.eye);
    const o = others[0]!;
    target = [o.slot.x, eyeY, o.slot.z];
  }
  const items: GazeItem[] = others.map((o) => {
    const e = toWorld(placedAt(o.slot, o.p.standMm), o.kit.eye);
    const g = gaze(eye, e);
    return { id: o.p.id, color: o.color, anchor: [e[0], e[1] + (o.kit.crown[1] - o.kit.eye[1]) + 150, e[2]], angleRad: g.angle, riseMm: g.riseMm, otherId: ego.p.id };
  });
  const lookW = (t: number) => smoothstep(0.6, 1.6, t);
  const others2 = new Set(others.map((o) => o.p.id));
  const slots = new Map(ctx.persons.map((s) => [s.p.id, s.slot]));
  return {
    kind: 'ego',
    token,
    duration: 2.4,
    frame: (id, t) => {
      const slot = slots.get(id);
      if (!slot) return null;
      if (id === egoId) return { motion: still(slot), hidden: true };
      return others2.has(id) ? { motion: still(slot), look: eye, lookW: lookW(t) } : null;
    },
    // Die Blickwinkel-Schilder (mit Namen) ersetzen die Namensschilder
    hideLabels: true,
    shot: { kind: 'eye', key: `ego-${egoId}-${token}`, eye, target, fovDeg: EGO_FOV_DEG, durationMs: 2200 },
    visuals: { kind: 'ego', items, egoId, eyeMm: eyeY },
  };
}

/** Öffnungswinkel der Ego-Perspektive (senkrecht, etwa wie das scharfe Sehen mit Kopfbewegung). */
export const EGO_FOV_DEG = 50;

export function buildScene(kind: SceneKind, ctx: BuildContext, token: number, pair?: [string, string]): ScenePlan | null {
  if (!ctx.persons.length) return null;
  switch (kind) {
    case 'walkIn':
      return walkIn(ctx, token);
    case 'measure':
      return measure(ctx, token);
    case 'grow':
      return grow(ctx, token);
    case 'reach':
      return reach(ctx, token);
    case 'backToBack':
      return pair ? backToBackScene(ctx, token, pair) : null;
    case 'encounter':
      return pair ? encounterScene(ctx, token, pair) : null;
    case 'door':
      return doorScene(ctx, token);
  }
}

/** Zeit seit Szenenbeginn (s), höchstens die Dauer; übersprungen: sofort am Ende. */
export function sceneTime(startedAtMs: number, skipped: boolean, duration: number, nowMs: number): number {
  if (skipped) return duration;
  return Math.min(duration, Math.max(0, (nowMs - startedAtMs) / 1000));
}
