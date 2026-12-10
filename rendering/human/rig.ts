/**
 * Skelett und Skinning des realistischen Körpers (vereinfachte MakeHuman-Standard-Rig, CC0; ADR-0010 Nachtrag).
 *
 * Rein rechnerisch (ohne Three.js): Gelenke aus den **angepassten** Vertices berechnen, Posen vorwärts auswerten
 * und – für Tests und Messungen – Vertices auf der CPU posieren. Gerendert wird per GPU-Skinning
 * (`rendering/HumanBody.tsx`); beide rechnen dasselbe lineare Blend-Skinning (4 Einflüsse, Gewichte w/255).
 *
 * ## Konventionen
 * - Koordinaten: App-Achsen in mm (+X vorne, +Y oben, +Z rechts der Person), Boden bei y = 0 – wie `fitHuman`.
 * - **Ruhepose** = angepasster Körper, wie er ohne Pose gerendert wird (entspannte Arme nach `relaxArms`).
 *   Eine leere Pose lässt alle Vertices exakt unverändert.
 * - Knochen haben in Ruhe **keine Eigenrotation**: Ihr lokaler Rahmen ist der des Elternknochens, verschoben auf den
 *   Knochenkopf (Gelenk). In Ruhe entsprechen die lokalen Achsen also den Körperachsen. Eine Knochenrotation
 *   (Einheitsquaternion `[x, y, z, w]`) dreht den Knochen samt Kindern um seinen Kopf:
 *   - um **+Z** (nach rechts): positiver Winkel dreht vorne → oben. Eine hängende Gliedmaße schwingt nach vorne
 *     (Beugung in Hüfte/Schulter, Ellbogenbeugung am Unterarm, Dorsalflexion am Fuß); ein aufrechtes Segment
 *     (Rumpf, Hals, Kopf) neigt sich nach hinten. Kniebeugung, Rumpfbeugung und Kopfnicken nach unten sind negativ.
 *   - um **+X** (nach vorne): positiver Winkel dreht oben → rechts. Ein aufrechtes Segment neigt sich nach rechts,
 *     eine hängende Gliedmaße schwingt nach links (−Z): Abspreizen links positiv, rechts negativ.
 *   - um **+Y** (nach oben): positiver Winkel dreht vorne → links (Draufsicht gegen den Uhrzeigersinn), wie
 *     `rotation.y` in Three.js.
 * - Ganzer Körper: `yaw` dreht um die senkrechte Achse durch den Ursprung (Boden unter der Körpermitte), danach
 *   verschiebt `offset` (mm). Weltlage eines Knochens (relativ zum Elternobjekt des Körpers):
 *   `M_b = T(offset)·R_y(yaw)·T(h_root)·R_root · … · T(h_b − h_parent)·R_b`; Skinning-Matrix `M_b·T(−h_b)`.
 * - Seiten: `L` = links der Person (−Z), `R` = rechts (+Z).
 */
import type { FittedHuman } from './humanModel';

export const BONE_NAMES = [
  'root',
  'spine',
  'chest',
  'neck',
  'head',
  'shoulder.L',
  'upperarm.L',
  'lowerarm.L',
  'hand.L',
  'upperleg.L',
  'lowerleg.L',
  'foot.L',
  'toes.L',
  'shoulder.R',
  'upperarm.R',
  'lowerarm.R',
  'hand.R',
  'upperleg.R',
  'lowerleg.R',
  'foot.R',
  'toes.R',
] as const;

/** Knochen des vereinfachten Skeletts. `root` = Becken (Kopf im Beckengelenkpunkt). */
export type BoneName = (typeof BONE_NAMES)[number];
export type Side = 'L' | 'R';
export type Vec3 = [number, number, number];
/** Einheitsquaternion `[x, y, z, w]` (wie Three.js). */
export type Quat = [number, number, number, number];

