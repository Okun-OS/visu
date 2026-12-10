/**
 * Posenbibliothek für den realistischen Körper (rein rechnerisch, getestet). Konventionen siehe `rig.ts`:
 * App-Achsen (+X vorne, +Y oben, +Z rechts), Knochenrotationen um den Knochenkopf in Körperachsen,
 * positive Winkel um +Z = vorne → oben, um +X = oben → rechts, um +Y = vorne → links.
 *
 * Alle Posen sind Werte (`Pose`) und lassen sich mit `blendPoses` überblenden und mit `combinePoses` schichten
 * (z. B. Gehen + Kopfneigung). Funktionen mit optionalem `rig` liefern mit Skelett eine **auf den Boden gestellte**
 * Pose (tiefster Sohlenpunkt auf y = 0, `groundPose`) bzw. exakte Gelenkgeometrie; ohne Skelett nur die Winkel.
 */
import {
  BONE_NAMES,
  IDENTITY,
  groundPose,
  humanRig,
  posedBounds,
  poseSkeleton,
  posePoint,
  quatFromTo,
  quatMul,
  quatRotate,
  quatSlerp,
  rotX,
  rotY,
  rotZ,
  type BoneName,
  type HumanRig,
  type Pose,
  type Quat,
  type Side,
  type Vec3,
} from './rig';
import type { FittedHuman } from './humanModel';

const DEG = Math.PI / 180;

// ------------------------------------------------------------------------------------ Werkzeuge --

/** Ruhepose: entspannt stehend (wie ohne Pose gerendert). */
export function relaxed(): Pose {
  return {};
}

/** Ganzen Körper um die Senkrechte drehen (rad, positiv = nach links, Draufsicht gegen den Uhrzeigersinn). */
export function turn(yaw: number): Pose {
  return { yaw };
}

/**
 * Überblenden: Rotationen per Slerp (fehlend = Ruhe), Verschiebung und Drehung linear. `t` = 0 → `a`, 1 → `b`.
 */
export function blendPoses(a: Pose, b: Pose, t: number): Pose {
  const rotations: Partial<Record<BoneName, Quat>> = {};
  for (const name of BONE_NAMES) {
    const qa = a.rotations?.[name];
    const qb = b.rotations?.[name];
    if (!qa && !qb) continue;
    rotations[name] = quatSlerp(qa ?? IDENTITY, qb ?? IDENTITY, t);
  }
  const oa = a.offset ?? [0, 0, 0];
  const ob = b.offset ?? [0, 0, 0];
  return {
    rotations,
    offset: [oa[0] + (ob[0] - oa[0]) * t, oa[1] + (ob[1] - oa[1]) * t, oa[2] + (ob[2] - oa[2]) * t],
    yaw: (a.yaw ?? 0) + ((b.yaw ?? 0) - (a.yaw ?? 0)) * t,
  };
}

/**
 * Posen schichten: je Knochen `q = q_1 · q_2 · …` (spätere Posen wirken im lokalen Rahmen der früheren),
 * Verschiebungen und Drehungen addiert. Beispiel: `combinePoses(walkCycle(p), headTilt(-0.2, 0))`.
 */
export function combinePoses(...poses: Pose[]): Pose {
  const rotations: Partial<Record<BoneName, Quat>> = {};
  const offset: Vec3 = [0, 0, 0];
  let yaw = 0;
  for (const p of poses) {
    for (const name of BONE_NAMES) {
      const q = p.rotations?.[name];
      if (q) rotations[name] = rotations[name] ? quatMul(rotations[name], q) : q;
    }
    if (p.offset) for (let k = 0; k < 3; k++) offset[k] = offset[k]! + p.offset[k]!;
    yaw += p.yaw ?? 0;
  }
  return { rotations, offset, yaw };
}

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const sideSign = (s: Side) => (s === 'L' ? 1 : -1);

// ------------------------------------------------------------------------------------- Kopf --

/**
 * Kopf neigen/drehen (Blickkontakt): `pitch` > 0 = nach oben schauen, `yaw` > 0 = nach links (rad).
 * Verteilung: 40 % Hals, 60 % Kopf.
 */
