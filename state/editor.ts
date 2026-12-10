'use client';
/**
 * Editor-Zustand des Studios mit Undo/Redo.
 *
 * - Änderungen erfolgen über `update(mutator, key)`. Aufeinanderfolgende Änderungen mit gleichem
 *   `key` innerhalb von 700 ms werden zu einem Verlaufsschritt zusammengefasst (Reglerbewegung).
 * - Wird an einem Referenzprofil ein Messwert oder das Protokoll geändert, wechselt die Herkunft
 *   sichtbar zu „synthetisch“, da die Werte nicht mehr der Quelle entsprechen.
 * - Der Entwurf wird lokal (localStorage) gesichert, damit ein Neuladen nichts verliert.
 * - Nachweise einzelner Werte (`content.verifications`) bleiben bei Änderungen erhalten; passt der Wert nicht mehr,
 *   gilt der Nachweis als veraltet (`domain/verification/evidence.ts`) und wird beim Speichern entfernt.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { defaultContent, PRESETS } from '@/domain/measurement/defaults';
import type { Profile, ProfileContent } from '@/domain/measurement/schema';
import { randomSyntheticContent } from '@/domain/statistics/synthetic';

const HISTORY_LIMIT = 100;
const COALESCE_MS = 700;

export interface EditorState {
  profileId: string | null;
  alias: string;
  content: ProfileContent;
  /** Stand beim Laden/Speichern – für „ungespeicherte Änderungen“. */
  savedSnapshot: string | null;
  past: ProfileContent[];
  future: ProfileContent[];
  lastKey: string | null;
  lastAt: number;
  update: (mutator: (c: ProfileContent) => void, key?: string) => void;
  undo: () => void;
  redo: () => void;
  reset: () => void;
  newDraft: () => void;
  /** Neuer, ungespeicherter Entwurf mit vorgegebenem Inhalt (z. B. Referenzvorlage). */
  startDraft: (content: ProfileContent, alias: string) => void;
  load: (p: Profile) => void;
  markSaved: (p: Profile) => void;
  setAlias: (alias: string) => void;
  applyPreset: (presetId: string) => void;
  randomize: (seed: number) => void;
}

const MEASUREMENT_KEYS = /^(measurements|measurementProtocol)/;

export const EDITOR_STORAGE_KEY = 'visu-editor-draft';

export const useEditor = create<EditorState>()(
  persist(
    (set, get) => {
      const commit = (next: ProfileContent, key: string | null) => {
        const s = get();
        const now = Date.now();
        const coalesce = key !== null && key === s.lastKey && now - s.lastAt < COALESCE_MS;
        set({
          content: next,
          past: coalesce ? s.past : [...s.past, s.content].slice(-HISTORY_LIMIT),
          future: [],
          lastKey: key,
          lastAt: now,
        });
      };
      return {
        profileId: null,
        alias: '',
        content: defaultContent(),
        savedSnapshot: null,
        past: [],
        future: [],
        lastKey: null,
        lastAt: 0,
        update: (mutator, key) => {
          const next = structuredClone(get().content);
          mutator(next);
          if (key && MEASUREMENT_KEYS.test(key) && next.provenance === 'reference') next.provenance = 'synthetic';
          commit(next, key ?? null);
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
        reset: () => {
          commit(defaultContent(), null);
        },
        newDraft: () =>
          set({
            profileId: null,
            alias: '',
            content: defaultContent(),
            savedSnapshot: null,
            past: [],
            future: [],
            lastKey: null,
          }),
        startDraft: (content, alias) =>
          set({
            profileId: null,
            alias,
            content: structuredClone(content),
            savedSnapshot: null,
            past: [],
            future: [],
            lastKey: null,
          }),
        load: (p) => {
          const content: ProfileContent = {
            measurements: structuredClone(p.measurements),
            shape: structuredClone(p.shape),
            measurementProtocol: structuredClone(p.measurementProtocol),
            bodyParameters: structuredClone(p.bodyParameters),
            appearance: structuredClone(p.appearance),
            provenance: p.provenance,
            // Nachweise einzelner Werte (foto-gemessen/verifiziert); veraltete zeigt das Studio als solche an
            ...(p.verifications ? { verifications: structuredClone(p.verifications) } : {}),
          };
          set({
            profileId: p.id,
            alias: p.alias,
            content,
            savedSnapshot: JSON.stringify(content),
            past: [],
            future: [],
            lastKey: null,
          });
        },
        markSaved: (p) => set({ profileId: p.id, alias: p.alias, savedSnapshot: JSON.stringify(get().content) }),
        setAlias: (alias) => set({ alias }),
        applyPreset: (presetId) => {
          const preset = PRESETS.find((x) => x.id === presetId);
          if (!preset) return;
          commit(preset.apply(get().content), null);
        },
        randomize: (seed) => commit(randomSyntheticContent(seed, get().content), null),
      };
    },
    {
      name: EDITOR_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ profileId: s.profileId, alias: s.alias, content: s.content, savedSnapshot: s.savedSnapshot }),
    },
  ),
);

export function isDirty(s: Pick<EditorState, 'content' | 'savedSnapshot'>): boolean {
  return s.savedSnapshot === null || s.savedSnapshot !== JSON.stringify(s.content);
}