/**
 * Pose: lokale Knochenrotationen (fehlende Knochen = Ruhe) und Lage des ganzen Körpers.
 * Posen sind unveränderliche Werte; alle Funktionen liefern neue Objekte.
 */
export interface Pose {
  rotations?: Partial<Record<BoneName, Quat>>;
  /** Verschiebung des ganzen Körpers (mm, Achsen des Elternobjekts), nach `yaw`. */
  offset?: Vec3;
  /** Drehung des ganzen Körpers um die Senkrechte durch den Ursprung (rad, positiv = nach links). */
  yaw?: number;
}

export interface RigBone {
  name: BoneName;
  /** Nummer im Skinning (`skinIndex`). */
  index: number;
  /** Elternknochen (−1 für `root`). */
  parent: number;
  /** Knochenkopf = Gelenk/Drehpunkt in Ruhe (mm, App-Achsen). */
  head: Vec3;
  /** Knochenende in Ruhe (z. B. Ellbogen für den Oberarm, Mittelfingerspitze für die Hand). */
  tail: Vec3;
}

export interface HumanRig {
  /** Knochen in Skinning-Reihenfolge, Eltern vor Kindern. */
  bones: RigBone[];
  byName: Record<BoneName, RigBone>;
  /** Je Vertex (alle Asset-Vertices) 4 Knochennummern bzw. Gewichte (Summe 255). */
  skinIndex: Uint8Array;
  skinWeight: Uint8Array;
  /** Stärkster Knochen je Vertex (für Auswertungen einzelner Körperteile). */
  dominant: Uint8Array;
  /** Sohlen-Vertices je Fuß (Render-Vertices nahe dem Boden) für den Bodenkontakt. */
  sole: Record<Side, Uint32Array>;
  /** Mittelpunkte der Augäpfel in Ruhe (hängen starr am Kopf). */
  eyes: Vec3[];
  heightMm: number;
  /** Ruhepositionen (= `fitted.positions`) und Anzahl der gerenderten Körper-Vertices. */
  rest: Float32Array;
  renderVertexCount: number;
}

// ------------------------------------------------------------------------------- Quaternionen --

export const IDENTITY: Quat = [0, 0, 0, 1];

export function quatMul(a: readonly number[], b: readonly number[]): Quat {
  const [ax, ay, az, aw] = a as Quat;
  const [bx, by, bz, bw] = b as Quat;
  return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
}

export function quatNormalize(q: readonly number[]): Quat {
  const l = Math.hypot(q[0]!, q[1]!, q[2]!, q[3]!) || 1;
  return [q[0]! / l, q[1]! / l, q[2]! / l, q[3]! / l];
}

/** Rotation um eine (beliebig lange) Achse, Winkel in rad, rechte-Hand-Regel. */
export function quatAxisAngle(axis: readonly [number, number, number], angle: number): Quat {
  const l = Math.hypot(axis[0], axis[1], axis[2]) || 1;
  const s = Math.sin(angle / 2) / l;
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)];
}

export const rotX = (a: number): Quat => quatAxisAngle([1, 0, 0], a);
export const rotY = (a: number): Quat => quatAxisAngle([0, 1, 0], a);
export const rotZ = (a: number): Quat => quatAxisAngle([0, 0, 1], a);

/** Euler-Winkel (rad) in Three.js-Reihenfolge „XYZ“: `R = R_x · R_y · R_z`. */
export function quatFromEuler(x: number, y: number, z: number): Quat {
  return quatMul(quatMul(rotX(x), rotY(y)), rotZ(z));
}

export function quatSlerp(a: readonly number[], b: readonly number[], t: number): Quat {
  let [bx, by, bz, bw] = b as Quat;
  const [ax, ay, az, aw] = a as Quat;
  let cos = ax * bx + ay * by + az * bz + aw * bw;
  if (cos < 0) {
    cos = -cos;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }
  if (cos > 0.9995) return quatNormalize([ax + (bx - ax) * t, ay + (by - ay) * t, az + (bz - az) * t, aw + (bw - aw) * t]);
  const th = Math.acos(cos);
  const s = Math.sin(th);
  const wa = Math.sin((1 - t) * th) / s;
  const wb = Math.sin(t * th) / s;
  return [ax * wa + bx * wb, ay * wa + by * wb, az * wa + bz * wb, aw * wa + bw * wb];
}

