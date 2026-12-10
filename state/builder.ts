'use client';
/**
 * Entwurf von „Modell bauen“ (kostenlos, ohne Konto): nur Penisparameter, lokal im Browser (localStorage
 * `visu-builder-draft`), getrennt vom Studio-Editor. Undo/Redo nur im Arbeitsspeicher.
 *
 * `changed` merkt sich, ob am Entwurf etwas geändert wurde (für den Hinweis „Gefällt dir dein Modell?“ und das Angebot
 * „Mein Modell übernehmen“ nach der Registrierung).
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { defaultContent, PRESETS } from '@/domain/measurement/defaults';
import type { ProfileContent } from '@/domain/measurement/schema';

const HISTORY_LIMIT = 50;
const COALESCE_MS = 700;
const MEASUREMENT_KEYS = /^(measurements|measurementProtocol)/;

export const BUILDER_STORAGE_KEY = 'visu-builder-draft';

export interface BuilderState {
  content: ProfileContent;
  changed: boolean;
  /** Hinweis nach der ersten Änderung ausgeblendet. */
  ctaDismissed: boolean;
  past: ProfileContent[];
  future: ProfileContent[];
  lastKey: string | null;
  lastAt: number;
  update: (mutator: (c: ProfileContent) => void, key?: string) => void;
  applyPreset: (presetId: string) => void;
  undo: () => void;
  redo: () => void;
  reset: () => void;
  dismissCta: () => void;
}

export const useBuilder = create<BuilderState>()(
  persist(
    (set, get) => {
      const commit = (next: ProfileContent, key: string | null) => {
        const s = get();
        const now = Date.now();
        const coalesce = key !== null && key === s.lastKey && now - s.lastAt < COALESCE_MS;
        set({
          content: next,
          changed: true,
          past: coalesce ? s.past : [...s.past, s.content].slice(-HISTORY_LIMIT),
          future: [],
          lastKey: key,
          lastAt: now,
        });
      };
      return {
        content: defaultContent(),
        changed: false,
        ctaDismissed: false,
        past: [],
        future: [],
        lastKey: null,
        lastAt: 0,
        update: (mutator, key) => {
          const next = structuredClone(get().content);
          mutator(next);
          // Wie im Studio: geänderte Referenzwerte sind nicht mehr die der Quelle
          if (key && MEASUREMENT_KEYS.test(key) && next.provenance === 'reference') next.provenance = 'synthetic';
          commit(next, key ?? null);
        },
        applyPreset: (presetId) => {
          const preset = PRESETS.find((p) => p.id === presetId);
          if (preset) commit(preset.apply(get().content), null);
        },
        undo: () => {
          const { past, future, content } = get();
          const prev = past[past.length - 1];
          if (!prev) return;
          set({ content: prev, past: past.slice(0, -1), future: [content, ...future], lastKey: null });
        },
        redo: () => {
          const { past, future, content } = get();
          const next = future[0];
          if (!next) return;
          set({ content: next, past: [...past, content], future: future.slice(1), lastKey: null });
        },
        reset: () => set({ content: defaultContent(), changed: false, past: [], future: [], lastKey: null }),
        dismissCta: () => set({ ctaDismissed: true }),
      };
    },
    {
      name: BUILDER_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: ({ content, changed, ctaDismissed }) => ({ content, changed, ctaDismissed }),
    },
  ),
);
