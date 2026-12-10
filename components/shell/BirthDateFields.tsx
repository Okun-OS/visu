'use client';
import { useId } from 'react';
import { parseBirthDate, type BirthDateResult } from '@/domain/age/declaration';
import { useT } from '@/i18n';

export interface BirthDateValue {
  day: string;
  month: string;
  year: string;
}

export const EMPTY_BIRTH_DATE: BirthDateValue = { day: '', month: '', year: '' };

/** Ergebnis der Prüfung (Fehler nur anzeigen, wenn alle drei Felder etwas enthalten). */
export function checkBirthDate(v: BirthDateValue): BirthDateResult {
  return parseBirthDate(v.day, v.month, v.year);
}

/**
 * Geburtsdatum als drei beschriftete Zahlenfelder (Tag, Monat, Jahr) – eindeutig in jeder Sprache und auf jedem Gerät,
 * anders als `<input type="date">`. Fehlermeldungen erscheinen erst, wenn alle Felder ausgefüllt sind.
 */
export function BirthDateFields({
  value,
  onChange,
  testIdPrefix,
  hint,
}: {
  value: BirthDateValue;
  onChange: (v: BirthDateValue) => void;
  testIdPrefix: string;
  hint?: string;
}) {
  const t = useT();
  const tg = t.ageGate;
  const id = useId();
  const filled = value.day.trim() !== '' && value.month.trim() !== '' && value.year.trim() !== '';
  const result = checkBirthDate(value);
  const error = filled && !result.ok ? tg.errors[result.error] : null;
  const field = (key: keyof BirthDateValue, label: string, placeholder: string, maxLength: number, width: string) => (
    <div className="field" style={{ width, gap: 4 }}>
      <label className="field-label small" htmlFor={`${id}-${key}`}>
        {label}
      </label>
      <input
        id={`${id}-${key}`}
        className="input"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete={key === 'day' ? 'bday-day' : key === 'month' ? 'bday-month' : 'bday-year'}
        placeholder={placeholder}
        maxLength={maxLength}
        value={value[key]}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        onChange={(e) => onChange({ ...value, [key]: e.target.value.replace(/[^0-9]/g, '') })}
        data-testid={`${testIdPrefix}-${key}`}
      />
    </div>
  );
  return (
    <fieldset className="birth-date" style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
      <legend className="field-label">{tg.birthLegend}</legend>
      <div className="row" style={{ gap: 8, flexWrap: 'nowrap', alignItems: 'flex-end' }}>
        {field('day', tg.day, tg.dayPlaceholder, 2, '4.5rem')}
        {field('month', tg.month, tg.monthPlaceholder, 2, '4.5rem')}
        {field('year', tg.year, tg.yearPlaceholder, 4, '6rem')}
      </div>
      {error ? (
        <p id={`${id}-error`} className="field-msg warning small" style={{ margin: '6px 0 0' }} role="alert" data-testid={`${testIdPrefix}-error`}>
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="small faint" style={{ margin: '6px 0 0' }}>
            {hint}
          </p>
        )
      )}
    </fieldset>
  );
}
