'use client';
/**
 * Ganzkörper-Vergleich, Seitenleiste: Schuhe/Podest je Person (aufklappbare Zeile in der Personenliste),
 * „Auf Augenhöhe bringen“ für zwei Personen und die Auswahl der Raum-Referenzen.
 */
import { Footprints } from 'lucide-react';
import { useState } from 'react';
import { roomReferences, type RoomRefId } from '@/domain/comparison/roomReferences';
import {
  eyeLevelPodiums,
  FOOTWEAR_KINDS,
  FOOTWEAR_PRESET_MM,
  footwearMm,
  formatStandAdd,
  podiumMm,
  MAX_FOOTWEAR_MM,
  MAX_PODIUM_MM,
  PODIUM_KINDS,
  STEP_MM,
  standOffsetMm,
  type EyeLevelInput,
  type EyeLevelResult,
  type FootwearKind,
  type PersonStand,
  type PodiumKind,
} from '@/domain/comparison/stand';
import { DISPLAY_DECIMALS, formatLength, fromMm, LENGTH_UNIT_LABEL, parseDecimal, toMm, type LengthUnit } from '@/domain/units';
import { useLocale, useT } from '@/i18n';

/** Eingabe einer Höhe in der Anzeige-Einheit (gespeichert in mm, auf 0 … max begrenzt). */
function MmInput({ mm, max, unit, label, testId, onCommit }: { mm: number; max: number; unit: LengthUnit; label: string; testId: string; onCommit: (mm: number) => void }) {
  const sep = useLocale() === 'en' ? '.' : ',';
  const fmt = (v: number) => String(Number(fromMm(v, unit).toFixed(DISPLAY_DECIMALS[unit] + 1))).replace('.', sep);
  const [text, setText] = useState<string | null>(null);
  return (
    <span className="input-unit stand-mm">
      <input
        className="input"
        inputMode="decimal"
        autoComplete="off"
        aria-label={label}
        data-testid={testId}
        value={text ?? fmt(mm)}
        onFocus={() => setText(fmt(mm))}
        onBlur={() => setText(null)}
        onChange={(e) => {
          setText(e.target.value);
          const n = parseDecimal(e.target.value);
          if (n !== null && n >= 0) onCommit(Math.min(max, toMm(n, unit)));
        }}
      />
      <span className="unit">{LENGTH_UNIT_LABEL[unit]}</span>
    </span>
  );
}

/** Aufklapp-Knopf in der Personenzeile: Fußspuren-Symbol, mit Zuschlag „+11 cm“ sobald angehoben. */
export function StandToggle({ id, alias, stand, unit, open, onToggle }: { id: string; alias: string; stand: PersonStand; unit: LengthUnit; open: boolean; onToggle: () => void }) {
  const tc = useT().compare;
  const add = standOffsetMm(stand);
  return (
    <button
      type="button"
      className={`btn btn-ghost btn-xs stand-toggle${add > 0 ? ' active' : ''}`}
      aria-expanded={open}
      {...(open ? { 'aria-controls': `stand-panel-${id}` } : {})}
      aria-label={tc.standToggle(alias)}
      title={tc.standToggle(alias)}
      data-testid={`stand-toggle-${id}`}
      onClick={onToggle}
    >
      <Footprints size={13} aria-hidden />
      {add > 0 && <span className="stand-add">+{formatStandAdd(add, unit)}</span>}
    </button>
  );
}

/** Schuhe und Podest einer Person (Auswahl, bei „Eigene Höhe“ mit Eingabefeld). */
export function StandPanel({ id, alias, stand, unit, onChange }: { id: string; alias: string; stand: PersonStand; unit: LengthUnit; onChange: (patch: Partial<PersonStand>) => void }) {
  const tc = useT().compare;
  const fwLabel = (k: FootwearKind) => (k === 'custom' || k === 'barefoot' ? tc.footwearOptions[k] : `${tc.footwearOptions[k]} (+${formatStandAdd(FOOTWEAR_PRESET_MM[k], unit)})`);
  const pdLabel = (k: PodiumKind) => (k === 'step' ? `${tc.podiumOptions.step} (${formatStandAdd(STEP_MM, unit)})` : tc.podiumOptions[k]);
  return (
    <div className="person-stand" id={`stand-panel-${id}`}>
      <label className="stand-row">
        <span>{tc.footwear}</span>
        <select
          className="select input"
          data-testid={`stand-${id}`}
          value={stand.footwear}
          onChange={(e) => {
            const footwear = e.target.value as FootwearKind;
            // „Eigene Höhe“ beginnt mit der bisherigen Höhe (z. B. 30 mm vom Sneaker)
            onChange(footwear === 'custom' && stand.footwearCustomMm === undefined ? { footwear, footwearCustomMm: footwearMm(stand) } : { footwear });
          }}
        >
          {FOOTWEAR_KINDS.map((k) => (
            <option key={k} value={k}>
              {fwLabel(k)}
            </option>
          ))}
        </select>
      </label>
      {stand.footwear === 'custom' && (
        <MmInput
          mm={footwearMm(stand)}
          max={MAX_FOOTWEAR_MM}
          unit={unit}
          label={tc.customFootwear(alias)}
          testId={`footwear-mm-${id}`}
          onCommit={(mm) => onChange({ footwearCustomMm: mm })}
        />
      )}
      <label className="stand-row">
        <span>{tc.podium}</span>
        <select
          className="select input"
          data-testid={`podium-${id}`}
          value={stand.podium}
          onChange={(e) => {
            const podium = e.target.value as PodiumKind;
            onChange(podium === 'custom' && stand.podiumCustomMm === undefined ? { podium, podiumCustomMm: podiumMm(stand) } : { podium });
          }}
        >
          {PODIUM_KINDS.map((k) => (
            <option key={k} value={k}>
              {pdLabel(k)}
            </option>
          ))}
        </select>
      </label>
      {stand.podium === 'custom' && (
        <MmInput
          mm={stand.podiumCustomMm ?? 0}
          max={MAX_PODIUM_MM}
          unit={unit}
          label={tc.customPodium(alias)}
          testId={`podium-mm-${id}`}
          onCommit={(mm) => onChange({ podiumCustomMm: mm })}
        />
      )}
    </div>
  );
}

