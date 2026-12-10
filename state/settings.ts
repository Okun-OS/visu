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
  /**
   * Sprache ausdrücklich gewählt (Sprachauswahl). Im Kontomodus gilt bis dahin Englisch (Erlebnis vor der Registrierung,
   * auch nach der Anmeldung – die Sprache, in der man sich registriert hat); ohne Kontomodus die erkannte Sprache.
   */
  languageChosen: boolean;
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
  /** Selbst angegebenes Geburtsdatum (`JJJJ-MM-TT`), nur auf diesem Gerät; wird nicht synchronisiert und nicht übertragen. */
  birthDate: string | null;
  setStudioView: (v: StudioView) => void;
  setStudioFilter: (f: StudioFilter) => void;
  setLanguage: (l: Locale) => void;
  setUnitSystem: (u: UnitSystem) => void;
  setGirthInput: (g: GirthInput) => void;
  setTheme: (t: ThemePreference) => void;
  setDisplayMode: (m: DisplayMode) => void;
  toggle: (key: 'showGrid' | 'showDimensions' | 'showCenterline' | 'showBodyContext' | 'highQuality' | 'useTemplateModel') => void;
  /** Volljährigkeit versichert (mit Geburtsdatum aus der Altersabfrage). */
  confirmAge: (birthDate?: string) => void;
  resetAll: () => void;
}

const DEFAULTS = {
  // Nur im Browser erkennen: Node stellt beim statischen Export ebenfalls `navigator` bereit (immer Englisch).
  language: (typeof window !== 'undefined' ? detectLocale(navigator.languages) : 'de') as Locale,
  languageChosen: false,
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
  birthDate: null as string | null,
};

export const SETTINGS_STORAGE_KEY = 'visu-settings';

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      ...DEFAULTS,
      setStudioView: (studioView) => set({ studioView }),
      setStudioFilter: (studioFilter) => set({ studioFilter }),
      setLanguage: (language) => set({ language, languageChosen: true }),
      setUnitSystem: (unitSystem) => set({ unitSystem }),
      setGirthInput: (girthInput) => set({ girthInput }),
      setTheme: (theme) => set({ theme }),
      setDisplayMode: (displayMode) => set({ displayMode }),
      toggle: (key) => set((s) => ({ [key]: !s[key] }) as Partial<SettingsState>),
      confirmAge: (birthDate) => set({ ageConfirmedAt: new Date().toISOString(), ...(birthDate ? { birthDate } : {}) }),
      // Sprache bleibt beim Zurücksetzen erhalten (sonst wäre die Bestätigung unlesbar).
      resetAll: () => set((s) => ({ ...DEFAULTS, language: s.language, languageChosen: s.languageChosen })),
    }),
    {
      name: SETTINGS_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: ({ language, languageChosen, unitSystem, girthInput, theme, displayMode, showGrid, showDimensions, showCenterline, showBodyContext, highQuality, useTemplateModel, studioView, studioFilter, ageConfirmedAt, birthDate }) => ({
        language,
        languageChosen,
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
        birthDate,
      }),
    },
  ),
);
