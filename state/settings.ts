'use client';
/**
 * Nicht-sensible Einstellungen (Einheiten, Darstellung, Altersbestätigung).
 * Persistenz: localStorage – enthält keine Messwerte.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { UnitSystem } from '@/domain/units';
import { detectLocale, type Locale } from '@/domain/i18n/locale';

export type ThemePreference = 'system' | 'dark' | 'light';
export type DisplayMode = 'realistic' | 'medical';

export type GirthInput = 'circumference' | 'diameter';
/** Ansicht im Studio: ganze Person oder Penis-Detail. */
export type StudioView = 'body' | 'detail';
/** Eingabegruppen im Studio-Panel. */
export type StudioFilter = 'all' | 'body' | 'penis';

export interface SettingsState {
  language: Locale;
  unitSystem: UnitSystem;
  /** Breiteneingabe als Umfang oder (umfangsäquivalenter) Durchmesser. */
  girthInput: GirthInput;
  theme: ThemePreference;
  displayMode: DisplayMode;
  showGrid: boolean;
  showDimensions: boolean;
  showCenterline: boolean;
  /** Realistischer Körperausschnitt (Becken) im Studio. */
  showBodyContext: boolean;
  /** Hohe Qualität: Umgebungsverdeckung und Kantenglättung (rechenintensiver). */
  highQuality: boolean;
  /** Lizenziertes Vorlagenmodell verwenden, falls lokal vorhanden (ADR-0013). */
  useTemplateModel: boolean;
  studioView: StudioView;
  studioFilter: StudioFilter;
  ageConfirmedAt: string | null;
  setStudioView: (v: StudioView) => void;
  setStudioFilter: (f: StudioFilter) => void;
  setLanguage: (l: Locale) => void;
  setUnitSystem: (u: UnitSystem) => void;
  setGirthInput: (g: GirthInput) => void;
  setTheme: (t: ThemePreference) => void;
  setDisplayMode: (m: DisplayMode) => void;
  toggle: (key: 'showGrid' | 'showDimensions' | 'showCenterline' | 'showBodyContext' | 'highQuality' | 'useTemplateModel') => void;
  confirmAge: () => void;
  resetAll: () => void;
}

const DEFAULTS = {
  // Nur im Browser erkennen: Node stellt beim statischen Export ebenfalls `navigator` bereit (immer Englisch).
  language: (typeof window !== 'undefined' ? detectLocale(navigator.languages) : 'de') as Locale,
  unitSystem: 'metric' as UnitSystem,
  girthInput: 'circumference' as GirthInput,
  theme: 'system' as ThemePreference,
  displayMode: 'realistic' as DisplayMode,
  showGrid: true,
  showDimensions: true,
  showCenterline: false,
  showBodyContext: true,
  highQuality: true,
  useTemplateModel: true,
  studioView: 'detail' as StudioView,
  studioFilter: 'all' as StudioFilter,
  ageConfirmedAt: null as string | null,
};

export const SETTINGS_STORAGE_KEY = 'visu-settings';

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      ...DEFAULTS,
      setStudioView: (studioView) => set({ studioView }),
      setStudioFilter: (studioFilter) => set({ studioFilter }),
      setLanguage: (language) => set({ language }),
      setUnitSystem: (unitSystem) => set({ unitSystem }),
      setGirthInput: (girthInput) => set({ girthInput }),
      setTheme: (theme) => set({ theme }),
      setDisplayMode: (displayMode) => set({ displayMode }),
      toggle: (key) => set((s) => ({ [key]: !s[key] }) as Partial<SettingsState>),
      confirmAge: () => set({ ageConfirmedAt: new Date().toISOString() }),
      // Sprache bleibt beim Zurücksetzen erhalten (sonst wäre die Bestätigung unlesbar).
      resetAll: () => set((s) => ({ ...DEFAULTS, language: s.language })),
    }),
    {
      name: SETTINGS_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: ({ language, unitSystem, girthInput, theme, displayMode, showGrid, showDimensions, showCenterline, showBodyContext, highQuality, useTemplateModel, studioView, studioFilter, ageConfirmedAt }) => ({
        language,
        unitSystem,
        girthInput,
        theme,
        displayMode,
        showGrid,
        showDimensions,
        showCenterline,
        showBodyContext,
        highQuality,
        useTemplateModel,
        studioView,
        studioFilter,
        ageConfirmedAt,
      }),
    },
  ),
);
