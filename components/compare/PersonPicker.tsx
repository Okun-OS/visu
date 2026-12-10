'use client';
/**
 * Personenauswahl im Vergleich: Liste der ausgewählten Personen in Reihenfolge der Reihe (Farbpunkt, Name,
 * ◀ ▶ zum Tauschen der Plätze als Alternative zum Ziehen, Entfernen) und darunter die Auswahl aus Studio-Entwurf,
 * gespeicherten Profilen und Beispielpersonen (alle auf einmal hinzufügen/entfernen). Im Ganzkörper-Vergleich lässt
 * sich je Person eine Zeile für Schuhe und Podest aufklappen.
 */
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { MAX_COMPARE } from '@/domain/comparison/lineup';
import { EXAMPLE_PEOPLE, exampleAlias, REFERENCE_MEN, referenceMenTexts } from '@/domain/measurement/examples';
import { BODY_REFERENCES, bodyRefAlias, bodyRefTexts } from '@/domain/measurement/bodyReferences';
import type { Locale } from '@/domain/i18n/locale';
import type { Profile } from '@/domain/measurement/schema';
import { standOffsetMm, type PersonStand } from '@/domain/comparison/stand';
import type { LengthUnit } from '@/domain/units';
import { ProvenanceBadge } from '@/components/ui/ProvenanceBadge';
import { useT } from '@/i18n';
import { StandPanel, StandToggle } from './StandControls';

export interface PickedPerson {
  id: string;
  alias: string;
  color: string;
}

/** Schuhe/Podest je Person (nur im Ganzkörper-Vergleich). */
export interface PersonStandControls {
  of: (id: string) => PersonStand;
  set: (id: string, patch: Partial<PersonStand>) => void;
  unit: LengthUnit;
}

/** Ausgewählte Personen (Reihenfolge der Reihe) mit Platztausch und Entfernen. */
export function PersonList({
  persons,
  showMove,
  onMove,
  onRemove,
  stand,
}: {
  persons: PickedPerson[];
  showMove: boolean;
  onMove: (id: string, dir: -1 | 1) => void;
  onRemove: (id: string) => void;
  /** Schuhe/Podest aufklappbar je Person; ohne Angabe nicht angeboten. */
  stand?: PersonStandControls;
}) {
  const tc = useT().compare;
  // Aufgeklappte Zeilen; ohne Eintrag offen, sobald eine Person angehoben ist
  const [open, setOpen] = useState<Record<string, boolean>>({});
  if (!persons.length) return <p className="small muted">{tc.selectedEmpty}</p>;
  return (
    <ol className="person-list" data-testid="person-list" aria-label={tc.selected}>
      {persons.map((p, i) => {
        const [name, ...rest] = p.alias.split(' · ');
        const st = stand?.of(p.id);
        const isOpen = !!st && (open[p.id] ?? standOffsetMm(st) > 0);
        return (
          <li key={p.id} data-testid={`person-item-${p.id}`} className={isOpen ? 'has-stand' : undefined}>
            <span className="person-dot" style={{ background: p.color }} aria-hidden />
            <span className="person-name" title={p.alias}>
              <span>{name}</span>
              {rest.length > 0 && <small>{rest.join(' · ')}</small>}
            </span>
            {stand && st && <StandToggle id={p.id} alias={p.alias} stand={st} unit={stand.unit} open={isOpen} onToggle={() => setOpen((o) => ({ ...o, [p.id]: !isOpen }))} />}
            {showMove && (
              <>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon btn-xs"
                  aria-label={tc.moveLeft(p.alias)}
                  title={tc.moveLeft(p.alias)}
                  data-testid={`person-move-left-${p.id}`}
                  disabled={i === 0}
                  onClick={() => onMove(p.id, -1)}
                >
                  <ChevronLeft size={14} />
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon btn-xs"
                  aria-label={tc.moveRight(p.alias)}
                  title={tc.moveRight(p.alias)}
                  data-testid={`person-move-right-${p.id}`}
                  disabled={i === persons.length - 1}
                  onClick={() => onMove(p.id, 1)}
                >
                  <ChevronRight size={14} />
                </button>
              </>
            )}
            <button
              type="button"
              className="btn btn-ghost btn-icon btn-xs"
              aria-label={tc.removeNamed(p.alias)}
              title={tc.removeNamed(p.alias)}
              data-testid={`person-remove-${p.id}`}
              onClick={() => onRemove(p.id)}
            >
              <X size={14} />
            </button>
            {stand && st && isOpen && <StandPanel id={p.id} alias={p.alias} stand={st} unit={stand.unit} onChange={(patch) => stand.set(p.id, patch)} />}
          </li>
        );
      })}
    </ol>
  );
}

