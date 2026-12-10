/**
 * Zeitleiste für Darstellungs-Animationen (rein, ohne DOM und 3D-Bibliothek): Easing-Kurven, Abschnitte
 * (Sequenzen), hochzählende Zahlen und eine Uhr mit Start, Stopp und Überspringen. Zeiten in Sekunden.
 *
 * Animationen sind reine Darstellung: Jede Kurve erreicht bei k = 1 **exakt** ihren Zielwert, Zahlen zählen genau
 * bis zum berechneten Wert. Bei „Bewegung reduzieren“ (Systemeinstellung) springt die Uhr sofort ans Ende.
 */

export type Easing = (t: number) => number;

export const clamp01 = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t);
export const lerp = (a: number, b: number, k: number): number => (k >= 1 ? b : a + (b - a) * k);

export const linear: Easing = (t) => clamp01(t);
export const easeInCubic: Easing = (t) => clamp01(t) ** 3;
export const easeOutCubic: Easing = (t) => 1 - (1 - clamp01(t)) ** 3;
export const easeInOutCubic: Easing = (t) => {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
};
export const easeInOutSine: Easing = (t) => -(Math.cos(Math.PI * clamp01(t)) - 1) / 2;
/** Leichtes Überschwingen am Ende (z. B. „Klick“ der Messlatte); endet exakt bei 1. */
export const easeOutBack: Easing = (t) => {
  const x = clamp01(t);
  if (x >= 1) return 1;
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2;
};

/** Weicher Übergang 0 → 1 zwischen `a` und `b` (auch mit a > b für fallende Kanten). */
export function smoothstep(a: number, b: number, x: number): number {
  if (a === b) return x >= b ? 1 : 0;
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

/** Fortschritt 0 … 1 eines Abschnitts ab `start` mit Dauer `duration` (Dauer ≤ 0: Sprung bei `start`). */
export function progress(t: number, start: number, duration: number, ease: Easing = linear): number {
  if (duration <= 0) return t >= start ? 1 : 0;
  return ease((t - start) / duration);
}

/** Hin und zurück (0 → 1 → 0) mit Periode `period`. */
export function pingPong(t: number, period: number): number {
  if (period <= 0) return 0;
  const x = (((t / period) % 1) + 1) % 1;
  return x < 0.5 ? x * 2 : 2 - x * 2;
}

/** Hochzählen von `from` bis genau `target` (k = 0 … 1). */
export function countUp(target: number, k: number, from = 0): number {
  const x = clamp01(k);
  return x >= 1 ? target : from + (target - from) * x;
}

// ------------------------------------------------------------------------------------------- Abschnitte --

export interface Segment<K extends string = string> {
  key: K;
  start: number;
  duration: number;
  end: number;
}

export interface SequenceStep<K extends string = string> {
  key: K;
  duration: number;
  /** Pause vor diesem Abschnitt (s). Negativ: Überlappung mit dem vorigen. */
  gap?: number;
}

/** Abschnitte nacheinander (mit optionalen Pausen/Überlappungen), beginnend bei `startAt`. */
export function sequence<K extends string>(steps: readonly SequenceStep<K>[], startAt = 0): Segment<K>[] {
  const out: Segment<K>[] = [];
  let cur = startAt;
  for (const s of steps) {
    const start = Math.max(startAt, cur + (s.gap ?? 0));
    const duration = Math.max(0, s.duration);
    out.push({ key: s.key, start, duration, end: start + duration });
    cur = start + duration;
  }
  return out;
}

/** Gesamtdauer (spätestes Ende). */
export function totalDuration(segments: readonly { end: number }[]): number {
  return segments.reduce((m, s) => Math.max(m, s.end), 0);
}

/** Letzter Abschnitt, der bis `t` begonnen hat (vor dem ersten: `null`). */
export function activeSegment<K extends string>(segments: readonly Segment<K>[], t: number): Segment<K> | null {
  let best: Segment<K> | null = null;
  for (const s of segments) if (s.start <= t && (!best || s.start >= best.start)) best = s;
  return best;
}

export function segmentProgress(seg: Segment, t: number, ease: Easing = linear): number {
  return progress(t, seg.start, seg.duration, ease);
}

// ------------------------------------------------------------------------------------------------- Uhr --

export type ClockState = 'idle' | 'running' | 'done';

/**
 * Uhr einer Animation. `now` liefert Sekunden (Standard: `performance.now() / 1000`, in Tests austauschbar).
 * - `start(dauer)` startet; mit `reducedMotion` steht sie sofort am Ende.
 * - `skip()` springt ans Ende (Endzustand), `stop()` setzt zurück.
 * - `time()` liefert die verstrichene Zeit, höchstens die Dauer.
 */
export class Clock {
  private startedAt = 0;
  private skipped = false;
  private dur = 0;
  private running = false;

  constructor(private readonly now: () => number = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000) {}

  start(duration: number, opts: { reducedMotion?: boolean } = {}): void {
    this.dur = Math.max(0, duration);
    this.startedAt = this.now();
    this.skipped = !!opts.reducedMotion;
    this.running = true;
  }

  stop(): void {
    this.running = false;
    this.skipped = false;
  }

  skip(): void {
    if (this.running) this.skipped = true;
  }

  get duration(): number {
    return this.dur;
  }

  time(): number {
    if (!this.running) return 0;
    if (this.skipped) return this.dur;
    return Math.min(this.dur, Math.max(0, this.now() - this.startedAt));
  }

  get state(): ClockState {
    if (!this.running) return 'idle';
    return this.time() >= this.dur ? 'done' : 'running';
  }
}
