'use client';
import type { ReactNode } from 'react';

export interface SegmentOption<T extends string> {
  value: T;
  label: ReactNode;
  title?: string;
  /** Optionale Test-Kennung (data-testid) der Schaltfläche. */
  testId?: string;
}

/** Segmentierte Auswahl als Radiogruppe (Pfeiltasten wechseln die Auswahl). */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  full,
  size,
}: {
  value: T;
  options: SegmentOption<T>[];
  onChange: (v: T) => void;
  label: string;
  full?: boolean;
  size?: 'sm';
}) {
  const idx = options.findIndex((o) => o.value === value);
  return (
    <div
      className={`segmented${full ? ' full' : ''}`}
      role="radiogroup"
      aria-label={label}
      data-size={size}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        const next = options[(idx + (e.key === 'ArrowRight' ? 1 : options.length - 1)) % options.length];
        if (next) {
          onChange(next.value);
          const btns = (e.currentTarget as HTMLElement).querySelectorAll('button');
          (btns[options.indexOf(next)] as HTMLButtonElement | undefined)?.focus();
        }
      }}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          tabIndex={o.value === value ? 0 : -1}
          title={o.title}
          data-testid={o.testId}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