export function headTilt(pitch: number, yaw: number): Pose {
  const part = (k: number) => quatMul(rotY(yaw * k), rotZ(pitch * k));
  return { rotations: { neck: part(0.4), head: part(0.6) } };
}

/**
 * Blickkontakt: überlagert `pose` eine Kopfneigung (`headTilt`), mit der die Augenmitte auf den Punkt `target`
 * blickt (Achsen wie `offset` der Pose, also relativ zum Elternobjekt des Körpers). Iterativ (5 Schritte), da sich
 * die Augen beim Neigen mitbewegen und die Pose selbst Kopf/Hals schon drehen kann; Genauigkeit < 1°.
 */
export function lookAt(rig: HumanRig, pose: Pose, target: readonly number[]): Pose {
  const eyeRest: Vec3 = rig.eyes.length
    ? [(rig.eyes[0]![0] + rig.eyes[rig.eyes.length - 1]![0]) / 2, (rig.eyes[0]![1] + rig.eyes[rig.eyes.length - 1]![1]) / 2, (rig.eyes[0]![2] + rig.eyes[rig.eyes.length - 1]![2]) / 2]
    : rig.byName.head.tail;
  // Winkel einer Richtung im Rahmen der Brust (Kopfneigung wirkt relativ dazu): Höhe und Seite (links positiv)
  const angles = (qc: Quat, v: Vec3) => {
    const d = quatRotate(qc, v);
    return { pitch: Math.atan2(d[1], Math.hypot(d[0], d[2])), yaw: Math.atan2(-d[2], d[0]) };
  };
  let pitch = 0;
  let yaw = 0;
  for (let iter = 0; iter < 5; iter++) {
    const posed = poseSkeleton(rig, combinePoses(pose, headTilt(pitch, yaw)));
    const eye = posePoint(rig, posed, 'head', eyeRest);
    const c = rig.byName.chest.index * 4;
    const qc: Quat = [-posed.rotation[c]!, -posed.rotation[c + 1]!, -posed.rotation[c + 2]!, posed.rotation[c + 3]!];
    const h = rig.byName.head.index * 4;
    // Aktuelle Blickrichtung: Ruhe-Blick (+X) mit der Weltrotation des Kopfes
    const gaze = quatRotate([posed.rotation[h]!, posed.rotation[h + 1]!, posed.rotation[h + 2]!, posed.rotation[h + 3]!], [1, 0, 0]);
    const want = angles(qc, [target[0]! - eye[0], target[1]! - eye[1], target[2]! - eye[2]]);
    const have = angles(qc, gaze);
    pitch += want.pitch - have.pitch;
    yaw += want.yaw - have.yaw;
  }
  return combinePoses(pose, headTilt(pitch, yaw));
}

// ------------------------------------------------------------------------------------- Arm hoch --

/** Typische Ruherichtungen (Kopf → Ende) des linken Arms nach `relaxArms`, falls kein Skelett übergeben wird. */
const NOMINAL_ARM = {
  upper: [-0.45, -0.885, -0.11] as Vec3,
  lower: [0.27, -0.955, -0.115] as Vec3,
  hand: [0.29, -0.946, 0.145] as Vec3,
};

/** Schulterhebung (Schlüsselbein) bei ganz gehobenem Arm (Schulterblatt dreht beim Armheben mit). */
const SHOULDER_ELEVATION = 28 * DEG;
/** Rumpf neigt sich leicht zur Gegenseite (hebt die Schulter der Reichseite). */
const REACH_LEAN = 4 * DEG;
/** Arm am Ende leicht nach außen (natürlicher, freie Sicht auf den Kopf). */
const REACH_OUTWARD = 4 * DEG;

function armDirs(rig: HumanRig | undefined, side: Side): { upper: Vec3; lower: Vec3; hand: Vec3 } {
  const m = side === 'L' ? 1 : -1;
  if (!rig) {
    const f = (v: Vec3): Vec3 => [v[0], v[1], v[2] * m];
    return { upper: f(NOMINAL_ARM.upper), lower: f(NOMINAL_ARM.lower), hand: f(NOMINAL_ARM.hand) };
  }
  const dir = (b: BoneName): Vec3 => {
    const { head, tail } = rig.byName[b];
    return [tail[0] - head[0], tail[1] - head[1], tail[2] - head[2]];
  };
  return { upper: dir(`upperarm.${side}`), lower: dir(`lowerarm.${side}`), hand: dir(`hand.${side}`) };
}

