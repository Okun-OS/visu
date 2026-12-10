'use client';
/**
 * Three.js-Skelett für den realistischen Körper (GPU-Skinning). Rechenregeln und Konventionen: `human/rig.ts`.
 *
 * Aufbau: `poseRoot` (Gruppe: `offset`, `yaw`) → SkinnedMesh des Körpers → Wurzelknochen (am Beckengelenk) → …
 * Knochen haben in Ruhe keine Eigenrotation (Position = Kopf relativ zum Elternkopf), Bind-Inverse = T(−Kopf),
 * Bind-Matrix = Einheitsmatrix (Modus „attached“). Weitere SkinnedMeshes (z. B. Haare), die direkt unter `poseRoot`
 * liegen, können dasselbe Skelett mit Einheits-Bind-Matrix verwenden.
 */
import { createContext, useContext } from 'react';
import * as THREE from 'three';
import { poseRotation, type BoneName, type HumanRig, type Pose } from './human/rig';

export interface HumanSkeleton3D {
  rig: HumanRig;
  /** Knochen in Skinning-Reihenfolge. */
  bones: THREE.Bone[];
  byName: Record<BoneName, THREE.Bone>;
  skeleton: THREE.Skeleton;
  /** Wurzelknochen (wird dem Körper-SkinnedMesh als Kind angehängt). */
  root: THREE.Bone;
}

export const IDENTITY_MATRIX = new THREE.Matrix4();

export function createHumanSkeleton(rig: HumanRig): HumanSkeleton3D {
  const bones = rig.bones.map((b) => {
    const bone = new THREE.Bone();
    bone.name = b.name;
    const ph = b.parent >= 0 ? rig.bones[b.parent]!.head : [0, 0, 0];
    bone.position.set(b.head[0] - ph[0]!, b.head[1] - ph[1]!, b.head[2] - ph[2]!);
    return bone;
  });
  rig.bones.forEach((b, i) => {
    if (b.parent >= 0) bones[b.parent]!.add(bones[i]!);
  });
  const inverses = rig.bones.map((b) => new THREE.Matrix4().makeTranslation(-b.head[0], -b.head[1], -b.head[2]));
  const skeleton = new THREE.Skeleton(bones, inverses);
  const byName = Object.fromEntries(rig.bones.map((b, i) => [b.name, bones[i]!])) as Record<BoneName, THREE.Bone>;
  const root = bones[rig.bones.findIndex((b) => b.parent < 0)]!;
  return { rig, bones, byName, skeleton, root };
}

/** Pose auf die Knochen und die Lage des ganzen Körpers (`poseRoot`) übertragen; `null` = Ruhe. */
export function applyPose(s: HumanSkeleton3D, pose: Pose | null | undefined, poseRoot: THREE.Object3D | null): void {
  for (const b of s.rig.bones) {
    const q = poseRotation(pose, b.name);
    s.bones[b.index]!.quaternion.set(q[0], q[1], q[2], q[3]);
  }
  if (poseRoot) {
    const o = pose?.offset ?? [0, 0, 0];
    poseRoot.position.set(o[0], o[1], o[2]);
    poseRoot.rotation.set(0, pose?.yaw ?? 0, 0);
  }
}

/** SkinnedMesh, gebunden an ein Skelett (Einheits-Bind-Matrix, Modus „attached“). */
export function bindSkinnedMesh(mesh: THREE.SkinnedMesh, s: HumanSkeleton3D): void {
  mesh.bind(s.skeleton, IDENTITY_MATRIX);
  // Pose ändert die Hülle laufend: nicht anhand der Ruhehülle aussortieren
  mesh.frustumCulled = false;
}

/**
 * Skelett des umgebenden `HumanBody` (nur mit Pose, sonst `null`). Kinder von `HumanBody` liegen im selben
 * Koordinatensystem wie der Körper und können Knochen folgen (z. B. `HumanHair`, Beschriftungen am Kopf).
 */
export const HumanSkeletonContext = createContext<HumanSkeleton3D | null>(null);

export function useHumanSkeleton(): HumanSkeleton3D | null {
  return useContext(HumanSkeletonContext);
}
