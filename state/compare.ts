'use client';
/** Auswahl für den Vergleich (nur Profil-IDs, keine Messwerte). */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export interface CompareSelectionState {
  ids: string[];
  /** Aktuellen Studio-Entwurf in den Vergleich aufnehmen. */
  includeDraft: boolean;
  set: (ids: string[]) => void;
  toggle: (id: string) => void;
  setIncludeDraft: (v: boolean) => void;
}

export const useCompareSelection = create<CompareSelectionState>()(
  persist(
    (set, get) => ({
      ids: [],
      includeDraft: true,
      set: (ids) => set({ ids: ids.slice(0, 8) }),
      toggle: (id) => {
        const ids = get().ids;
        set({ ids: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id].slice(0, 8) });
      },
      setIncludeDraft: (includeDraft) => set({ includeDraft }),
    }),
    { name: 'visu-compare-selection', version: 1, storage: createJSONStorage(() => localStorage) },
  ),
);