/**
 * Arm gestreckt senkrecht nach oben (Reichhöhe zeigen). `t` = 0 … 1 (0 = Ruhe, 1 = ganz oben): Der Arm schwingt
 * vorne hoch (Beugung im Schultergelenk, über 180°), Ellbogen und Handgelenk strecken sich, das Schlüsselbein hebt
 * sich, der Rumpf neigt sich leicht zur Gegenseite, der Blick geht etwas nach oben.
 * Mit `rig` exakt für diesen Körper (Arm endet senkrecht, 4° nach außen) und auf den Boden gestellt.
 * Zum Animieren `t` verändern – nicht `blendPoses(relaxed(), reachUp(…, 1))`: Slerp nähme den kürzeren Weg (hinten).
 */
export function reachUp(side: Side, t: number, rig?: HumanRig): Pose {
  const k = clamp01(t);
  const s = sideSign(side);
  const d = armDirs(rig, side);
  // Schlüsselbein heben (links: um +X, rechts: um −X); Rumpf zur Gegenseite neigen (links reichen → nach rechts)
  const shoulderFull = rotX(s * SHOULDER_ELEVATION);
  const spineFull = rotX(s * REACH_LEAN * 0.4);
  const chestFull = rotX(s * REACH_LEAN * 0.6);
  const frame = quatMul(quatMul(spineFull, chestFull), shoulderFull);
  // Ellbogen/Hand strecken: Unterarm in Richtung Oberarm, Hand in Richtung Unterarm (lokale Rahmen = Ruheachsen)
  const elbowFull = quatFromTo(d.lower, d.upper);
  const wristFull = quatFromTo(d.hand, d.lower);
  // Oberarm: Vorwärtsschwung (um +Z) vom Ruhewinkel bis senkrecht, dann kleine Restkorrektur zur Zielrichtung
  const target: Vec3 = [0, Math.cos(REACH_OUTWARD), -s * Math.sin(REACH_OUTWARD)];
  const inShoulder = quatRotate([-frame[0], -frame[1], -frame[2], frame[3]], target);
  const swing = Math.PI - Math.atan2(d.upper[0], -d.upper[1]);
  const swung = quatRotate(rotZ(swing), d.upper);
  const corr = quatFromTo(swung, inShoulder);
  const pose: Pose = {
    rotations: {
      spine: quatSlerp(IDENTITY, spineFull, k),
      chest: quatSlerp(IDENTITY, chestFull, k),
      // Blick leicht nach oben
      head: rotZ(6 * DEG * k),
      [`shoulder.${side}`]: quatSlerp(IDENTITY, shoulderFull, k),
      [`upperarm.${side}`]: quatMul(quatSlerp(IDENTITY, corr, k), rotZ(swing * k)),
      [`lowerarm.${side}`]: quatSlerp(IDENTITY, elbowFull, k),
      [`hand.${side}`]: quatSlerp(IDENTITY, wristFull, k),
    },
  };
  return rig ? groundPose(rig, pose) : pose;
}

/**
 * Reichhöhe: höchster Punkt der Hand (Fingerspitze) bei ganz gehobenem, gestrecktem Arm, Füße flach auf dem Boden
 * (mm über dem Boden). Mit den MakeHuman-Proportionen: Männer ≈ 1,26–1,28 ×, Frauen ≈ 1,21–1,25 × Körpergröße.
 * `null` ohne Skelett.
 */
export function reachHeight(fitted: FittedHuman, rig: HumanRig | null = humanRig(fitted), side: Side = 'R'): number | null {
  if (!rig) return null;
  return posedBounds(rig, reachUp(side, 1, rig), [`hand.${side}`]).max[1];
}

// ---------------------------------------------------------------------------------------- Ducken --

