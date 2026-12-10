'use client';
/**
 * Zeile unter einem Messfeld im Studio: Nachweis-Kennzeichnung und Einstieg „Mit Foto messen“.
 * „Übernehmen“ schreibt Wert + Nachweis in den Editor (ein Rückgängig-Schritt) und legt Messung und Foto (JPEG ohne
 * Metadaten) im Sitzungsspeicher ab – nur im Arbeitsspeicher, für eine optionale Verifizierung.
 */
import { Camera } from 'lucide-react';
import { useState } from 'react';
import { createId } from '@/domain/id';
import type { ProfileContent } from '@/domain/measurement/schema';
import { formatLength, lengthUnitFor, type UnitSystem } from '@/domain/units';
import { applyPhotoMeasurement, type EvidenceTarget } from '@/domain/verification/evidence';
import type { PhotoMeasurement } from '@/domain/verification/types';
import { toast } from '@/components/ui/toast';
import { useEditor } from '@/state/editor';
import { usePhotoMeasurements } from '@/state/photoMeasurements';
import { useT } from '@/i18n';
import { EvidenceBadge } from './EvidenceBadge';
import { PhotoMeasureDialog, targetLabel } from './PhotoMeasureDialog';

type Update = (mutator: (c: ProfileContent) => void, key?: string) => void;

const testKey = (t: EvidenceTarget) => (t.kind === 'penisGirth' ? `girth-${t.position}` : t.kind);

export function FieldEvidence({ target, content, update, unitSystem }: { target: EvidenceTarget; content: ProfileContent; update: Update; unitSystem: UnitSystem }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const unit = lengthUnitFor(unitSystem);
  const what = targetLabel(t, target);

  const apply = (m: PhotoMeasurement, image: Blob) => {
    // Eigener Verlaufsschritt (nicht mit Reglerbewegungen zusammengefasst)
    update((c) => applyPhotoMeasurement(c, m), 'verification.photo');
    usePhotoMeasurements.getState().add({ id: createId(), profileId: useEditor.getState().profileId, measurement: m, image });
    toast.success(t.verification.dialog.applied(what, formatLength(m.valueMm, unit)));
  };

  return (
    <div className="field-evidence">
      <EvidenceBadge content={content} target={target} unit={unit} testId={`evidence-${testKey(target)}`} />
      <button
        type="button"
        className="btn btn-sm btn-ghost pm-entry"
        title={t.verification.entryTitle(what)}
        onClick={() => setOpen(true)}
        data-testid={`photo-measure-${testKey(target)}`}
      >
        <Camera size={14} aria-hidden /> {t.verification.entry}
      </button>
      {open && <PhotoMeasureDialog open onClose={() => setOpen(false)} target={target} content={content} unitSystem={unitSystem} onApply={apply} />}
    </div>
  );
}
