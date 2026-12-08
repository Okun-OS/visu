'use client';
import { useId, useState } from 'react';
import { useT } from '@/i18n';

/** Zugängliche Hilfe: per Hover, Fokus oder Klick; per Escape schließbar. */
export function InfoTip({ text, label = '?' }: { text: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const t = useT();
  return (
    <span className="tooltip-wrap" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        className="tip-btn"
        aria-label={t.common.helpFor(label)}
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
      >
        ?
      </button>
      {open && (
        <span role="tooltip" id={id} className="tip">
          {text}
        </span>
      )}
    </span>
  );
}
