import type { Provenance } from '@/domain/measurement/schema';

const MAP: Record<Provenance, { label: string; cls: string; title: string }> = {
  selfReported: { label: 'Selbstauskunft · unverifiziert', cls: 'warning', title: 'Eigene Angabe, nicht überprüft' },
  synthetic: { label: 'Synthetisch', cls: 'info', title: 'Synthetisches Modell – keine reale Person' },
  reference: { label: 'Referenzwert', cls: 'accent', title: 'Mittelwerte aus zitierter Quelle' },
};

export function ProvenanceBadge({ provenance }: { provenance: Provenance }) {
  const m = MAP[provenance];
  return (
    <span className={`badge ${m.cls}`} title={m.title}>
      {m.label}
    </span>
  );
}