/** Vektor mit Quaternion drehen. */
export function quatRotate(q: readonly number[], v: readonly number[]): Vec3 {
  const [qx, qy, qz, qw] = q as Quat;
  const [vx, vy, vz] = v as Vec3;
  // t = 2 (q × v); v' = v + w t + q × t
  const tx = 2 * (qy * vz - qz * vy);
  const ty = 2 * (qz * vx - qx * vz);
  const tz = 2 * (qx * vy - qy * vx);
  return [vx + qw * tx + (qy * tz - qz * ty), vy + qw * ty + (qz * tx - qx * tz), vz + qw * tz + (qx * ty - qy * tx)];
}

/** Kürzeste Rotation, die Richtung `a` auf Richtung `b` dreht. */
export function quatFromTo(a: readonly number[], b: readonly number[]): Quat {
  const la = Math.hypot(a[0]!, a[1]!, a[2]!) || 1;
  const lb = Math.hypot(b[0]!, b[1]!, b[2]!) || 1;
  const ax = a[0]! / la;
  const ay = a[1]! / la;
  const az = a[2]! / la;
  const bx = b[0]! / lb;
  const by = b[1]! / lb;
  const bz = b[2]! / lb;
  const d = ax * bx + ay * by + az * bz;
  if (d < -0.999999) {
    // entgegengesetzt: beliebige Senkrechte als Achse
    const axis: [number, number, number] = Math.abs(ax) < 0.9 ? [0, -az, ay] : [az, 0, -ax];
    return quatAxisAngle(axis, Math.PI);
  }
  return quatNormalize([ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx, 1 + d]);
}

// ------------------------------------------------------------------------------------ Skelett --

const rigCache = new WeakMap<FittedHuman, HumanRig | null>();

function center(p: Float32Array, r: { start: number; count: number }): Vec3 {
  const c: Vec3 = [0, 0, 0];
  for (let i = r.start; i < r.start + r.count; i++) {
    c[0] += p[i * 3]! / r.count;
    c[1] += p[i * 3 + 1]! / r.count;
    c[2] += p[i * 3 + 2]! / r.count;
  }
  return c;
}

/**
 * Skelett eines angepassten Körpers: Gelenke (Knochenkopf/-ende) aus den angepassten Vertices (wie die Kniepunkte),
 * Skinning-Gewichte des Assets, Sohlen-Vertices für den Bodenkontakt. `null`, wenn das Asset kein Skelett hat.
 * Ergebnis wird je `FittedHuman` zwischengespeichert.
 */
export function humanRig(fitted: FittedHuman): HumanRig | null {
  const cached = rigCache.get(fitted);
  if (cached !== undefined) return cached;
  const rig = buildRig(fitted);
  rigCache.set(fitted, rig);
  return rig;
}

