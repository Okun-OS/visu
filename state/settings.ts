'use client';
/**
 * Nicht-sensible Einstellungen (Einheiten, Darstellung, Altersbestätigung).
 * Persistenz: localStorage – enthält keine Messwerte.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { UnitSystem } from '@/domain/units';

export type ThemePreference = 'system' | 'dark' | 'light';
export type DisplayMode = 'realistic' | 'medical';

export interface SettingsState {
  unitSystem: UnitSystem;
  theme: ThemePreference;
  displayMode: DisplayMode;
  showGrid: boolean;
  showDimensions: boolean;
  showCenterline: boolean;
  /** Realistischer Körperausschnitt (Becken) im Studio. */
  showBodyContext: boolean;
  /** Hohe Qualität: Umgebungsverdeckung und Kantenglättung (rechenintensiver). */
  highQuality: boolean;
  ageConfirmedAt: string | null;
  setUnitSystem: (u: UnitSystem) => void;
  setTheme: (t: ThemePreference) => void;
  setDisplayMode: (m: DisplayMode) => void;
  toggle: (key: 'showGrid' | 'showDimensions' | 'showCenterline' | 'showBodyContext' | 'highQuality') => void;
  confirmAge: () => void;
  resetAll: () => void;
}

const DEFAULTS = {
  unitSystem: 'metric' as UnitSystem,
  theme: 'system' as ThemePreference,
  displayMode: 'realistic' as DisplayMode,
  showGrid: true,
  showDimensions: true,
  showCenterline: false,
  showBodyContext: true,
  highQuality: true,
  ageConfirmedAt: null as string | null,
};

export const SETTINGS_STORAGE_KEY = 'visu-settings';

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      ...DEFAULTS,
      setUnitSystem: (unitSystem) => set({ unitSystem }),
      setTheme: (theme) => set({ theme }),
      setDisplayMode: (displayMode) => set({ displayMode }),
      toggle: (key) => set((s) => ({ [key]: !s[key] }) as Partial<SettingsState>),
      confirmAge: () => set({ ageConfirmedAt: new Date().toISOString() }),
      resetAll: () => set({ ...DEFAULTS }),
    }),
    {
      name: SETTINGS_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: ({ unitSystem, theme, displayMode, showGrid, showDimensions, showCenterline, showBodyContext, highQuality, ageConfirmedAt }) => ({
        unitSystem,
        theme,
        displayMode,
        showGrid,
        showDimensions,
        showCenterline,
        showBodyContext,
        highQuality,
        ageConfirmedAt,
      }),
    },
  ),
);
