'use client';
/** Auswahl und Darstellung für den Vergleich (nur Profil-/Beispiel-IDs und Ansichtsoptionen, keine Messwerte). */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { PersonArrangement } from '@/domain/comparison/arrangement';
import type { HandId } from '@/domain/comparison/hands';

export type CompareScene = 'models' | 'people';
export type ModelArrangement = 'sideBySide' | 'overlay' | 'tipToTip' | 'upright' | 'blend' | 'sections';
/** Angezeigter Zustand: wie gespeichert oder umgeschaltet (nur mit eingegebenen Maßen des anderen Zustands). */
export type StateView = 'stored' | 'erect' | 'flaccid';

export interface CompareSelectionState {
  ids: string[];
  /** Aktuellen Studio-Entwurf in den Vergleich aufnehmen. */
  includeDraft: boolean;
  scene: CompareScene;
  modelArrangement: ModelArrangement;
  peopleArrangement: PersonArrangement;
  /** Zweite Person für Paarvergleiche (sonst die erste nach der Basis). */
  partnerId: string | null;
  hands: HandId | 'off';
  stateView: StateView;
  /** Zustand je Modell (überschreibt die Gesamteinstellung). */
  stateOverrides: Record<string, 'erect' | 'flaccid'>;
  /** Maßband an den Modellen. */
  tape: boolean;
  setStateFor: (id: string, state: 'erect' | 'flaccid') => void;
  set: (ids: string[]) => void;
  toggle: (id: string) => void;
  setIncludeDraft: (v: boolean) => void;
  setView: (v: Partial<Pick<CompareSelectionState, 'scene' | 'modelArrangement' | 'peopleArrangement' | 'partnerId' | 'hands' | 'stateView' | 'stateOverrides' | 'tape'>>) => void;
}

export const useCompareSelection = create<CompareSelectionState>()(
  persist(
    (set, get) => ({
      ids: [],
      includeDraft: true,
      scene: 'models',
      modelArrangement: 'sideBySide',
      peopleArrangement: 'sideBySide',
      partnerId: null,
      hands: 'off',
      stateView: 'stored',
      stateOverrides: {},
      tape: false,
      setStateFor: (id, state) => set({ stateOverrides: { ...get().stateOverrides, [id]: state } }),
      set: (ids) => set({ ids: ids.slice(0, 8) }),
      toggle: (id) => {
        const ids = get().ids;
        set({ ids: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id].slice(0, 8) });
      },
      setIncludeDraft: (includeDraft) => set({ includeDraft }),
      setView: (v) => set(v),
    }),
    { name: 'visu-compare-selection', version: 1, storage: createJSONStorage(() => localStorage) },
  ),
);
