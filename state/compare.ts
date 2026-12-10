'use client';
/**
 * Auswahl und Darstellung für den Vergleich (nur Profil-/Beispiel-IDs, Ansichtsoptionen, Positionen sowie Schuh-/
 * Podesthöhen und Raum-Referenzen der Szene – keine Messwerte der Personen).
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { PersonArrangement } from '@/domain/comparison/arrangement';
import type { HandId } from '@/domain/comparison/hands';
import { MAX_COMPARE } from '@/domain/comparison/lineup';
import { isRoomRefId, type RoomRefId } from '@/domain/comparison/roomReferences';
import { sanitizeStand, type PersonStand } from '@/domain/comparison/stand';

export { MAX_COMPARE };

export type CompareScene = 'models' | 'people' | 'feet';
export type ModelArrangement = 'sideBySide' | 'overlay' | 'tipToTip' | 'upright' | 'blend' | 'sections';
/** Angezeigter Zustand: wie gespeichert oder umgeschaltet (nur mit eingegebenen Maßen des anderen Zustands). */
export type StateView = 'stored' | 'erect' | 'flaccid';
/**
 * Fußvergleich: aufrecht (Ferse am Boden, Zehen nach oben, eine Reihe), Sohle an Sohle (zwei Füße gegenüber, von der
 * Seite) oder Draufsicht im Raster.
 */
export type FeetLayout = 'upright' | 'soles' | 'grid';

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
  feetLayout: FeetLayout;
  /** Reihenfolge der Personen in der Reihe (Kennungen; leer = wie ausgewählt). */
  personOrder: string[];
  /** Von Hand verschobene Standorte nebeneinander: Kennung → [x, z] in mm (Boden). */
  personPositions: Record<string, [number, number]>;
  /** Ganzer Körper: Schuhe und Podest je Person (Kennung → Auswahl und eigene Höhen in mm). */
  personStands: Record<string, PersonStand>;
  /** Ganzer Körper: eingeblendete Raum-Referenzen (Tür, Arbeitsplatte, …). */
  roomRefs: RoomRefId[];
  setStateFor: (id: string, state: 'erect' | 'flaccid') => void;
  set: (ids: string[]) => void;
  toggle: (id: string) => void;
  setIncludeDraft: (v: boolean) => void;
  setView: (v: Partial<Pick<CompareSelectionState, 'scene' | 'modelArrangement' | 'peopleArrangement' | 'partnerId' | 'hands' | 'stateView' | 'stateOverrides' | 'tape' | 'feetLayout'>>) => void;
  /** Standort einer Person festhalten (nach dem Verschieben). */
  setPersonPosition: (id: string, x: number, z: number) => void;
  /** Neue Reihenfolge; von Hand verschobene Standorte der genannten Personen (oder aller) entfallen. */
  setPersonOrder: (order: string[], clearPositionsOf?: string[]) => void;
  /** Aufstellung zurücksetzen: alle von Hand verschobenen Standorte entfallen. */
  resetLayout: () => void;
  /** Schuhe/Podest einer Person ändern (Teilangaben werden ergänzt und bereinigt). */
  setStand: (id: string, patch: Partial<PersonStand>) => void;
  /** Schuhe/Podest mehrerer Personen auf einmal setzen (z. B. „Auf Augenhöhe bringen“). */
  setStands: (stands: Record<string, PersonStand>) => void;
  setRoomRefs: (ids: RoomRefId[]) => void;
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
      feetLayout: 'upright',
      personOrder: [],
      personPositions: {},
      personStands: {},
      roomRefs: [],
      setStateFor: (id, state) => set({ stateOverrides: { ...get().stateOverrides, [id]: state } }),
      set: (ids) => set({ ids: ids.slice(0, MAX_COMPARE) }),
      toggle: (id) => {
        const ids = get().ids;
        if (ids.includes(id)) {
          // Entfernt: auch Schuhe/Podest dieser Person vergessen
          const { [id]: _removed, ...stands } = get().personStands;
          set({ ids: ids.filter((x) => x !== id), personStands: stands });
          return;
        }
        set({ ids: [...ids, id].slice(0, MAX_COMPARE) });
      },
      setIncludeDraft: (includeDraft) => set({ includeDraft }),
      setView: (v) => set(v),
      setPersonPosition: (id, x, z) => {
        if (!Number.isFinite(x) || !Number.isFinite(z)) return;
        set({ personPositions: { ...get().personPositions, [id]: [Math.round(x), Math.round(z)] } });
      },
      setPersonOrder: (order, clearPositionsOf) => {
        if (!clearPositionsOf) {
          set({ personOrder: [...order], personPositions: {} });
          return;
        }
        const positions = { ...get().personPositions };
        for (const id of clearPositionsOf) delete positions[id];
        set({ personOrder: [...order], personPositions: positions });
      },
      resetLayout: () => set({ personPositions: {} }),
      setStand: (id, patch) => {
        const cur = get().personStands[id];
        set({ personStands: { ...get().personStands, [id]: sanitizeStand({ ...cur, ...patch }) } });
      },
      setStands: (stands) => {
        const next = { ...get().personStands };
        for (const [id, st] of Object.entries(stands)) next[id] = sanitizeStand(st);
        set({ personStands: next });
      },
      setRoomRefs: (ids) => set({ roomRefs: [...new Set(ids.filter(isRoomRefId))] }),
    }),
    { name: 'visu-compare-selection', version: 1, storage: createJSONStorage(() => localStorage) },
  ),
);
