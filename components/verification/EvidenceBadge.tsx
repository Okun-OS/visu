'use client';
/**
 * Kennzeichnung der Herkunft eines Werts: „Selbstangabe“ / „foto-gemessen“ / „verifiziert“ (mit Datum), bzw.
 * „Foto-Messung veraltet“, wenn der Wert nach der Foto-Messung geändert wurde.
 * „Selbstangabe“ erscheint nur bei angegebenen Werten in Profilen mit Herkunft „eigene Angabe“ (nicht bei
 * synthetischen Modellen oder Referenzwerten – dort kennzeichnet die Profil-Herkunft die Werte).
 */
import { BadgeCheck, Camera, History } from 'lucide-react';
import type { ProfileContent } from '@/domain/measurement/schema';
import { LOCALE_TAG } from '@/domain/i18n/locale';
import { formatLength, type LengthUnit } from '@/domain/units';
import { evidenceFor, GIRTH_FIELD, type EvidenceTarget } from '@/domain/verification/evidence';
import { useLocale, useT } from '@/i18n';

function givenValue(c: ProfileContent, t: EvidenceTarget): number | undefined {
  if (t.kind === 'bodyHeight') return c.bodyParameters.heightMm;
  if (t.kind === 'penisLength') return c.measurements.lengthMm;
  return c.measurements[GIRTH_FIELD[t.position]];
}

export function EvidenceBadge({ content, target, unit, testId }: { content: ProfileContent; target: EvidenceTarget; unit: LengthUnit; testId?: string }) {
  const t = useT();
  const tb = t.verification.badge;
  const locale = useLocale();
  const date = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(LOCALE_TAG[locale], { day: '2-digit', month: '2-digit', year: 'numeric' });
  };
  const status = evidenceFor(content, target);
  const tid = testId ? { 'data-testid': testId, 'data-evidence': status.current ? status.evidence : status.outdated ? 'outdated' : 'self' } : {};

  if (status.current?.evidence === 'verified') {
    return (
      <span className="badge success evidence-badge" title={tb.verifiedTitle(date(status.current.at), status.current.by ?? '')} {...tid}>
        <BadgeCheck size={12} aria-hidden /> {tb.verified} · {date(status.current.at)}
      </span>
    );
  }
  if (status.current?.evidence === 'photo') {
    return (
      <span className="badge accent evidence-badge" title={tb.photoTitle(date(status.current.at))} {...tid}>
        <Camera size={12} aria-hidden /> {tb.photo} · {date(status.current.at)}
      </span>
    );
  }
  if (status.outdated) {
    return (
      <span className="badge warning evidence-badge" title={tb.outdatedTitle(date(status.outdated.at), formatLength(status.outdated.valueMm, unit))} {...tid}>
        <History size={12} aria-hidden /> {tb.outdated}
      </span>
    );
  }
  if (content.provenance === 'selfReported' && givenValue(content, target) !== undefined) {
    return (
      <span className="badge evidence-badge" title={tb.selfTitle} {...tid}>
        {tb.self}
      </span>
    );
  }
  return null;
}
