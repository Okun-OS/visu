/**
 * Pose einer Person in einer Animation: Gehen (Phase aus der Gangstrecke und der Schrittlänge dieses Körpers),
 * Ducken, Arm heben, Blickkontakt – geschichtet und **einmal** auf den Boden gestellt. Dazu die Lage des Modells
 * (Penis) am Beckenknochen, damit es beim Gehen mitgeht. Rein rechnerisch (ohne Three.js).
 */
import type { MotionState } from '@/domain/comparison/choreography';
import type { FittedHuman } from '@/rendering/human/humanModel';
import { blendPoses, combinePoses, duck, duckFor, lookAt, reachHeight, reachUp, walkCycle, walkStride } from '@/rendering/human/poses';
import { groundPose, humanRig, posePoint, poseSkeleton, quatMul, rotY, type HumanRig, type Pose, type Quat, type Vec3 } from '@/rendering/human/rig';
import type { ModelTransform } from '@/rendering/ModelViewer';

/** Feste Größen eines Körpers für die Animation (je angepasstem Körper zwischengespeichert). */
export interface PersonKit {
  human: FittedHuman;
  rig: HumanRig;
  /** Schrittlänge eines Gehzyklus (mm). */
  stride: number;
  /** Augenmitte in Ruhe (Körperkoordinaten). */
  eye: Vec3;
  /** Scheitel in Ruhe (x über der Kopfmitte, y = Körpergröße). */
  crown: Vec3;
  /** Reichhöhe (Fingerspitze, Arm senkrecht) über der Standfläche (mm), bei Bedarf berechnet. */
  reachMm: () => number;
  /** Duck-Stärke für eine Scheitelhöhe (mm über der Standfläche), zwischengespeichert. */
  duckFor: (maxHeightMm: number) => number | null;
}

const kits = new WeakMap<FittedHuman, PersonKit | null>();

export function personKit(human: FittedHuman): PersonKit | null {
  const cached = kits.get(human);
  if (cached !== undefined) return cached;
  const rig = humanRig(human);
  if (!rig) {
    kits.set(human, null);
    return null;
  }
  const eyes = human.landmarks.eyes;
  const eye: Vec3 = [(eyes[0]!.center[0] + eyes[1]!.center[0]) / 2, (eyes[0]!.center[1] + eyes[1]!.center[1]) / 2, 0];
  const head = rig.byName.head;
  let reach: number | null = null;
  const ducks = new Map<number, number | null>();
  const kit: PersonKit = {
    human,
    rig,
    stride: Math.max(600, walkStride(rig)),
    eye,
    crown: [(head.head[0] + head.tail[0]) / 2, human.landmarks.headTopY, 0],
    reachMm: () => (reach ??= reachHeight(human, rig) ?? human.achieved.heightMm * 1.25),
    duckFor: (h) => {
      const k = Math.round(h);
      if (!ducks.has(k)) ducks.set(k, duckFor(rig, k));
      return ducks.get(k)!;
    },
  };
  kits.set(human, kit);
  return kit;
}

/** Gesten über der Bewegung (alle 0 … 1; Blickziel in Weltkoordinaten). */
export interface Gesture {
  reach: number;
  duck: number;
  look: Vec3 | null;
  lookW: number;
}

export const NO_GESTURE: Gesture = Object.freeze({ reach: 0, duck: 0, look: null, lookW: 0 }) as Gesture;

/** Lage der Person (Standort, Anhebung, Maßstab) – Körperkoordinaten → Welt: T(x,0,z)·R_y(yaw)·T(0,lift,0)·S(scale). */
export interface Placed {
  x: number;
  z: number;
  yaw: number;
  lift: number;
  scale: number;
}

/** Weltpunkt → Körperkoordinaten der platzierten Person (für `lookAt`). */
export function toLocal(p: Placed, w: readonly number[]): Vec3 {
  const dx = w[0]! - p.x;
  const dz = w[2]! - p.z;
  const c = Math.cos(p.yaw);
  const s = Math.sin(p.yaw);
  const s1 = 1 / (p.scale || 1);
  // Umkehrung von x' = x c + z s, z' = −x s + z c
  return [(dx * c - dz * s) * s1, (w[1]! - p.lift) * s1, (dx * s + dz * c) * s1];
}

/** Körperpunkt → Welt. */
export function toWorld(p: Placed, l: readonly number[]): Vec3 {
  const x = l[0]! * p.scale;
  const y = l[1]! * p.scale + p.lift;
  const z = l[2]! * p.scale;
  const c = Math.cos(p.yaw);
  const s = Math.sin(p.yaw);
  return [p.x + x * c + z * s, y, p.z - x * s + z * c];
}

/**
 * Pose aus Bewegung und Gesten (`null` = Ruhe, kein Rechenaufwand). Gehen und Schritte auf der Stelle aus dem
 * Gehzyklus, Ducken und Arm heben als Winkel, gemeinsam auf den Boden gestellt; Blickkontakt zuletzt (überblendet).
 */
export function evaluatePose(kit: PersonKit, motion: Pick<MotionState, 'gait' | 'stepPhase' | 'amp'>, g: Gesture, placed: Placed): Pose | null {
  const walking = motion.amp > 0.002;
  const reaching = g.reach > 0.001;
  const ducking = g.duck > 0.001;
  const looking = !!g.look && g.lookW > 0.001;
  if (!walking && !reaching && !ducking && !looking) return null;
  const layers: Pose[] = [];
  if (walking) {
    const phase = motion.stepPhase > 0 ? motion.stepPhase : motion.gait / kit.stride;
    layers.push(walkCycle(phase, { amplitude: Math.min(1, motion.amp) }));
  }
  if (ducking) layers.push(duck(g.duck));
  // Nur die Winkel (reachUp stellt selbst auf den Boden; hier wird gemeinsam geerdet)
  if (reaching) layers.push({ rotations: reachUp('R', g.reach, kit.rig).rotations ?? {} });
  let pose = layers.length === 1 ? layers[0]! : combinePoses(...layers);
  pose = groundPose(kit.rig, pose);
  if (looking) {
    const looked = lookAt(kit.rig, pose, toLocal(placed, g.look!));
    pose = g.lookW >= 1 ? looked : blendPoses(pose, looked, g.lookW);
  }
  return pose;
}

const IDENTITY: Quat = [0, 0, 0, 1];

/** Lage des Modells (Ansatzpunkt `anchor` am Becken) für die gezeigte Pose. */
export function modelTransform(kit: PersonKit, pose: Pose | null, anchor: readonly number[], placed: Placed, visible: boolean): ModelTransform {
  let local: Vec3 = [anchor[0]!, anchor[1]!, anchor[2]!];
  let q: Quat = IDENTITY;
  if (pose) {
    const posed = poseSkeleton(kit.rig, pose);
    local = posePoint(kit.rig, posed, 'root', anchor);
    const i = kit.rig.byName.root.index * 4;
    q = [posed.rotation[i]!, posed.rotation[i + 1]!, posed.rotation[i + 2]!, posed.rotation[i + 3]!];
  }
  return { position: toWorld(placed, local), quaternion: quatMul(rotY(placed.yaw), q), scale: placed.scale, visible };
}
