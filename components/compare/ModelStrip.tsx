'use client';
/**
 * Datenleiste unter dem Viewer: je Modell eine Karte nebeneinander mit Zustand (erigiert/schlaff, je Modell umschaltbar,
 * nur wenn Maße für den Zustand vorliegen) und den wichtigsten Werten, die bei Änderungen sanft mitlaufen.
 */
import type { PenileState, ProfileContent } from '@/domain/measurement/schema';
import { availableStates } from '@/domain/measurement/states';
import type { ModelMetrics } from '@/domain/model/metrics';
import { formatLength, formatVolume, type LengthUnit, type UnitSystem } from '@/domain/units';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { useT } from '@/i18n';

export interface StripItem {
  id: string;
  alias: string;
  color: string;
  /** Inhalt wie gespeichert (für die verfügbaren Zustände). */
  stored: ProfileContent;
  /** Angezeigter Zustand. */
  state: PenileState;
  metrics: ModelMetrics;
}

export function ModelStrip({
  items,
  unit,
  unitSystem,
  onState,
  masked,
}: {
  items: StripItem[];
  unit: LengthUnit;
  unitSystem: UnitSystem;
  onState: (id: string, state: 'erect' | 'flaccid') => void;
  masked: boolean;
}) {
  const t = useT();
  const tc = t.compare;
  if (masked || items.length === 0) return null;
  return (
    <div className="model-strip" data-testid="model-strip" role="list" aria-label={tc.stripAria}>
      {items.map((it) => {
        const states = availableStates(it.stored);
        return (
          <div key={it.id} className="model-card" role="listitem" style={{ borderTopColor: it.color }}>
            <div className="model-card-name" title={it.alias}>
              {it.alias}
            </div>
            <div className="model-card-state" role="group" aria-label={tc.stateFor(it.alias)}>
              {(['erect', 'flaccid'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  className="chip"
                  aria-pressed={it.state === s}
                  disabled={!states.includes(s)}
                  title={states.includes(s) ? undefined : tc.stateUnavailable}
                  onClick={() => onState(it.id, s)}
                >
                  {s === 'erect' ? tc.stateErect : tc.stateFlaccid}
                </button>
              ))}
            </div>
            <dl className="model-card-values">
              <dt>{t.fields.length}</dt>
              <dd>
                <AnimatedNumber value={it.metrics.visibleArcLengthMm} format={(v) => formatLength(v, unit)} testId="strip-length" />
              </dd>
              <dt>{tc.stripGirth}</dt>
              <dd>
                <AnimatedNumber value={it.metrics.crossSections[1]!.circumferenceMm} format={(v) => formatLength(v, unit)} />
              </dd>
              <dt>{tc.stripVolume}</dt>
              <dd>
                <AnimatedNumber value={it.metrics.volumeModelMm3} format={(v) => formatVolume(v, unitSystem)} />
              </dd>
            </dl>
          </div>
        );
      })}
    </div>
  );
}
