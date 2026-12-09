'use client';
/**
 * Auswahl von Alltagsgegenständen für Größenvergleiche, gruppiert von klein bis groß.
 * Die Gegenstände lassen sich im Viewer verschieben; „Anordnung zurücksetzen“ stellt die Reihe wieder her.
 */
import { referenceObjects, type ReferenceSize } from '@/domain/comparison/references';
import { useLocale, useT } from '@/i18n';

const SIZES: ReferenceSize[] = ['small', 'medium', 'large'];

export function ReferencePicker({
  selected,
  onChange,
  onReset,
  testId = 'reference-picker',
}: {
  selected: string[];
  onChange: (ids: string[]) => void;
  onReset?: () => void;
  testId?: string;
}) {
  const t = useT();
  const tc = t.compare;
  const list = referenceObjects(useLocale());
  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  return (
    <fieldset className="field refs" data-testid={testId}>
      <legend className="field-label">{tc.references}</legend>
      {SIZES.map((size) => (
        <div key={size} className="ref-group">
          <div className="small faint ref-group-title">{tc.refSizes[size]}</div>
          <div className="ref-chips">
            {list
              .filter((r) => r.size === size)
              .map((r) => (
                <label key={r.id} className="check-row" title={r.source}>
                  <input type="checkbox" checked={selected.includes(r.id)} onChange={() => toggle(r.id)} />
                  <span>{r.label}</span>
                </label>
              ))}
          </div>
        </div>
      ))}
      {selected.length > 0 ? (
        <div className="row" style={{ gap: 8 }}>
          <span className="small faint">{tc.refDragHint}</span>
          <span className="spacer" />
          {onReset && (
            <button type="button" className="btn btn-sm" onClick={onReset}>
              {tc.refReset}
            </button>
          )}
        </div>
      ) : (
        <p className="small faint">{tc.refNone}</p>
      )}
    </fieldset>
  );
}
