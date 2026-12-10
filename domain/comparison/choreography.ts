/**
 * Choreografie der Ganzkörper-Animationen (rein, ohne 3D-Bibliothek): Wege über den Boden, Gehen mit Anfahren und
 * Abbremsen, Drehen auf der Stelle, Gleiten – und daraus die Abläufe Einlaufen, Umstellen (Sortieren), Rücken an
 * Rücken, Begegnung, Tür, Wachsen, Messlatte und Reichhöhe sowie die Kamera der Ego-Perspektive.
 *
 * Alles ist reine Darstellung: Endpunkte sind exakt die berechneten Plätze (z. B. die Berührung „Rücken an Rücken“ aus
 * `backToBackTouching`), Zahlen zählen genau bis zum berechneten Wert.
 *
 * Koordinaten wie in `arrangement.ts`: Boden x/z (mm), +X vorne, +Z rechts der Person in Grundstellung, y oben.
 * Blickrichtung `yaw`: lokales +X zeigt in der Welt nach (cos yaw, −sin yaw) in (x, z) – wie `placePoint`.
 * Zeiten in Sekunden ab Szenenbeginn.
 */
import { clamp01, easeInOutCubic, easeInOutSine, lerp, smoothstep } from '../animation/timeline';
import { backToBack, backToBackTouching, liftedRearProfile, type PersonFootprint, type Placement } from './arrangement';
import { groundSpanX, standBlocks, standOffsetMm, type Feet, type PersonStand } from './stand';

export interface Pt {
  x: number;
  z: number;
}

export interface Spot extends Pt {
  yaw: number;
}

/** Gehgeschwindigkeit (mm/s) – etwas zügiger als gemütliches Gehen, damit Szenen nicht zu lang werden. */
export const WALK_SPEED_MM_S = 1350;
/** Langsame Schritte rückwärts (bis zur Berührung). */
export const STEP_BACK_SPEED_MM_S = 520;
/** Anfahren/Abbremsen (s). */
export const WALK_RAMP_S = 0.45;
/** Drehen auf der Stelle (rad/s) und kürzeste Drehdauer (s). */
export const TURN_RATE = 2.6;
export const MIN_TURN_S = 0.35;
/** Bis zu dieser Strecke wird geglitten statt gegangen (mm). */
export const GLIDE_MAX_MM = 250;

// ----------------------------------------------------------------------------------------------- Winkel --

/** Blickrichtung (yaw) für eine Bewegungsrichtung (dx, dz) in der Bodenebene. */
export function headingYaw(dx: number, dz: number): number {
  return Math.atan2(-dz, dx);
}

/** Winkel auf (−π, π]. */
export function wrapAngle(a: number): number {
  let x = a % (2 * Math.PI);
  if (x <= -Math.PI) x += 2 * Math.PI;
  if (x > Math.PI) x -= 2 * Math.PI;
  return x;
}

/** Kürzeste Drehung von `a` nach `b` (bei genau 180° in Richtung `prefer`, Standard positiv). */
export function angleDelta(a: number, b: number, prefer: 1 | -1 = 1): number {
  const d = wrapAngle(b - a);
  if (Math.abs(Math.abs(d) - Math.PI) < 1e-6) return prefer * Math.PI;
  return d;
}

export function lerpAngle(a: number, b: number, k: number): number {
  return k >= 1 ? b : a + wrapAngle(b - a) * k;
}

// ----------------------------------------------------------------------------------------------- Wege --

export interface PathLeg {
  from: Pt;
  to: Pt;
  length: number;
  /** Strecke bis zum Beginn dieses Abschnitts (mm). */
  start: number;
  /** Rückwärts gehen (Blick entgegen der Bewegung). */
  backwards: boolean;
  /** Blickrichtung in diesem Abschnitt. */
  facing: number;
  /** Gangstrecke (vorzeichenbehaftet: rückwärts negativ) bis zum Beginn des Abschnitts. */
  gaitStart: number;
}

export interface WalkPath {
  legs: PathLeg[];
  length: number;
}

/** Radius, in dem die Blickrichtung an Ecken überblendet wird (mm). */
const CORNER_MM = 240;

