'use client';
import { useId } from 'react';
import { InfoTip } from './InfoTip';

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  help,
  disabled,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  help?: string;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
        {help && <InfoTip text={help} label={label} />}
      </label>
      <select id={id} className="select input" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}