function buildRig(f: FittedHuman): HumanRig | null {
  const data = f.rig;
  if (!data) return null;
  const known = new Set<string>(BONE_NAMES);
  if (data.bones.length !== BONE_NAMES.length || data.bones.some((b) => !known.has(b.name))) return null;
  const p = f.positions;
  const bones: RigBone[] = data.bones.map((b, index) => ({ name: b.name as BoneName, index, parent: b.parent, head: center(p, b.head), tail: center(p, b.tail) }));
  const byName = Object.fromEntries(bones.map((b) => [b.name, b])) as Record<BoneName, RigBone>;
  const n = data.skinIndex.length / 4;
  const dominant = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    let best = 0;
    for (let j = 1; j < 4; j++) if (data.skinWeight[i * 4 + j]! > data.skinWeight[i * 4 + best]!) best = j;
    dominant[i] = data.skinIndex[i * 4 + best]!;
  }
  const H = f.achieved.heightMm;
  const sole = {} as Record<Side, Uint32Array>;
  for (const side of ['L', 'R'] as const) {
    const footBones = new Set([byName[`foot.${side}`].index, byName[`toes.${side}`].index, byName[`lowerleg.${side}`].index]);
    let minY = Infinity;
    for (let i = 0; i < f.renderVertexCount; i++) if (footBones.has(dominant[i]!)) minY = Math.min(minY, p[i * 3 + 1]!);
    // Je Rasterzelle (10 mm, Draufsicht) der tiefste Vertex: wenige Punkte, die Ferse, Ballen und Zehen abdecken
    const cells = new Map<number, number>();
    for (let i = 0; i < f.renderVertexCount; i++) {
      if (!footBones.has(dominant[i]!) || p[i * 3 + 1]! > minY + 0.012 * H) continue;
      const key = Math.round(p[i * 3]! / 10) * 4096 + Math.round(p[i * 3 + 2]! / 10);
      const prev = cells.get(key);
      if (prev === undefined || p[i * 3 + 1]! < p[prev * 3 + 1]!) cells.set(key, i);
    }
    sole[side] = Uint32Array.from([...cells.values()].sort((a, b) => a - b));
  }
  return {
    bones,
    byName,
    skinIndex: data.skinIndex,
    skinWeight: data.skinWeight,
    dominant,
    sole,
    eyes: f.landmarks.eyes.map((e) => [...e.center] as Vec3),
    heightMm: H,
    rest: p,
    renderVertexCount: f.renderVertexCount,
  };
}

// -------------------------------------------------------------------------------- Vorwärtsrechnung --

/** Ausgewertete Pose: Weltlage je Knochen und Skinning-Matrizen. */
export interface PosedSkeleton {
  /** Weltrotation je Knochen (n × 4). */
  rotation: Float64Array;
  /** Weltlage des Knochenkopfs je Knochen (n × 3). */
  head: Float64Array;
  /** Skinning-Matrix `M_b·T(−h_b)` je Knochen als 3×4 zeilenweise (n × 12). */
  skin: Float64Array;
}

export function poseRotation(pose: Pose | null | undefined, bone: BoneName): Quat {
  const q = pose?.rotations?.[bone];
  return q ? quatNormalize(q) : IDENTITY;
}

