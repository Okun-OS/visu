import { describe, expect, it } from 'vitest';
import {
  activeSegment,
  Clock,
  countUp,
  easeInOutCubic,
  easeInOutSine,
  easeOutBack,
  easeOutCubic,
  linear,
  pingPong,
  progress,
  segmentProgress,
  sequence,
  smoothstep,
  totalDuration,
} from '@/domain/animation/timeline';

describe('Zeitleiste: Easing', () => {
  it('alle Kurven beginnen bei 0 und enden exakt bei 1, auch außerhalb des Bereichs begrenzt', () => {
    for (const e of [linear, easeOutCubic, easeInOutCubic, easeInOutSine, easeOutBack]) {
      expect(e(0)).toBeCloseTo(0, 12);
      expect(e(1)).toBe(1);
      expect(e(-3)).toBeCloseTo(0, 12);
      expect(e(7)).toBe(1);
    }
    // Überschwingen nur zwischendurch
    expect(Math.max(...Array.from({ length: 99 }, (_, i) => easeOutBack((i + 1) / 100)))).toBeGreaterThan(1);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5, 12);
  });

  it('smoothstep auch fallend; progress mit Dauer 0 springt', () => {
    expect(smoothstep(0, 10, 5)).toBeCloseTo(0.5);
    expect(smoothstep(10, 0, 0)).toBe(1);
    expect(smoothstep(10, 0, 10)).toBe(0);
    expect(progress(1, 2, 0)).toBe(0);
    expect(progress(2, 2, 0)).toBe(1);
    expect(progress(3, 2, 2)).toBeCloseTo(0.5);
  });

  it('countUp endet genau beim Zielwert (keine Rundungsreste)', () => {
    const target = 1784.3000000001;
    expect(countUp(target, 1)).toBe(target);
    expect(countUp(target, 2)).toBe(target);
    expect(countUp(200, 0.5, 100)).toBe(150);
    expect(countUp(200, -1, 100)).toBe(100);
  });

  it('pingPong 0 → 1 → 0', () => {
    expect(pingPong(0, 4)).toBe(0);
    expect(pingPong(2, 4)).toBe(1);
    expect(pingPong(3, 4)).toBeCloseTo(0.5);
    expect(pingPong(4, 4)).toBe(0);
  });
});

describe('Zeitleiste: Abschnitte', () => {
  it('Sequenz mit Pausen und Überlappung', () => {
    const s = sequence([
      { key: 'a', duration: 2 },
      { key: 'b', duration: 1, gap: 0.5 },
      { key: 'c', duration: 3, gap: -0.5 },
    ]);
    expect(s.map((x) => [x.key, x.start, x.end])).toEqual([
      ['a', 0, 2],
      ['b', 2.5, 3.5],
      ['c', 3, 6],
    ]);
    expect(totalDuration(s)).toBe(6);
    expect(activeSegment(s, -1)).toBeNull();
    expect(activeSegment(s, 2.7)?.key).toBe('b');
    expect(activeSegment(s, 3.2)?.key).toBe('c');
    expect(segmentProgress(s[2]!, 4.5)).toBeCloseTo(0.5);
  });
});

describe('Zeitleiste: Uhr', () => {
  it('Start, Laufzeit, Ende, Überspringen und Stopp', () => {
    let now = 100;
    const c = new Clock(() => now);
    expect(c.state).toBe('idle');
    c.start(3);
    expect(c.time()).toBe(0);
    now = 101.5;
    expect(c.time()).toBeCloseTo(1.5);
    expect(c.state).toBe('running');
    c.skip();
    expect(c.time()).toBe(3);
    expect(c.state).toBe('done');
    c.stop();
    expect(c.state).toBe('idle');
    expect(c.time()).toBe(0);
  });

  it('„Bewegung reduzieren“: sofort im Endzustand', () => {
    let now = 0;
    const c = new Clock(() => now);
    c.start(5, { reducedMotion: true });
    expect(c.time()).toBe(5);
    expect(c.state).toBe('done');
    now = 50;
    expect(c.time()).toBe(5);
  });
});