/** Weg durch Punkte; `backwards[i]` gilt für den Abschnitt i (Punkt i → i+1). Abschnitte ohne Länge entfallen. */
export function makePath(points: readonly Pt[], backwards: readonly boolean[] = []): WalkPath {
  const legs: PathLeg[] = [];
  let s = 0;
  let gait = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < 1e-6) continue;
    const back = !!backwards[i];
    const h = headingYaw(b.x - a.x, b.z - a.z);
    legs.push({ from: a, to: b, length: len, start: s, backwards: back, facing: back ? wrapAngle(h + Math.PI) : h, gaitStart: gait });
    s += len;
    gait += back ? -len : len;
  }
  return { legs, length: s };
}

export interface PathPoint extends Pt {
  yaw: number;
  /** Gangstrecke (mm, rückwärts negativ) – daraus die Phase des Gehzyklus. */
  gait: number;
}

/** Ort und Blickrichtung nach der Strecke `s` (an Ecken weich überblendet). */
export function pathAt(path: WalkPath, s: number): PathPoint {
  const legs = path.legs;
  if (!legs.length) return { x: 0, z: 0, yaw: 0, gait: 0 };
  const d = Math.min(path.length, Math.max(0, s));
  let i = legs.length - 1;
  while (i > 0 && legs[i]!.start > d) i--;
  const leg = legs[i]!;
  const u = (d - leg.start) / leg.length;
  const x = leg.from.x + (leg.to.x - leg.from.x) * u;
  const z = leg.from.z + (leg.to.z - leg.from.z) * u;
  let yaw = leg.facing;
  const local = d - leg.start;
  const prev = legs[i - 1];
  const next = legs[i + 1];
  if (prev) {
    const r = Math.min(CORNER_MM, prev.length / 2, leg.length / 2);
    if (local < r) yaw = lerpAngle(prev.facing, leg.facing, 0.5 + 0.5 * smoothstep(0, r, local));
  }
  if (next) {
    const r = Math.min(CORNER_MM, next.length / 2, leg.length / 2);
    const left = leg.length - local;
    if (left < r) yaw = lerpAngle(leg.facing, next.facing, 0.5 * (1 - smoothstep(0, r, left)));
  }
  return { x, z, yaw, gait: leg.gaitStart + (leg.backwards ? -local : local) };
}

// -------------------------------------------------------------------------------------- Geschwindigkeit --

/** Dauer für eine Strecke mit Anfahren und Abbremsen (Trapezprofil, s). */
export function walkDuration(length: number, speed: number, ramp = WALK_RAMP_S): number {
  if (length <= 0) return 0;
  if (length >= speed * ramp) return length / speed + ramp;
  // Kurz: dreieckiges Profil, Spitzengeschwindigkeit unter `speed`
  return 2 * Math.sqrt((length * ramp) / speed);
}

/** Zurückgelegte Strecke nach `tau` Sekunden (Trapezprofil, endet exakt bei `length`). */
export function walkDistance(length: number, speed: number, tau: number, ramp = WALK_RAMP_S): number {
  const T = walkDuration(length, speed, ramp);
  if (tau <= 0 || T <= 0) return 0;
  if (tau >= T) return length;
  if (length >= speed * ramp) {
    if (tau < ramp) return (speed * tau * tau) / (2 * ramp);
    if (tau <= T - ramp) return speed * (tau - ramp / 2);
    const r = T - tau;
    return length - (speed * r * r) / (2 * ramp);
  }
  // Dreieck: Beschleunigung a = 4 L / T²
  const a = (4 * length) / (T * T);
  if (tau <= T / 2) return (a * tau * tau) / 2;
  const r = T - tau;
  return length - (a * r * r) / 2;
}

/** Relative Geschwindigkeit 0 … 1 (für die Schrittweite beim Anfahren/Abbremsen). */
export function walkSpeedShare(length: number, speed: number, tau: number, ramp = WALK_RAMP_S): number {
  const T = walkDuration(length, speed, ramp);
  if (tau <= 0 || tau >= T) return 0;
  const r = Math.min(ramp, T / 2);
  return clamp01(Math.min(tau, T - tau) / r);
}

// ---------------------------------------------------------------------------------------- Bewegungen --

export type Move =
  | { kind: 'hold'; start: number; duration: number; spot: Spot }
  | { kind: 'walk'; start: number; duration: number; path: WalkPath; speed: number }
  | { kind: 'turn'; start: number; duration: number; at: Pt; from: number; delta: number }
  | { kind: 'glide'; start: number; duration: number; from: Spot; to: Spot };

