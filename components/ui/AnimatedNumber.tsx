'use client';
/**
 * Zahl, die bei Änderung sanft zum neuen Wert läuft (Darstellung). Der angezeigte Endwert ist immer exakt der übergebene
 * Wert; Bildschirmleser erhalten nur den Endwert. Bei „Bewegung reduzieren“ ohne Animation.
 */
import { useEffect, useRef, useState } from 'react';

const DURATION_MS = 700;

export function AnimatedNumber({ value, format, testId }: { value: number; format: (v: number) => string; testId?: string }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  const raf = useRef(0);
  useEffect(() => {
    const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const start = performance.now();
    const v0 = from.current;
    cancelAnimationFrame(raf.current);
    if (reduce || v0 === value) {
      from.current = value;
      setShown(value);
      return;
    }
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / DURATION_MS);
      const k = 1 - Math.pow(1 - t, 3);
      const v = v0 + (value - v0) * k;
      from.current = v;
      setShown(t >= 1 ? value : v);
      if (t < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [value]);
  return (
    <span data-testid={testId}>
      <span aria-hidden>{format(shown)}</span>
      <span className="sr-only">{format(value)}</span>
    </span>
  );
}
