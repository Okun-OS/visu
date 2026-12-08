'use client';
/**
 * Eingabe einer Länge mit Einheit: Regler + Zahlenfeld.
 * - Gespeichert wird immer in mm (ungerundet).
 * - Ungültige Eingaben werden angezeigt, aber nicht übernommen (keine stille Korrektur).
 */
import { useId, useState } from 'react';
import type { ValidationIssue } from '@/domain/measurement/validation';
import { DISPLAY_DECIMALS, fromMm, INPUT_STEP, LENGTH_UNIT_LABEL, parseDecimal, toMm, type LengthUnit } from '@/domain/units';
import { InfoTip } from './InfoTip';
import { IssueMessages } from './IssueList';

export interface LengthFieldProps {
  label: string;
  valueMm: number | undefined;
  onChange: (mm: number | undefined) => void;
  unit: LengthUnit;
  sliderMinMm: number;
  sliderMaxMm: number;
  optional?: boolean;
  help?: string;
  issues?: ValidationIssue[];
  assumed?: number;
  testId?: string;
}

const fmtInput = (mm: number, unit: LengthUnit) => {
  const v = fromMm(mm, unit);
  const d = DISPLAY_DECIMALS[unit] + 1;
  return String(Number(v.toFixed(d))).replace('.', ',');
};

export function LengthField({ label, valueMm, onChange, unit, sliderMinMm, sliderMaxMm, optional, help, issues = [], assumed, testId }: LengthFieldProps) {
  const id = useId();
  // Während der Eingabe zeigt das Feld den lokalen Text; sonst den formatierten gespeicherten Wert.
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const display = focused ? text : valueMm === undefined ? '' : fmtInput(valueMm, unit);

  const min = fromMm(sliderMinMm, unit);
  const max = fromMm(sliderMaxMm, unit);
  const sliderValue = valueMm === undefined ? (assumed !== undefined ? fromMm(assumed, unit) : min) : fromMm(valueMm, unit);
  const fill = Math.max(0, Math.min(100, ((sliderValue - min) / (max - min)) * 100));
  const hasError = !!parseError || issues.some((i) => i.severity === 'error');

  return (
    <div className="field" data-testid={testId}>
      <label className="field-label" htmlFor={id}>
        {label}
        {help && <InfoTip text={help} label={label} />}
        {valueMm === undefined && assumed !== undefined && (
          <span className="badge warning tag" title="Wert nicht angegeben – Modellannahme">
            Annahme
          </span>
        )}
      </label>
      <div className="field-row">
        <input
          type="range"
          aria-label={`${label} (Regler)`}
          min={min}
          max={max}
          step={INPUT_STEP[unit]}
          value={Math.min(max, Math.max(min, sliderValue))}
          style={{ ['--fill' as string]: `${fill}%` }}
          onChange={(e) => onChange(toMm(Number(e.target.value), unit))}
        />
        <div className="input-unit">
          <input
            id={id}
            className="input"
            inputMode="decimal"
            autoComplete="off"
            value={display}
            placeholder={assumed !== undefined ? fmtInput(assumed, unit) : optional ? '–' : ''}
            aria-invalid={hasError}
            onFocus={() => {
              setText(valueMm === undefined ? '' : fmtInput(valueMm, unit));
              setFocused(true);
            }}
            onBlur={() => {
              setFocused(false);
              setParseError(null);
            }}
            onChange={(e) => {
              const t = e.target.value;
              setText(t);
              if (t.trim() === '') {
                if (optional) {
                  setParseError(null);
                  onChange(undefined);
                } else setParseError('Pflichtfeld – bitte einen Wert eingeben.');
                return;
              }
              const n = parseDecimal(t);
              if (n === null) {
                setParseError('Keine gültige Zahl (Beispiel: 13,5).');
                return;
              }
              setParseError(null);
              onChange(toMm(n, unit));
            }}
          />
          <span className="unit">{LENGTH_UNIT_LABEL[unit]}</span>
        </div>
      </div>
      {parseError && <p className="field-msg error" role="alert">{parseError}</p>}
      <IssueMessages issues={issues} />
    </div>
  );
}