/** Winkel bei `duck(1)` (rad): tiefes Ducken mit gebeugten Knien, Rumpf und Hals. */
const DUCK = {
  pelvis: 10 * DEG,
  spine: 8 * DEG,
  chest: 8 * DEG,
  neck: 16 * DEG,
  head: 6 * DEG,
  thigh: 42 * DEG,
  shank: 30 * DEG,
};

/**
 * Ducken (z. B. unter einem Türrahmen hindurch): Knie und Hüfte beugen, Becken/Rumpf leicht nach vorne, Hals beugen.
 * `t` = 0 … 1 skaliert alle Winkel (1 ≈ 18 % der Körpergröße tiefer, Scheitel). Die Unterschenkel neigen sich nach vorne,
 * die Füße bleiben flach. Mit `rig` auf den Boden gestellt (sonst schweben die Füße).
 */
export function duck(t: number, rig?: HumanRig): Pose {
  const k = clamp01(t);
  const p = DUCK.pelvis * k;
  const th = DUCK.thigh * k;
  const sh = DUCK.shank * k;
  const rotations: Partial<Record<BoneName, Quat>> = {
    root: rotZ(-p),
    spine: rotZ(-DUCK.spine * k),
    chest: rotZ(-DUCK.chest * k),
    neck: rotZ(-DUCK.neck * k),
    head: rotZ(-DUCK.head * k),
  };
  for (const s of ['L', 'R'] as const) {
    // Oberschenkel (Welt) um th nach vorne; relativ zum gekippten Becken entsprechend mehr
    rotations[`upperleg.${s}`] = rotZ(th + p);
    rotations[`lowerleg.${s}`] = rotZ(-(th + sh));
    rotations[`foot.${s}`] = rotZ(sh);
    // Arme hängen weiter senkrecht (Rumpfneigung ausgleichen)
    rotations[`upperarm.${s}`] = rotZ(p + (DUCK.spine + DUCK.chest) * k);
  }
  const pose: Pose = { rotations };
  return rig ? groundPose(rig, pose) : pose;
}

/** Scheitelhöhe (höchster Punkt von Kopf und Hals) in einer Pose (mm). */
export function headTopY(rig: HumanRig, pose: Pose): number {
  return posedBounds(rig, pose, ['head', 'neck']).max[1];
}

/**
 * Kleinste Duck-Stärke `t`, mit der der Scheitel höchstens `maxHeightMm` hoch ist (z. B. Türhöhe 2010 mm minus
 * Sicherheitsabstand). 0, wenn kein Ducken nötig ist; `null`, wenn selbst `duck(1)` nicht reicht.
 */
export function duckFor(rig: HumanRig, maxHeightMm: number): number | null {
  if (headTopY(rig, duck(0, rig)) <= maxHeightMm) return 0;
  if (headTopY(rig, duck(1, rig)) > maxHeightMm) return null;
  let a = 0;
  let b = 1;
  for (let i = 0; i < 20; i++) {
    const m = (a + b) / 2;
    if (headTopY(rig, duck(m, rig)) > maxHeightMm) a = m;
    else b = m;
  }
  return b;
}

// ----------------------------------------------------------------------------------------- Gehen --

const wrap = (x: number) => x - Math.floor(x);

/** Periodische kubische Interpolation (Hermite, Tangenten aus Nachbarn) durch Stützstellen `[phase, wert]`. */
function periodicCurve(keys: readonly (readonly [number, number])[]): (phase: number) => number {
  const n = keys.length;
  const at = (i: number): [number, number] => {
    const k = Math.floor(i / n);
    const [p, v] = keys[((i % n) + n) % n]!;
    return [p + k, v];
  };
  const tangent = (i: number) => {
    const [p0, v0] = at(i - 1);
    const [p1, v1] = at(i + 1);
    return (v1 - v0) / (p1 - p0);
  };
  return (phase: number) => {
    const x = wrap(phase);
    let i = n - 1;
    while (i > 0 && keys[i]![0] > x) i--;
    if (keys[0]![0] > x) i = -1;
    const [pa, va] = at(i);
    const [pb, vb] = at(i + 1);
    const d = pb - pa;
    const s = (x - pa) / d;
    const s2 = s * s;
    const s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * va + (s3 - 2 * s2 + s) * d * tangent(i) + (-2 * s3 + 3 * s2) * vb + (s3 - s2) * d * tangent(i + 1);
  };
}

