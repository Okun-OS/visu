'use client';
/**
 * Einstellungen der Karte „Vergleich in Worten“: Tonfall und Sichtbarkeit.
 * Persistenz: localStorage (`visu-commentary`) – enthält keine Messwerte.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { CommentaryTone } from '@/domain/comparison/commentary';

export interface CommentaryState {
  tone: CommentaryTone;
  /** Sätze ausgeklappt. */
  visible: boolean;
  setTone: (tone: CommentaryTone) => void;
  setVisible: (visible: boolean) => void;
  toggleVisible: () => void;
}

export const COMMENTARY_STORAGE_KEY = 'visu-commentary';

export const useCommentary = create<CommentaryState>()(
  persist(
    (set) => ({
      tone: 'playful',
      visible: true,
      setTone: (tone) => set({ tone }),
      setVisible: (visible) => set({ visible }),
      toggleVisible: () => set((s) => ({ visible: !s.visible })),
    }),
    {
      name: COMMENTARY_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: ({ tone, visible }) => ({ tone, visible }),
    },
  ),
);