/** Zustand einer Person zu einem Zeitpunkt. */
export interface MotionState extends Spot {
  /** Gangstrecke (mm, rückwärts negativ) – Phase des Gehzyklus = Strecke / Schrittlänge. */
  gait: number;
  /** Schritte auf der Stelle (Phase in Zyklen) beim Drehen, sonst 0. */
  stepPhase: number;
  /** Schrittweite 0 … 1 (0 = stehend). */
  amp: number;
  /** Bewegt sich gerade (Gehen, Drehen, Gleiten). */
  moving: boolean;
}

const moveEnd = (m: Move) => m.start + m.duration;

function endSpot(m: Move): Spot {
  switch (m.kind) {
    case 'hold':
      return m.spot;
    case 'walk': {
      const p = pathAt(m.path, m.path.length);
      return { x: p.x, z: p.z, yaw: p.yaw };
    }
    case 'turn':
      return { ...m.at, yaw: m.from + m.delta };
    case 'glide':
      return m.to;
  }
}

function startSpot(m: Move): Spot {
  switch (m.kind) {
    case 'hold':
      return m.spot;
    case 'walk': {
      const p = pathAt(m.path, 0);
      return { x: p.x, z: p.z, yaw: p.yaw };
    }
    case 'turn':
      return { ...m.at, yaw: m.from };
    case 'glide':
      return m.from;
  }
}

/** Gangstrecke am Ende einer Bewegung (für fortlaufende Phasen über mehrere Gehabschnitte). */
function gaitEnd(m: Move): number {
  return m.kind === 'walk' ? pathAt(m.path, m.path.length).gait : 0;
}

/** Ende der letzten Bewegung (s). */
export function movesEnd(moves: readonly Move[]): number {
  return moves.reduce((e, m) => Math.max(e, moveEnd(m)), 0);
}

/** Zustand zur Zeit `t`: vor der ersten Bewegung deren Anfang, danach das Ende der letzten. */
export function motionAt(moves: readonly Move[], t: number, fallback: Spot = { x: 0, z: 0, yaw: 0 }): MotionState {
  if (!moves.length) return { ...fallback, gait: 0, stepPhase: 0, amp: 0, moving: false };
  let cur: Move | null = null;
  let gaitBefore = 0;
  for (const m of moves) {
    if (m.start <= t) {
      if (cur && cur.kind === 'walk') gaitBefore += gaitEnd(cur);
      cur = m;
    }
  }
  if (!cur) {
    const s = startSpot(moves[0]!);
    return { ...s, gait: 0, stepPhase: 0, amp: 0, moving: false };
  }
  const tau = t - cur.start;
  if (tau >= cur.duration) {
    const s = endSpot(cur);
    return { ...s, gait: gaitBefore + gaitEnd(cur), stepPhase: 0, amp: 0, moving: false };
  }
  switch (cur.kind) {
    case 'hold':
      return { ...cur.spot, gait: gaitBefore, stepPhase: 0, amp: 0, moving: false };
    case 'walk': {
      const s = walkDistance(cur.path.length, cur.speed, tau);
      const p = pathAt(cur.path, s);
      const share = walkSpeedShare(cur.path.length, cur.speed, tau);
      return { x: p.x, z: p.z, yaw: p.yaw, gait: gaitBefore + p.gait, stepPhase: 0, amp: 0.35 + 0.65 * share, moving: true };
    }
    case 'turn': {
      const k = easeInOutSine(tau / cur.duration);
      return {
        ...cur.at,
        yaw: cur.from + cur.delta * k,
        gait: gaitBefore,
        // Kleine Schritte auf der Stelle (etwa 1,4 Zyklen/s), weich ein- und ausgeblendet
        stepPhase: tau * 1.4,
        amp: 0.24 * Math.sin((Math.PI * tau) / cur.duration),
        moving: true,
      };
    }
    case 'glide': {
      const k = easeInOutCubic(tau / cur.duration);
      return {
        x: lerp(cur.from.x, cur.to.x, k),
        z: lerp(cur.from.z, cur.to.z, k),
        yaw: lerpAngle(cur.from.yaw, cur.to.yaw, k),
        gait: gaitBefore,
        stepPhase: 0,
        amp: 0,
        moving: true,
      };
    }
  }
}

