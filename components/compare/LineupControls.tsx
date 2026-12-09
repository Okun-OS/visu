'use client';
/**
 * Reihenfolge der Personen (nach Körpergröße, nach Penislänge, wie ausgewählt) und „Aufstellung zurücksetzen“.
 * Sortieren setzt von Hand verschobene Standorte zurück; der Platztausch einzelner Personen liegt in der Liste (◀ ▶).
 */
import { ArrowDownUp, RotateCcw } from 'lucide-react';
import { useT } from '@/i18n';

export type LineupOrder = 'height' | 'penis' | 'selection';

export function LineupControls({
  onOrder,
  onReset,
  canReset,
  showReset,
  hint,
}: {
  onOrder: (o: LineupOrder) => void;
  onReset: () => void;
  /** Es gibt von Hand verschobene Standorte. */
  canReset: boolean;
  /** Zurücksetzen anbieten (nur wo verschoben werden kann). */
  showReset: boolean;
  hint: string;
}) {
  const tc = useT().compare;
  const orders: { id: LineupOrder; label: string }[] = [
    { id: 'height', label: tc.orderHeight },
    { id: 'penis', label: tc.orderPenis },
    { id: 'selection', label: tc.orderSelection },
  ];
  return (
    <div className="field lineup" data-testid="lineup">
      <span className="field-label">
        <ArrowDownUp size={12} aria-hidden /> {tc.lineup}
      </span>
      <div className="lineup-buttons" role="group" aria-label={tc.lineupAria}>
        {orders.map((o) => (
          <button key={o.id} type="button" className="btn btn-sm" data-testid={`order-${o.id}`} onClick={() => onOrder(o.id)}>
            {o.label}
          </button>
        ))}
      </div>
      {showReset && (
        <button type="button" className="btn btn-sm btn-ghost" data-testid="person-drag-reset" disabled={!canReset} onClick={onReset}>
          <RotateCcw size={13} /> {tc.layoutReset}
        </button>
      )}
      <span className="small muted">{hint}</span>
    </div>
  );
}
