'use client';
import type { Provenance } from '@/domain/measurement/schema';
import { useT } from '@/i18n';

const CLS: Record<Provenance, string> = { selfReported: 'warning', synthetic: 'info', reference: 'accent' };

export function ProvenanceBadge({ provenance }: { provenance: Provenance }) {
  const t = useT();
  const m = t.provenance[provenance];
  return (
    <span className={`badge ${CLS[provenance]}`} title={m.title}>
      {m.badge}
    </span>
  );
}