export interface WalkOpts {
  start: number;
  speed?: number;
  /** Blickrichtung am Ziel (Drehung auf der Stelle nach dem Gehen); ohne Angabe wie angekommen. */
  finalYaw?: number;
  /** Rückwärts je Abschnitt. */
  backwards?: readonly boolean[];
  /** Drehrichtung bei genau 180°. */
  prefer?: 1 | -1;
}

/** Drehung auf der Stelle (leer, wenn kaum Drehung nötig). */
export function turnMove(at: Pt, from: number, to: number, start: number, prefer: 1 | -1 = 1): Move[] {
  const delta = angleDelta(from, to, prefer);
  if (Math.abs(delta) < 0.02) return [];
  return [{ kind: 'turn', start, duration: Math.max(MIN_TURN_S, Math.abs(delta) / TURN_RATE), at: { x: at.x, z: at.z }, from, delta }];
}

/** Von `from` über `points` gehen: zuerst in Gehrichtung drehen, gehen, am Ende auf `finalYaw` drehen. */
export function walkTo(from: Spot, points: readonly Pt[], opts: WalkOpts): Move[] {
  const path = makePath([from, ...points], opts.backwards ?? []);
  const out: Move[] = [];
  let t = opts.start;
  if (!path.legs.length) {
    out.push(...turnMove(from, from.yaw, opts.finalYaw ?? from.yaw, t, opts.prefer));
    return out;
  }
  const first = pathAt(path, 0);
  const pre = turnMove(from, from.yaw, first.yaw, t, opts.prefer);
  out.push(...pre);
  t = movesEnd(pre) || t;
  const speed = opts.speed ?? WALK_SPEED_MM_S;
  const dur = walkDuration(path.length, speed);
  out.push({ kind: 'walk', start: t, duration: dur, path, speed });
  t += dur;
  if (opts.finalYaw !== undefined) {
    const end = pathAt(path, path.length);
    out.push(...turnMove(end, end.yaw, opts.finalYaw, t, opts.prefer));
  }
  return out;
}

// ----------------------------------------------------------------------------------------- Einlaufen --

export interface WalkInOptions {
  speed?: number;
  /** Zeitversatz zwischen den Personen (s). */
  stagger?: number;
  /** Abstand in der Schlange beim Start (mm). */
  queueMm?: number;
  /** Abstand des Startpunkts vor dem rechten Bildrand der Reihe (mm). */
  entryMarginMm?: number;
}

/** Gehgeschwindigkeit beim Einlaufen (mm/s). */
export const WALK_IN_SPEED_MM_S = 1500;

/**
 * Einlaufen von der Seite (Frontansicht: von rechts im Bild, also von kleinerem z): in einer Schlange nacheinander,
 * wer am weitesten gehen muss, vorne – so läuft niemand durch bereits Stehende. Alle gehen gleich schnell (keiner holt
 * auf) und drehen sich am Platz zur Kamera. Ergebnis je Platz in Eingangsreihenfolge.
 */
export function walkInPlan(slots: readonly Spot[], opts: WalkInOptions = {}): { moves: Move[][]; duration: number } {
  const speed = opts.speed ?? WALK_IN_SPEED_MM_S;
  const stagger = opts.stagger ?? 0.3;
  const queue = opts.queueMm ?? 600;
  if (!slots.length) return { moves: [], duration: 0 };
  const minZ = Math.min(...slots.map((s) => s.z));
  const maxZ = Math.max(...slots.map((s) => s.z));
  const entryZ = minZ - (opts.entryMarginMm ?? Math.max(1800, 0.3 * (maxZ - minZ)));
  const order = slots.map((s, i) => ({ s, i })).sort((a, b) => b.s.z - a.s.z || a.i - b.i);
  const moves: Move[][] = slots.map(() => []);
  order.forEach(({ s, i }, k) => {
    // In einer Schlange hintereinander, zeitversetzt – Abstand beim Gehen ≈ Schlange + Versatz · Tempo
    const from: Spot = { x: s.x, z: entryZ - k * queue, yaw: headingYaw(0, 1) };
    moves[i] = walkTo(from, [s], { start: k * stagger, speed, finalYaw: s.yaw });
  });
  return { moves, duration: Math.max(...moves.map(movesEnd)) };
}