// Gelenkwinkel eines Beins über seiner Phase (0 = Fersenaufsatz), Grad; angelehnt an Normkurven des Gehens
// (Perry/Winter). Oberschenkel gegen die Senkrechte (das Becken steht in Ruhe nicht gekippt).
const THIGH = periodicCurve([
  [0, 19], [0.1, 16], [0.2, 9], [0.3, 0], [0.4, -9], [0.5, -15], [0.55, -16], [0.6, -12], [0.65, -3], [0.7, 6], [0.75, 13], [0.8, 18], [0.87, 21], [0.93, 21],
]);
const KNEE = periodicCurve([
  [0, 2], [0.05, 7], [0.14, 16], [0.25, 11], [0.35, 6], [0.42, 8], [0.46, 12], [0.5, 18], [0.54, 25], [0.6, 37], [0.66, 52], [0.72, 60], [0.78, 56], [0.85, 38], [0.91, 16], [0.96, 3],
]);
const ANKLE = periodicCurve([
  [0, 0], [0.05, -5], [0.12, -2], [0.25, 5], [0.35, 9], [0.45, 11], [0.5, 7], [0.56, -4], [0.62, -16], [0.68, -12], [0.75, -2], [0.82, 4], [0.9, 3], [0.95, 1],
]);

const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/**
 * Gelenkwinkel eines Beins (Grad) über seiner Phase (0 = Fersenaufsatz): Hüfte (Oberschenkel gegen die Senkrechte,
 * + = vorne), Knie (+ = gebeugt), Sprunggelenk (+ = Fußspitze hoch), Zehen (+ = gestreckt/hochgebogen; hält die
 * Zehen beim Abrollen flach am Boden).
 */
export function gaitAngles(legPhase: number, amplitude = 1): { hip: number; knee: number; ankle: number; toes: number } {
  const p = wrap(legPhase);
  const hip = THIGH(p) * amplitude;
  const knee = Math.max(0, KNEE(p) * amplitude);
  const ankle = ANKLE(p) * amplitude;
  // Fußneigung gegen den Boden (Näherung in der Sagittalebene); beim Abrollen (Ferse hebt ab) bleiben die Zehen flach
  const pitch = hip - knee + ankle;
  const roll = smoothstep(0.3, 0.4, p) * (1 - smoothstep(0.6, 0.68, p));
  const toes = Math.min(55, Math.max(0, -pitch)) * roll;
  return { hip, knee, ankle, toes };
}

/** Versatz der Normkurven gegenüber dem Bodenkontakt der Ferse bei diesem Modell (Phase). */
const HEEL_STRIKE_SHIFT = 0.03;

export interface WalkOptions {
  /** Skelett: Pose wird auf den Boden gestellt (natürliches Auf und Ab des Beckens). Empfohlen. */
  rig?: HumanRig;
  /** Schrittweite der Gelenkwinkel (1 = normal, < 1 = kleinere Schritte). */
  amplitude?: number;
  /** Seitliches Pendeln des Beckens zum Standbein (mm, Standard 18). */
  swayMm?: number;
}

/**
 * Gehzyklus. `phase` 0 … 1 (periodisch): 0 = Fersenaufsatz links, 0,5 = Fersenaufsatz rechts. Gehrichtung +X.
 * Enthält Hüftbeugung/-streckung, Kniebeugung (Stand- und Schwungphase), Sprunggelenk, gegengleichen Armschwung mit
 * leichter Ellbogenbeugung, Beckendrehung, -schiefstand und seitliches Pendeln, Gegendrehung des Brustkorbs; der Kopf
 * blickt geradeaus. Die Vorwärtsbewegung gehört dem Aufrufer: `offset.x += walkStride(rig) · Δphase`.
 */
