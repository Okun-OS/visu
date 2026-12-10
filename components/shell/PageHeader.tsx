'use client';
import { Languages, Moon, Sun } from 'lucide-react';
import type { ReactNode } from 'react';
import { LOCALES, type Locale } from '@/domain/i18n/locale';
import { useLocale, useT } from '@/i18n';
import { useSettings } from '@/state/settings';
import { Segmented } from '@/components/ui/Segmented';
import { AccountControls } from '@/components/account/AccountControls';

export function UnitToggle() {
  const unitSystem = useSettings((s) => s.unitSystem);
  const set = useSettings((s) => s.setUnitSystem);
  const t = useT();
  return (
    <Segmented
      label={t.shell.unitSystem}
      value={unitSystem}
      onChange={set}
      options={[
        { value: 'metric', label: 'cm' },
        { value: 'imperial', label: 'inch' },
      ]}
    />
  );
}

/** Sprachauswahl (Deutsch, Englisch, Französisch). */
export function LanguageSelect() {
  const language = useLocale();
  const setLanguage = useSettings((s) => s.setLanguage);
  const t = useT();
  return (
    <label className="lang-select" title={t.shell.language}>
      <Languages size={15} aria-hidden />
      <span className="sr-only">{t.shell.language}</span>
      <select value={language} onChange={(e) => setLanguage(e.target.value as Locale)} data-testid="language-select">
        {LOCALES.map((l) => (
          <option key={l.id} value={l.id}>
            {l.short} · {l.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function ThemeToggle() {
  const theme = useSettings((s) => s.theme);
  const setTheme = useSettings((s) => s.setTheme);
  const t = useT();
  const isLight = theme === 'light' || (theme === 'system' && typeof window !== 'undefined' && matchMedia('(prefers-color-scheme: light)').matches);
  return (
    <button
      type="button"
      className="btn btn-ghost btn-icon"
      aria-label={isLight ? t.shell.themeDark : t.shell.themeLight}
      title={isLight ? t.shell.themeDark : t.shell.themeLight}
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
        <span className="hide-mobile">
          <LanguageSelect />
        </span>
        <ThemeToggle />
        <AccountControls />
      </div>
    </header>
  );
}