/** Auswahl zum Hinzufügen: Studio-Entwurf, gespeicherte Profile, Beispielpersonen, Männer und Frauen zum Größenvergleich. */
export function PersonSources({
  profiles,
  ids,
  includeDraft,
  full,
  room,
  locale,
  onToggle,
  onDraft,
  onSetIds,
}: {
  profiles: Profile[] | undefined;
  ids: string[];
  includeDraft: boolean;
  /** Höchstzahl erreicht: weitere Häkchen sind gesperrt. */
  full: boolean;
  /** Freie Plätze. */
  room: number;
  locale: Locale;
  onToggle: (id: string) => void;
  onDraft: (v: boolean) => void;
  onSetIds: (ids: string[]) => void;
}): ReactNode {
  const tc = useT().compare;
  const missing = EXAMPLE_PEOPLE.filter((e) => !ids.includes(e.id));
  const anyExample = EXAMPLE_PEOPLE.some((e) => ids.includes(e.id));
  return (
    <div className="person-sources">
      <span className="field-label">
        {tc.addFrom} <span className="faint">({tc.maxModels})</span>
      </span>
      <label className="check-row">
        <input type="checkbox" checked={includeDraft} disabled={!includeDraft && full} onChange={(e) => onDraft(e.target.checked)} />
        <span>{tc.currentDraft}</span>
      </label>
      {(profiles ?? []).map((p) => (
        <label key={p.id} className="check-row">
          <input type="checkbox" checked={ids.includes(p.id)} disabled={!ids.includes(p.id) && full} onChange={() => onToggle(p.id)} />
          <span>{p.alias}</span>
          <ProvenanceBadge provenance={p.provenance} />
        </label>
      ))}
      {profiles && profiles.length === 0 && <p className="small muted">{tc.noProfiles}</p>}
      <details className="examples-select" data-testid="compare-examples" open={anyExample}>
        <summary className="small">{tc.examples}</summary>
        <div className="row examples-all">
          <button
            type="button"
            className="btn btn-sm"
            data-testid="examples-add-all"
            aria-label={tc.examplesAllAria}
            disabled={missing.length === 0 || room <= 0}
            onClick={() => onSetIds([...ids, ...missing.slice(0, Math.max(0, room)).map((e) => e.id)])}
          >
            {tc.examplesAll}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            data-testid="examples-remove-all"
            aria-label={tc.examplesNoneAria}
            disabled={!anyExample}
            onClick={() => onSetIds(ids.filter((id) => !EXAMPLE_PEOPLE.some((e) => e.id === id)))}
          >
            <X size={13} /> {tc.examplesNone}
          </button>
        </div>
        {EXAMPLE_PEOPLE.map((e) => (
          <label key={e.id} className="check-row">
            <input type="checkbox" checked={ids.includes(e.id)} disabled={!ids.includes(e.id) && full} onChange={() => onToggle(e.id)} />
            <span>{exampleAlias(e, locale)}</span>
          </label>
        ))}
      </details>
      <details className="examples-select" data-testid="compare-refmen" open={REFERENCE_MEN.some((r) => ids.includes(r.id))}>
        <summary className="small">{referenceMenTexts(locale).group}</summary>
        {REFERENCE_MEN.map((r) => (
          <label key={r.id} className="check-row">
            <input type="checkbox" checked={ids.includes(r.id)} disabled={!ids.includes(r.id) && full} onChange={() => onToggle(r.id)} />
            <span>{exampleAlias(r, locale)}</span>
          </label>
        ))}
        <p className="small muted">{referenceMenTexts(locale).note}</p>
      </details>
      <details className="examples-select" data-testid="compare-bodyrefs" open={BODY_REFERENCES.some((r) => ids.includes(r.id))}>
        <summary className="small">{bodyRefTexts(locale).group}</summary>
        {BODY_REFERENCES.map((r) => (
          <label key={r.id} className="check-row">
            <input type="checkbox" checked={ids.includes(r.id)} disabled={!ids.includes(r.id) && full} onChange={() => onToggle(r.id)} />
            <span>{bodyRefAlias(r, locale)}</span>
          </label>
        ))}
        <p className="small muted">{bodyRefTexts(locale).note}</p>
      </details>
      {full && <p className="small muted">{tc.full(MAX_COMPARE)}</p>}
    </div>
  );
}