/** Pose vorwärts auswerten (Eltern vor Kindern). */
export function poseSkeleton(rig: HumanRig, pose: Pose | null | undefined): PosedSkeleton {
  const n = rig.bones.length;
  const rotation = new Float64Array(n * 4);
  const head = new Float64Array(n * 3);
  const skin = new Float64Array(n * 12);
  const yaw = pose?.yaw ?? 0;
  const off = pose?.offset ?? [0, 0, 0];
  const qYaw = rotY(yaw);
  // Skinning-Transformation direkt verketten: S_b = S_parent ∘ (R_b um den Kopf h_b), S_root = W ∘ (R_root um h_root)
  // mit W = T(offset)·R_y(yaw). Gleichwertig zu M_b·T(−h_b); in Ruhe exakt die Einheit (h − h = 0).
  for (const b of rig.bones) {
    const local = poseRotation(pose, b.name);
    const r = quatRotate(local, b.head);
    const lt: Vec3 = [b.head[0] - r[0], b.head[1] - r[1], b.head[2] - r[2]];
    let q: Quat;
    let t: Vec3;
    if (b.parent < 0) {
      q = quatMul(qYaw, local);
      const d = quatRotate(qYaw, lt);
      t = [off[0] + d[0], off[1] + d[1], off[2] + d[2]];
    } else {
      const po = b.parent * 12;
      const pq: Quat = [rotation[b.parent * 4]!, rotation[b.parent * 4 + 1]!, rotation[b.parent * 4 + 2]!, rotation[b.parent * 4 + 3]!];
      const d = quatRotate(pq, lt);
      q = quatMul(pq, local);
      t = [skin[po + 3]! + d[0], skin[po + 7]! + d[1], skin[po + 11]! + d[2]];
    }
    rotation.set(q, b.index * 4);
    const [x, y, z, w] = q;
    const o = b.index * 12;
    skin[o] = 1 - 2 * (y * y + z * z);
    skin[o + 1] = 2 * (x * y - w * z);
    skin[o + 2] = 2 * (x * z + w * y);
    skin[o + 3] = t[0];
    skin[o + 4] = 2 * (x * y + w * z);
    skin[o + 5] = 1 - 2 * (x * x + z * z);
    skin[o + 6] = 2 * (y * z - w * x);
    skin[o + 7] = t[1];
    skin[o + 8] = 2 * (x * z - w * y);
    skin[o + 9] = 2 * (y * z + w * x);
    skin[o + 10] = 1 - 2 * (x * x + y * y);
    skin[o + 11] = t[2];
    // Weltlage des Knochenkopfs = S_b · h_b
    const [hx, hy, hz] = b.head;
    head[b.index * 3] = skin[o]! * hx + skin[o + 1]! * hy + skin[o + 2]! * hz + t[0];
    head[b.index * 3 + 1] = skin[o + 4]! * hx + skin[o + 5]! * hy + skin[o + 6]! * hz + t[1];
    head[b.index * 3 + 2] = skin[o + 8]! * hx + skin[o + 9]! * hy + skin[o + 10]! * hz + t[2];
  }
  return { rotation, head, skin };
}

/** Punkt, der starr an einem Knochen hängt (Ruhelage `rest`), in der Pose. */
export function posePoint(rig: HumanRig, posed: PosedSkeleton, bone: BoneName, rest: readonly number[]): Vec3 {
  const o = rig.byName[bone].index * 12;
  const m = posed.skin;
  const [x, y, z] = rest as Vec3;
  return [m[o]! * x + m[o + 1]! * y + m[o + 2]! * z + m[o + 3]!, m[o + 4]! * x + m[o + 5]! * y + m[o + 6]! * z + m[o + 7]!, m[o + 8]! * x + m[o + 9]! * y + m[o + 10]! * z + m[o + 11]!];
}

/** Knochenkopf und -ende in der Pose. */
export function posedJoint(rig: HumanRig, posed: PosedSkeleton, bone: BoneName): { head: Vec3; tail: Vec3 } {
  const b = rig.byName[bone];
  return { head: [posed.head[b.index * 3]!, posed.head[b.index * 3 + 1]!, posed.head[b.index * 3 + 2]!], tail: posePoint(rig, posed, bone, b.tail) };
}

/** Lineares Blend-Skinning eines einzelnen Vertex (`rest` = Ruheposition). */
export function skinVertex(rig: HumanRig, posed: PosedSkeleton, vertex: number, rest: Float32Array = rig.rest, out: Vec3 = [0, 0, 0]): Vec3 {
  const m = posed.skin;
  const x = rest[vertex * 3]!;
  const y = rest[vertex * 3 + 1]!;
  const z = rest[vertex * 3 + 2]!;
  let ox = 0;
  let oy = 0;
  let oz = 0;
  for (let j = 0; j < 4; j++) {
    const w = rig.skinWeight[vertex * 4 + j]!;
    if (!w) continue;
    const k = w / 255;
    const o = rig.skinIndex[vertex * 4 + j]! * 12;
    ox += k * (m[o]! * x + m[o + 1]! * y + m[o + 2]! * z + m[o + 3]!);
    oy += k * (m[o + 4]! * x + m[o + 5]! * y + m[o + 6]! * z + m[o + 7]!);
    oz += k * (m[o + 8]! * x + m[o + 9]! * y + m[o + 10]! * z + m[o + 11]!);
  }
  out[0] = ox;
  out[1] = oy;
  out[2] = oz;
  return out;
}

