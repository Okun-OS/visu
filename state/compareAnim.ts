'use client';
/**
 * Animationen im Ganzkörper-Vergleich – reine Darstellung, **nicht gespeichert**: laufende Szene (Einlaufen, Messlatte,
 * Wachsen, Rücken an Rücken, Begegnung, Reichhöhe, Tür), Bühne (Drehteller, Sonne, Überlagert, Höhenlinien),
 * Ego-Perspektive, Fotobox, „Was wäre wenn“ (vorübergehende Körpergröße) und Show-Modus.
 *
 * Die Szene selbst läuft im 3D-Viewer (Bild für Bild über Refs, ohne React-Neurendern); hier stehen nur die seltenen
 * Zustandswechsel (Start, Ende, Kapitel). Bei „Bewegung reduzieren“ starten Szenen direkt im Endzustand.
 */
import { create } from 'zustand';
import type { CameraShot } from '@/rendering/ModelViewer';

export type SceneKind = 'walkIn' | 'measure' | 'grow' | 'backToBack' | 'encounter' | 'reach' | 'door';

export const SCENE_KINDS: readonly SceneKind[] = ['walkIn', 'measure', 'grow', 'backToBack', 'encounter', 'reach', 'door'];

export interface SceneRun {
  kind: SceneKind;
  /** Laufende Nummer (jede Wiedergabe neu). */
  token: number;
  /** Start (`performance.now()`, ms). */
  startedAt: number;
  /** Sofort im Endzustand (übersprungen oder „Bewegung reduzieren“). */
  skipped: boolean;
  /** Paar-Szenen: Personen A und B. */
  pair?: [string, string];
}

export interface EgoInfo {
  egoId: string;
  /** Augenhöhe über dem Boden (mm). */
  eyeMm: number;
  rows: { id: string; angleRad: number; riseMm: number }[];
}

export type PhotoPhase = 'idle' | 'countdown' | 'flash';

export interface ShowState {
  /** Nummer des Kapitels (`SHOW_CHAPTERS`). */
  index: number;
  token: number;
  /** Ergebnistafel und Fotobox-Aufforderung (letzte Kapitel). */
  board: boolean;
  prompt: boolean;
}

export interface CompareAnimState {
  scene: SceneRun | null;
  /** Nummer der zuletzt beendeten Szene (vom Viewer gemeldet). */
  doneToken: number;
  /** Kamera der laufenden Szene (vom Viewer gesetzt). */
  sceneShot: CameraShot | null;
  /** Ende aller laufenden Umstellungen (Gehen/Gleiten zu neuen Plätzen), `performance.now()` in ms. */
  settleEndMs: number;

  turntable: boolean;
  sun: boolean;
  overlay: boolean;
  heightLines: boolean;
  sound: boolean;
  /** Software-Darstellung (SwiftShader o. Ä.): Sonne steht still. */
  lowEnd: boolean;

  /** Ego-Perspektive: Person, aus deren Augen geschaut wird. */
  egoId: string | null;
  egoToken: number;
  egoStartedAt: number;
  egoShot: CameraShot | null;
  /** Ego-Perspektive: Augenhöhe und Blickwinkel zu den anderen (vom Viewer berechnet). */
  egoInfo: EgoInfo | null;

  /** „Was wäre wenn“: vorübergehende Körpergröße je Person (mm), nie gespeichert. */
  whatIf: Record<string, number>;
  /** Vorschau beim Ziehen des Reglers (gleichmäßig skaliert, ohne Neuanpassung). */
  whatIfPreview: { id: string; heightMm: number } | null;

  photo: { phase: PhotoPhase; n: number; token: number };

  show: ShowState | null;

  play: (kind: SceneKind, pair?: [string, string]) => void;
  stopScene: () => void;
  skipScene: () => void;
  markDone: (token: number) => void;
  setSceneShot: (token: number, shot: CameraShot | null) => void;
  setFlag: (flag: 'turntable' | 'sun' | 'overlay' | 'heightLines' | 'sound' | 'lowEnd', value: boolean) => void;
  setSettleEnd: (ms: number) => void;
  setEgo: (id: string | null) => void;
  setEgoShot: (shot: CameraShot | null) => void;
  setEgoInfo: (info: EgoInfo | null) => void;
  previewWhatIf: (id: string, heightMm: number) => void;
  commitWhatIf: (id: string, heightMm: number | null) => void;
  resetWhatIf: () => void;
  setPhoto: (phase: PhotoPhase, n?: number) => void;
  setShow: (show: ShowState | null) => void;
}

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

let tokens = 0;
const nextToken = () => ++tokens;
const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export const useCompareAnim = create<CompareAnimState>()((set, get) => ({
  scene: null,
  doneToken: 0,
  sceneShot: null,
  settleEndMs: 0,
  turntable: false,
  sun: false,
  overlay: false,
  heightLines: false,
  sound: false,
  lowEnd: false,
  egoId: null,
  egoToken: 0,
  egoStartedAt: 0,
  egoShot: null,
  egoInfo: null,
  whatIf: {},
  whatIfPreview: null,
  photo: { phase: 'idle', n: 0, token: 0 },
  show: null,

  play: (kind, pair) =>
    set({
      scene: { kind, token: nextToken(), startedAt: nowMs(), skipped: prefersReducedMotion(), ...(pair ? { pair } : {}) },
      sceneShot: null,
      egoId: null,
      egoShot: null,
    }),
  stopScene: () => set({ scene: null, sceneShot: null }),
  skipScene: () => {
    const s = get().scene;
    if (s && !s.skipped) set({ scene: { ...s, skipped: true } });
  },
  markDone: (token) => {
    if (get().doneToken !== token) set({ doneToken: token });
  },
  setSceneShot: (token, shot) => {
    if (get().scene?.token === token || shot === null) set({ sceneShot: shot });
  },
  setFlag: (flag, value) => set({ [flag]: value } as Partial<CompareAnimState>),
  setSettleEnd: (ms) => {
    if (Math.abs(get().settleEndMs - ms) > 1) set({ settleEndMs: ms });
  },
  setEgo: (id) =>
    set(id ? { egoId: id, egoToken: nextToken(), egoStartedAt: nowMs(), scene: null, sceneShot: null, turntable: false } : { egoId: null, egoShot: null }),
  setEgoShot: (shot) => set({ egoShot: shot }),
  setEgoInfo: (info) => set({ egoInfo: info }),
  previewWhatIf: (id, heightMm) => set({ whatIfPreview: { id, heightMm } }),
  commitWhatIf: (id, heightMm) => {
    const next = { ...get().whatIf };
    if (heightMm === null) delete next[id];
    else next[id] = heightMm;
    set({ whatIf: next, whatIfPreview: null });
  },
  resetWhatIf: () => set({ whatIf: {}, whatIfPreview: null }),
  setPhoto: (phase, n = 0) => set({ photo: { phase, n, token: phase === 'idle' ? get().photo.token : get().photo.token + 1 } }),
  setShow: (show) => set({ show }),
}));
