'use client';
/** Allgemeines Zahlenfeld mit Regler (Winkel, Verhältnisse, kg, %). */
import { useId, useState } from 'react';
import type { ValidationIssue } from '@/domain/measurement/validation';
import { parseDecimal } from '@/domain/units';
import { useLocale, useT } from '@/i18n';
import { InfoTip } from './InfoTip';
import { IssueMessages } from './IssueList';

export interface NumberFieldProps {
  label: string;
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  min: number;
  max: number;
  step: number;
  unit?: string;
  decimals?: number;
  optional?: boolean;
  help?: string;
  issues?: ValidationIssue[];
  slider?: boolean;
  disabled?: boolean;
}

export function NumberField({ label, value, onChange, min, max, step, unit, decimals = 1, optional, help, issues = [], slider = true, disabled }: NumberFieldProps) {
  const id = useId();
  const t = useT();
  const sep = useLocale() === 'en' ? '.' : ',';
  const fmt = (v: number) => String(Number(v.toFixed(decimals))).replace('.', sep);
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const display = focused ? text : value === undefined ? '' : fmt(value);
  const sv = value ?? min;
  const fill = Math.max(0, Math.min(100, ((sv - min) / (max - min)) * 100));
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
        {help && <InfoTip text={help} label={label} />}
      </label>
      <div className="field-row">
        {slider && (
          <input
            type="range"
            aria-label={t.common.sliderFor(label)}
            min={min}
            max={max}
            step={step}
            disabled={disabled}
            value={Math.min(max, Math.max(min, sv))}
            style={{ ['--fill' as string]: `${fill}%` }}
            onChange={(e) => onChange(Number(e.target.value))}
          />
        )}
        <div className="input-unit" style={slider ? undefined : { width: '100%' }}>
          <input
            id={id}
            className="input"
            inputMode="decimal"
            autoComplete="off"
            disabled={disabled}
            value={display}
            placeholder={optional ? '–' : ''}
            aria-invalid={!!err || issues.some((i) => i.severity === 'error')}
            onFocus={() => {
              setText(value === undefined ? '' : fmt(value));
              setFocused(true);
            }}
            onBlur={() => {
              setFocused(false);
              setErr(null);
            }}
            onChange={(e) => {
              const txt = e.target.value;
              setText(txt);
              if (txt.trim() === '') {
                if (optional) {
                  setErr(null);
                  onChange(undefined);
                } else setErr(t.common.requiredShort);
                return;
              }
              const n = parseDecimal(txt);
              if (n === null) return setErr(t.common.invalidNumberShort);
              setErr(null);
              onChange(n);
            }}
          />
          {unit && <span className="unit">{unit}</span>}
        </div>
      </div>
      {err && <p className="field-msg error" role="alert">{err}</p>}
      <IssueMessages issues={issues} />
    </div>
  );
}
