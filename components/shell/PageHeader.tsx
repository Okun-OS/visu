'use client';
import { Moon, Sun } from 'lucide-react';
import type { ReactNode } from 'react';
import { useSettings } from '@/state/settings';
import { Segmented } from '@/components/ui/Segmented';

export function UnitToggle() {
  const unitSystem = useSettings((s) => s.unitSystem);
  const set = useSettings((s) => s.setUnitSystem);
  return (
    <Segmented
      label="Einheitensystem"
      value={unitSystem}
      onChange={set}
      options={[
        { value: 'metric', label: 'cm' },
        { value: 'imperial', label: 'inch' },
      ]}
    />
  );
}

export function ThemeToggle() {
  const theme = useSettings((s) => s.theme);
  const setTheme = useSettings((s) => s.setTheme);
  const isLight = theme === 'light' || (theme === 'system' && typeof window !== 'undefined' && matchMedia('(prefers-color-scheme: light)').matches);
  return (
    <button
      type="button"
      className="btn btn-ghost btn-icon"
      aria-label={isLight ? 'Dunkles Farbschema' : 'Helles Farbschema'}
      title={isLight ? 'Dunkles Farbschema' : 'Helles Farbschema'}
      onClick={() => setTheme(isLight ? 'dark' : 'light')}
    >
      {isLight ? <Moon size={17} /> : <Sun size={17} />}
    </button>
  );
}

export function PageHeader({ title, subtitle, children }: { title: ReactNode; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <header className="topbar">
      <div className="topbar-title">
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      <div className="topbar-actions">
        {children}
        <UnitToggle />
        <ThemeToggle />
      </div>
    </header>
  );
}