export function walkCycle(phase: number, opts: WalkOptions = {}): Pose {
  const amp = opts.amplitude ?? 1;
  const sway = opts.swayMm ?? 18;
  const ph = wrap(phase);
  const c = Math.cos(2 * Math.PI * ph);
  const pelvisYaw = -4 * DEG * amp * c; // linke Hüfte beim linken Fersenaufsatz vorne
  const pelvisRoll = 3.5 * DEG * amp * Math.sin(2 * Math.PI * (ph + 0.05)); // Schwungbeinseite sinkt
  const rotations: Partial<Record<BoneName, Quat>> = {
    root: quatMul(rotY(pelvisYaw), rotX(pelvisRoll)),
    spine: quatMul(rotY(-pelvisYaw * 0.8), quatMul(rotX(-pelvisRoll * 0.6), rotZ(-1.5 * DEG))),
    chest: quatMul(rotY(-pelvisYaw * 0.9), quatMul(rotX(-pelvisRoll * 0.4), rotZ(-1.5 * DEG))),
  };
  // Kopf blickt geradeaus: Restdrehung des Brustkorbs ausgleichen
  const chestYaw = pelvisYaw * (1 - 0.8 - 0.9);
  rotations.neck = rotY(-chestYaw * 0.5);
  rotations.head = quatMul(rotY(-chestYaw * 0.5), rotZ(1.5 * DEG));
  const ADD = 6 * DEG; // Beine zur Mitte (schmalere Spur als im Stand mit leicht gespreizten Beinen)
  for (const side of ['L', 'R'] as const) {
    const s = sideSign(side);
    // Kurven leicht verschoben, damit der Fersenaufsatz (Bodenkontakt der Ferse) genau bei Phase 0 bzw. 0,5 liegt
    const legPhase = (side === 'L' ? ph : ph + 0.5) + HEEL_STRIKE_SHIFT;
    const g = gaitAngles(legPhase, amp);
    // Beinachse gegen den Beckenschiefstand ausgleichen, leicht zur Mitte; Fuß bleibt flach
    rotations[`upperleg.${side}`] = quatMul(rotX(-pelvisRoll - s * ADD), rotZ(g.hip * DEG));
    rotations[`lowerleg.${side}`] = rotZ(-g.knee * DEG);
    rotations[`foot.${side}`] = quatMul(rotZ(g.ankle * DEG), rotX(s * ADD));
    rotations[`toes.${side}`] = rotZ(g.toes * DEG);
    // Arm schwingt gegengleich zum Bein derselben Seite; Ellbogen vorne etwas stärker gebeugt
    const arm = 2 - 0.7 * THIGH(legPhase) * amp;
    rotations[`upperarm.${side}`] = rotZ(arm * DEG);
    rotations[`lowerarm.${side}`] = rotZ((6 + 0.35 * Math.max(0, arm + 13)) * DEG);
  }
  const pose: Pose = { rotations, offset: [0, 0, -sway * Math.sin(2 * Math.PI * ph)] };
  return opts.rig ? groundPose(opts.rig, pose) : pose;
}

/**
 * Schrittlänge eines Gehzyklus (mm je Periode, zwei Schritte) für diesen Körper: Geschwindigkeit, mit der der Fuß
 * in der Standphase relativ zum Becken nach hinten wandert. Damit gleitet der Standfuß kaum, wenn der Körper um
 * `walkStride · Δphase` nach vorne verschoben wird.
 */
export function walkStride(rig: HumanRig, opts: Omit<WalkOptions, 'rig'> = {}): number {
  // Lineare Regression der Knöchelposition (x) über die Standphase links (Fuß flach: 10 … 45 %)
  const xs: number[] = [];
  const ps: number[] = [];
  for (let p = 0.1; p <= 0.45 + 1e-9; p += 0.025) {
    const posed = poseSkeleton(rig, walkCycle(p, opts));
    xs.push(posed.head[rig.byName['foot.L'].index * 3]!);
    ps.push(p);
  }
  const mp = ps.reduce((a, b) => a + b, 0) / ps.length;
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  let num = 0;
  let den = 0;
  ps.forEach((p, i) => {
    num += (p - mp) * (xs[i]! - mx);
    den += (p - mp) ** 2;
  });
  return -num / den;
}