// ------------------------------------------------------------------------------------------ Umstellen --

export interface RelocateOptions {
  start?: number;
  speed?: number;
  /** Ausweichbahnen vor der Reihe (mm): nach rechts in der Person (+z) bzw. nach links (−z) Gehende. */
  lanes?: readonly [number, number];
}

/**
 * Von `from` zu `to`: kurze Strecken gleiten, längere gehen. Wer in der Reihe den Platz wechselt, tritt nach vorne
 * auf eine Ausweichbahn (je Richtung eine eigene), geht seitlich und tritt rückwärts in den neuen Platz – so sind
 * Tausche sichtbar und niemand läuft durch andere hindurch. Leer, wenn schon am Ziel.
 */
export function relocationMoves(from: Spot, to: Spot, opts: RelocateOptions = {}): Move[] {
  const start = opts.start ?? 0;
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const d = Math.hypot(dx, dz);
  const dy = Math.abs(angleDelta(from.yaw, to.yaw));
  if (d < 1 && dy < 0.01) return [];
  if (d <= GLIDE_MAX_MM) return [{ kind: 'glide', start, duration: 0.35 + Math.min(0.5, d / 600 + dy / 6), from, to }];
  const speed = opts.speed ?? WALK_SPEED_MM_S;
  const [laneRight, laneLeft] = opts.lanes ?? [420, 900];
  const inRow = Math.abs(dx) < 300 && Math.abs(dz) >= 400 && Math.abs(from.yaw) < 0.3 && Math.abs(to.yaw) < 0.3;
  if (inRow) {
    const lane = dz > 0 ? laneRight : laneLeft;
    const pts: Pt[] = [
      { x: from.x + lane, z: from.z },
      { x: to.x + lane, z: to.z },
      { x: to.x, z: to.z },
    ];
    return walkTo(from, pts, { start, speed, backwards: [false, false, true], finalYaw: to.yaw });
  }
  return walkTo(from, [to], { start, speed, finalYaw: to.yaw });
}

// ------------------------------------------------------------------------------------ Paar-Szenen --

export interface PairStagePlan {
  moves: [Move[], Move[]];
  /** Zeitpunkt der Berührung bzw. des Ankommens (s). */
  contact: number;
  /** Ende der ganzen Szene (s). */
  duration: number;
}

/** Einheitsvektor von B nach A in der Bodenebene (Achse des Paares). */
function pairAxis(a: Pt, b: Pt): Pt {
  const l = Math.hypot(a.x - b.x, a.z - b.z);
  return l > 1e-6 ? { x: (a.x - b.x) / l, z: (a.z - b.z) / l } : { x: 1, z: 0 };
}

const add = (p: Pt, u: Pt, k: number): Pt => ({ x: p.x + u.x * k, z: p.z + u.z * k });

/** Abstand voneinander zugewandt vor dem Umdrehen (je Person vor ihrer Endstellung, mm). */
export const BACK_TO_BACK_PRE_GAP_MM = 340;
/** Anlauf vor der Begegnungsstellung (mm). */
const APPROACH_MM = 600;
/** Start außerhalb der Bühne, wenn kein Startpunkt gegeben ist (mm). */
const OFFSTAGE_MM = 2400;

/**
 * Rücken an Rücken: A und B (Endstellungen `contactA`/`contactB` = berührend, aus `backToBackTouching`) gehen
 * aufeinander zu, bleiben einander zugewandt mit Abstand stehen, drehen sich um und treten rückwärts, bis sich die
 * Rücken berühren. Ohne Startpunkte kommen beide von außerhalb der Bühne.
 */
