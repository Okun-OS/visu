/**
 * Laufzeit der Ganzkörper-Animationen: Refs je Person (Gruppen für Standort, Anhebung, Maßstab, Sohlen, Podest,
 * Beschriftung und die Pose des Skeletts) und die Lage der Modelle je Bild. Der Animator (`usePeopleAnimator`)
 * schreibt Bild für Bild hinein – ohne React-Neurendern; `PeopleBodies` hängt die Gruppen ein, der Viewer liest die
 * Lage der Modelle (`ViewerModel.transformRef`).
 */
import type * as THREE from 'three';
import type { RefObject } from 'react';
import type { Pose } from '@/rendering/human/rig';
import type { ModelTransform } from '@/rendering/ModelViewer';

export interface PersonRefs {
  /** Standort am Boden (x, z) und Blickrichtung. */
  outer: THREE.Group | null;
  /** Anhebung (Schuhe + Podest unter den Füßen). */
  lift: THREE.Group | null;
  /** Gleichmäßiger Maßstab um den Boden (Wachsen, Vorschau „Was wäre wenn“). */
  scale: THREE.Group | null;
  /** Sohlen unter den Füßen (gehen mit). */
  soles: THREE.Group | null;
  /** Podest am Platz (wächst aus dem Boden). */
  podium: THREE.Group | null;
  /** Beschriftungen folgen der Person (Verschiebung gegenüber dem Platz). */
  label: THREE.Group | null;
  /** Pose für `HumanBody.poseRef`. */
  pose: { current: Pose | null };
}

export interface StageRuntime {
  persons: Map<string, PersonRefs>;
  /** Lage der Modelle (Penis) je Person; vom Viewer gelesen. */
  models: Map<string, { current: ModelTransform | null }>;
  /** Stabile Callback-Refs je Person und Gruppe. */
  binders: Map<string, (g: THREE.Group | null) => void>;
}

export type GroupKey = 'outer' | 'lift' | 'scale' | 'soles' | 'podium' | 'label';

export function createStageRuntime(): StageRuntime {
  return { persons: new Map(), models: new Map(), binders: new Map() };
}

/** Callback-Ref, das eine Gruppe der Person einträgt (gleiche Funktion bei jedem Aufruf). */
export function bindGroup(rt: StageRuntime, id: string, key: GroupKey): (g: THREE.Group | null) => void {
  const k = `${id}\u0000${key}`;
  let f = rt.binders.get(k);
  if (!f) {
    f = (g) => {
      personRefs(rt, id)[key] = g;
    };
    rt.binders.set(k, f);
  }
  return f;
}

export function personRefs(rt: StageRuntime, id: string): PersonRefs {
  let r = rt.persons.get(id);
  if (!r) {
    r = { outer: null, lift: null, scale: null, soles: null, podium: null, label: null, pose: { current: null } };
    rt.persons.set(id, r);
  }
  return r;
}

export function modelTransformRef(rt: StageRuntime, id: string): RefObject<ModelTransform | null> {
  let r = rt.models.get(id);
  if (!r) {
    r = { current: null };
    rt.models.set(id, r);
  }
  return r;
}