/**
 * Posierte Positionen aller Vertices auf der CPU (Tests, Messungen; gerendert wird per GPU-Skinning).
 * Gleiche Anordnung wie `fitted.positions` (Körper-Vertices, danach Zusatz-Vertices).
 */
export function poseVertices(fitted: FittedHuman, rig: HumanRig, pose: Pose | null | undefined, into?: Float32Array): Float32Array {
  const n = fitted.positions.length / 3;
  const out = into ?? new Float32Array(n * 3);
  const posed = poseSkeleton(rig, pose);
  const v: Vec3 = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    skinVertex(rig, posed, i, fitted.positions, v);
    out[i * 3] = v[0];
    out[i * 3 + 1] = v[1];
    out[i * 3 + 2] = v[2];
  }
  return out;
}

/** Bereich der posierten Render-Vertices, deren stärkster Knochen in `bones` liegt (ohne Angabe: alle). */
export function posedBounds(rig: HumanRig, pose: Pose | null | undefined, bones?: readonly BoneName[]): { min: Vec3; max: Vec3 } {
  const posed = poseSkeleton(rig, pose);
  const set = bones ? new Set(bones.map((b) => rig.byName[b].index)) : null;
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  const v: Vec3 = [0, 0, 0];
  for (let i = 0; i < rig.renderVertexCount; i++) {
    if (set && !set.has(rig.dominant[i]!)) continue;
    skinVertex(rig, posed, i, rig.rest, v);
    for (let k = 0; k < 3; k++) {
      if (v[k]! < min[k]!) min[k] = v[k]!;
      if (v[k]! > max[k]!) max[k] = v[k]!;
    }
  }
  return { min, max };
}

/** Tiefster Punkt der Fußsohlen in der Pose (mm). */
export function soleMinY(rig: HumanRig, pose: Pose | null | undefined, sides: readonly Side[] = ['L', 'R']): number {
  const posed = poseSkeleton(rig, pose);
  const v: Vec3 = [0, 0, 0];
  let min = Infinity;
  for (const s of sides) {
    for (const i of rig.sole[s]) {
      skinVertex(rig, posed, i, rig.rest, v);
      if (v[1] < min) min = v[1];
    }
  }
  return min;
}

/**
 * Bodenkontakt: verschiebt die Pose senkrecht, sodass der tiefste Sohlenpunkt (beider Füße) genau auf y = 0 liegt.
 * Ergibt z. B. das natürliche Auf und Ab des Beckens beim Gehen und das Absenken beim Ducken.
 */
export function groundPose(rig: HumanRig, pose: Pose): Pose {
  const dy = soleMinY(rig, pose);
  const o = pose.offset ?? [0, 0, 0];
  return { ...pose, offset: [o[0], o[1] - dy, o[2]] };
}

/**
 * Skinning-Attribute für die Render-Geometrie (`expandForUV`: je (Vertex, UV) ein Render-Vertex; ohne UV die
 * Asset-Vertices): je Vertex 4 Knochennummern und Gewichte (Uint8, Summe 255 → normiert 1).
 */
export function renderSkin(fitted: Pick<FittedHuman, 'uv'>, rig: HumanRig): { skinIndex: Uint8Array; skinWeight: Uint8Array } {
  if (!fitted.uv) return { skinIndex: rig.skinIndex, skinWeight: rig.skinWeight };
  const base = fitted.uv.base;
  const skinIndex = new Uint8Array(base.length * 4);
  const skinWeight = new Uint8Array(base.length * 4);
  for (let r = 0; r < base.length; r++) {
    const b = base[r]! * 4;
    for (let j = 0; j < 4; j++) {
      skinIndex[r * 4 + j] = rig.skinIndex[b + j]!;
      skinWeight[r * 4 + j] = rig.skinWeight[b + j]!;
    }
  }
  return { skinIndex, skinWeight };
}