export function backToBackPlan(contactA: Spot, contactB: Spot, opts: { startA?: Spot; startB?: Spot; speed?: number; gapMm?: number } = {}): PairStagePlan {
  const u = pairAxis(contactA, contactB);
  const g = opts.gapMm ?? BACK_TO_BACK_PRE_GAP_MM;
  const yawA = headingYaw(u.x, u.z);
  const yawB = wrapAngle(yawA + Math.PI);
  const preA = add(contactA, u, g);
  const preB = add(contactB, u, -g);
  const startA: Spot = opts.startA ?? { ...add(preA, u, OFFSTAGE_MM), yaw: yawB };
  const startB: Spot = opts.startB ?? { ...add(preB, u, -OFFSTAGE_MM), yaw: yawA };
  const speed = opts.speed ?? WALK_SPEED_MM_S;
  // Anlauf: A kommt von der eigenen Seite (+u) und blickt B an (−u), B umgekehrt
  const walkA = walkTo(startA, [add(preA, u, APPROACH_MM), preA], { start: 0, speed, finalYaw: yawB });
  const walkB = walkTo(startB, [add(preB, u, -APPROACH_MM), preB], { start: 0, speed, finalYaw: yawA });
  const met = Math.max(movesEnd(walkA), movesEnd(walkB)) + 0.35;
  // Umdrehen (gegensinnig) und rückwärts bis zur Berührung
  const turnA = turnMove(preA, yawB, yawA, met, 1);
  const turnB = turnMove(preB, yawA, yawB, met, -1);
  const back = Math.max(movesEnd(turnA), movesEnd(turnB), met) + 0.15;
  const stepA = walkTo({ ...preA, yaw: yawA }, [contactA], { start: back, speed: STEP_BACK_SPEED_MM_S, backwards: [true] });
  const stepB = walkTo({ ...preB, yaw: yawB }, [contactB], { start: back, speed: STEP_BACK_SPEED_MM_S, backwards: [true] });
  const contact = Math.max(movesEnd(stepA), movesEnd(stepB));
  return {
    moves: [
      [...walkA, ...turnA, ...stepA, { kind: 'hold', start: contact, duration: 0, spot: contactA }],
      [...walkB, ...turnB, ...stepB, { kind: 'hold', start: contact, duration: 0, spot: contactB }],
    ],
    contact,
    duration: contact + HAND_TIMING.end,
  };
}

/** Flache Hand nach der Berührung: erscheint, gleitet vom größeren zum kleineren Scheitel, Beschriftung (s nach Berührung). */
export const HAND_TIMING = { appear: 0.25, glideStart: 0.55, glideEnd: 1.75, label: 1.8, end: 2.7 } as const;

/** Lage der flachen Hand (0 = über dem größeren, 1 = über dem kleineren Scheitel) und Sichtbarkeit. */
export function handState(tSinceContact: number): { visible: number; along: number; label: number } {
  const h = HAND_TIMING;
  return {
    visible: smoothstep(h.appear, h.appear + 0.25, tSinceContact),
    along: easeInOutCubic((tSinceContact - h.glideStart) / (h.glideEnd - h.glideStart)),
    label: clamp01((tSinceContact - h.label) / (h.end - h.label)),
  };
}

/** Gesprächsabstand: Abstand der Standpunkte bei der Begegnung (mm). */
export const CONVERSATION_DISTANCE_MM = 1050;

/**
 * Begegnung: A und B gehen aufeinander zu und bleiben im Gesprächsabstand einander zugewandt stehen (A auf der Seite
 * +u, B auf −u um `center`). Danach Blickkontakt (Kopfneigung) – `look` ist der Beginn.
 */
export function encounterPlan(
  center: Pt,
  axis: Pt,
  opts: { startA?: Spot; startB?: Spot; distanceMm?: number; speed?: number } = {},
): PairStagePlan & { finalA: Spot; finalB: Spot; look: number } {
  const l = Math.hypot(axis.x, axis.z) || 1;
  const u = { x: axis.x / l, z: axis.z / l };
  const c = (opts.distanceMm ?? CONVERSATION_DISTANCE_MM) / 2;
  const yawToB = headingYaw(-u.x, -u.z);
  const yawToA = headingYaw(u.x, u.z);
  const finalA: Spot = { ...add(center, u, c), yaw: yawToB };
  const finalB: Spot = { ...add(center, u, -c), yaw: yawToA };
  const startA: Spot = opts.startA ?? { ...add(finalA, u, OFFSTAGE_MM), yaw: yawToB };
  const startB: Spot = opts.startB ?? { ...add(finalB, u, -OFFSTAGE_MM), yaw: yawToA };
  const speed = opts.speed ?? WALK_SPEED_MM_S;
  const walkA = walkTo(startA, [add(finalA, u, APPROACH_MM), finalA], { start: 0, speed, finalYaw: yawToB });
  const walkB = walkTo(startB, [add(finalB, u, -APPROACH_MM), finalB], { start: 0, speed, finalYaw: yawToA });
  const contact = Math.max(movesEnd(walkA), movesEnd(walkB));
  const look = contact + 0.3;
  return {
    moves: [
      [...walkA, { kind: 'hold', start: contact, duration: 0, spot: finalA }],
      [...walkB, { kind: 'hold', start: contact, duration: 0, spot: finalB }],
    ],
    contact,
    look,
    duration: look + 2.2,
    finalA,
    finalB,
  };
}