export interface EyePerson extends EyeLevelInput {
  alias: string;
}

/** „Auf Augenhöhe bringen“ für zwei Personen, mit aktueller Augenhöhe beider und dem gesetzten Podest. */
export function EyeLevelControl({ pair, unit, onApply }: { pair: [EyePerson, EyePerson] | null; unit: LengthUnit; onApply: (r: EyeLevelResult) => void }) {
  const tc = useT().compare;
  const [last, setLast] = useState<{ key: string; result: EyeLevelResult } | null>(null);
  if (!pair) return null;
  const [a, b] = pair;
  const key = `${a.id}|${b.id}`;
  const ea = a.eyeMm + standOffsetMm(a.stand);
  const eb = b.eyeMm + standOffsetMm(b.stand);
  // Ergebnis nur zeigen, solange es noch gilt (gleiche Personen, Augen weiterhin gleich hoch)
  const shown = last && last.key === key && Math.abs(ea - eb) < 1 ? last.result : null;
  const lower = shown?.lowerId ? (shown.lowerId === a.id ? a : b) : null;
  return (
    <div className="field eye-level">
      <button
        type="button"
        className="btn btn-sm"
        data-testid="eye-level-btn"
        onClick={() => {
          const r = eyeLevelPodiums(a, b);
          setLast({ key, result: r });
          onApply(r);
        }}
      >
        {tc.eyeLevel}
      </button>
      <span className="small muted">{tc.eyeLevelHint}</span>
      <span className="small" data-testid="eye-level-now">
        {tc.eyeLevelNow(a.alias, formatLength(ea, unit), b.alias, formatLength(eb, unit))}
      </span>
      {shown && (
        <span className="small" data-testid="eye-level-result">
          {lower ? tc.eyeLevelResult(lower.alias, formatLength(shown.podiumMm, unit), formatLength(shown.eyeMm, unit)) : tc.eyeLevelSame(formatLength(shown.eyeMm, unit))}
        </span>
      )}
      {last && last.key === key && !last.result.matched && <span className="small muted">{tc.eyeLevelLimit(formatLength(MAX_PODIUM_MM, unit))}</span>}
    </div>
  );
}

/** Auswahl der Raum-Referenzen (Name, Bezugshöhe; Quelle als Tooltip und aufklappbar). */
export function RoomRefPicker({ selected, onChange, unit }: { selected: readonly RoomRefId[]; onChange: (ids: RoomRefId[]) => void; unit: LengthUnit }) {
  const tc = useT().compare;
  const list = roomReferences(useLocale());
  const toggle = (id: RoomRefId) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  const chosen = list.filter((r) => selected.includes(r.id));
  return (
    <fieldset className="field room-refs" data-testid="room-refs">
      <legend className="field-label">{tc.roomRefs}</legend>
      <div className="room-ref-list">
        {list.map((r) => (
          <label key={r.id} className="check-row" title={r.source}>
            <input type="checkbox" data-testid={`room-ref-${r.id}`} checked={selected.includes(r.id)} onChange={() => toggle(r.id)} />
            <span>
              {r.label} <span className="faint">· {formatLength(r.heightMm, unit)}</span>
            </span>
          </label>
        ))}
      </div>
      <span className="small muted">{tc.roomRefsHint}</span>
      {chosen.length > 0 && (
        <details className="room-ref-sources">
          <summary className="small">{tc.roomRefSources}</summary>
          <ul>
            {chosen.map((r) => (
              <li key={r.id} className="small muted">
                <strong>{r.label}</strong> ({r.basis}): {r.source}
              </li>
            ))}
          </ul>
        </details>
      )}
    </fieldset>
  );
}