/** Blickwinkel von Auge `from` zu Auge `to` (rad, positiv = nach oben) und waagerechter Abstand (mm). */
export function gaze(from: readonly number[], to: readonly number[]): { angle: number; horizontalMm: number; riseMm: number } {
  const h = Math.hypot(to[0]! - from[0]!, to[2]! - from[2]!);
  const rise = to[1]! - from[1]!;
  return { angle: Math.atan2(rise, h), horizontalMm: h, riseMm: rise };
}

// --------------------------------------------------------------------------- Rücken an Rücken (Berührung) --

export interface ContactPerson {
  rear: Map<number, number>;
  foot: PersonFootprint;
  feet: Feet;
  stand: PersonStand;
}

/**
 * Berührende Aufstellung „Rücken an Rücken“ (A blickt nach +X am Ursprung, B gedreht dahinter): Rückenprofile in
 * Welthöhen (Schuhe/Podest eingerechnet), am Boden nie ineinander (Fersen, Sohlen, Podest). Gleiche Rechnung wie die
 * statische Anordnung – die Animation endet genau dort.
 */
export function backToBackContact(a: ContactPerson, b: ContactPerson): [Placement, Placement] {
  const hasStand = standOffsetMm(a.stand) > 0 || standOffsetMm(b.stand) > 0;
  const pl = hasStand
    ? backToBackTouching(liftedRearProfile(a.rear, standOffsetMm(a.stand), standBlocks(a.feet, a.stand)), liftedRearProfile(b.rear, standOffsetMm(b.stand), standBlocks(b.feet, b.stand)), [a.foot, b.foot])
    : backToBackTouching(a.rear, b.rear, [a.foot, b.foot]);
  const ga = groundSpanX(a.feet, a.stand);
  const gb = groundSpanX(b.feet, b.stand);
  return [pl[0], { ...pl[1], x: Math.min(pl[1].x, ga.minX + gb.minX) }];
}

export { backToBack };

// ---------------------------------------------------------------------------------------------- Tür --

/**
 * Durch die Tür: Wer der Tür am nächsten steht, geht zuerst – nach vorne auf die Bahn vor der Reihe, zur Tür, durch
 * den Durchgang (Türebene x = `doorX`), hinter der Reihe zurück und von hinten in den eigenen Platz (kommt mit Blick
 * nach vorne an). Gleiche Geschwindigkeit für alle, zeitversetzt.
 */
export function doorPlan(slots: readonly Spot[], doorZ: number, opts: { doorX?: number; laneMm?: number; speed?: number; stagger?: number } = {}): { moves: Move[][]; duration: number; order: number[] } {
  const L = opts.laneMm ?? 950;
  const x0 = opts.doorX ?? 0;
  const speed = opts.speed ?? WALK_SPEED_MM_S;
  const stagger = opts.stagger ?? 0.85;
  const order = slots.map((s, i) => ({ s, i })).sort((a, b) => Math.abs(a.s.z - doorZ) - Math.abs(b.s.z - doorZ) || a.i - b.i);
  const moves: Move[][] = slots.map(() => []);
  order.forEach(({ s, i }, k) => {
    const pts: Pt[] = [
      { x: x0 + L, z: s.z },
      { x: x0 + L, z: doorZ },
      { x: x0 - L, z: doorZ },
      { x: x0 - L, z: s.z },
      { x: s.x, z: s.z },
    ];
    moves[i] = walkTo(s, pts, { start: k * stagger, speed, finalYaw: s.yaw });
  });
  return { moves, duration: slots.length ? Math.max(...moves.map(movesEnd)) : 0, order: order.map((o) => o.i) };
}

/** Ducken beim Durchgang: 0 … 1 je nach Abstand zur Türebene (voll im Bereich ±250 mm um den Durchgang). */
export function doorDuckShare(p: Pt, doorZ: number, doorX = 0): number {
  if (Math.abs(p.z - doorZ) > 450) return 0;
  return smoothstep(700, 250, Math.abs(p.x - doorX));
}

// ------------------------------------------------------------------------------- Wachsen, Messlatte, Reichen --

/**
 * Wachsen: alle beginnen gleich groß (`startMm`) und wachsen gleichzeitig auf ihre wahre Größe `heightMm`.
 * Liefert die gezeigte Größe und den Maßstab (gleichmäßig, um den Boden) für k = 0 … 1.
 */
export function growHeight(heightMm: number, startMm: number, k: number): { heightMm: number; scale: number } {
  const x = clamp01(k);
  const h = x >= 1 ? heightMm : startMm + (heightMm - startMm) * x;
  return { heightMm: h, scale: heightMm > 0 ? h / heightMm : 1 };
}

/** Gemeinsame Startgröße beim Wachsen: knapp die Hälfte der kleinsten Person. */
export function growStartMm(heights: readonly number[]): number {
  return heights.length ? Math.round(Math.min(...heights) * 0.45) : 0;
}

export const GROW_TIMING = { delay: 0.3, duration: 2.6, end: 3.4 } as const;

/** Messlatte: je Person nacheinander – Latte fällt (drop), rastet ein, Zahl zählt hoch. */
export const MEASURE_TIMING = { stagger: 1.05, appear: 0.25, drop: 0.7, count: 0.75 } as const;

export function measureSchedule(n: number): { drop: number; land: number; counted: number }[] {
  const m = MEASURE_TIMING;
  return Array.from({ length: n }, (_, i) => {
    const drop = 0.2 + i * m.stagger + m.appear;
    return { drop, land: drop + m.drop, counted: drop + m.drop + m.count };
  });
}

export function measureDuration(n: number): number {
  const s = measureSchedule(n);
  return s.length ? s[s.length - 1]!.counted + 0.3 : 0;
}

/** Reichhöhe: alle heben gleichzeitig den Arm, die Marke zählt mit, dann halten. */
export const REACH_TIMING = { delay: 0.25, raise: 1.7, end: 2.6 } as const;

// ----------------------------------------------------------------------------------------- Ego-Perspektive --

export interface EgoView {
  /** Kamera (Augenmitte) in Weltkoordinaten. */
  eye: [number, number, number];
  /** Blickziel (waagerecht geradeaus zur Mitte der Reihe). */
  target: [number, number, number];
  distanceMm: number;
}

/**
 * Blick einer Person auf die Reihe: Sie steht mittig vor der Reihe (Blick zur Reihe, −X) in einem Abstand, bei dem die
 * ganze Reihe ins Bild passt (mindestens `minDistanceMm`), Augenhöhe wie im Stand (inkl. Schuhe/Podest). Der Blick geht
 * waagerecht – Gesichter erscheinen so hoch, wie sie aus dieser Augenhöhe wirklich erscheinen.
 */
export function egoView(row: { minZ: number; maxZ: number; frontX: number }, eyeY: number, opts: { aspect: number; fovDeg: number; minDistanceMm?: number; marginMm?: number }): EgoView {
  const half = (row.maxZ - row.minZ) / 2 + (opts.marginMm ?? 350);
  const vfov = (opts.fovDeg * Math.PI) / 180;
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * Math.max(0.2, opts.aspect));
  const d = Math.max(opts.minDistanceMm ?? 1800, half / Math.tan(hfov / 2));
  const zc = (row.minZ + row.maxZ) / 2;
  const x = row.frontX + d;
  return { eye: [x, eyeY, zc], target: [row.frontX, eyeY, zc], distanceMm: d };
}

/**
 * Abstand einer Perspektivkamera, deren Bild bei Öffnungswinkel `fovDeg` (senkrecht) im Zielpunkt dieselbe Höhe zeigt
 * wie die orthografische Ansicht (`visibleHeightMm`) – für einen nahtlosen Wechsel zwischen den Kameras.
 */
export function perspectiveDistance(visibleHeightMm: number, fovDeg: number): number {
  return visibleHeightMm / 2 / Math.tan((fovDeg * Math.PI) / 360);
}
