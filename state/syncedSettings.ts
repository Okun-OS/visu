'use client';
/**
 * Einstellungen, die mit dem Konto synchronisiert werden (ADR-0020): Sprache, Einheiten, Breiteneingabe, Farbschema,
 * Darstellung und Anzeigeoptionen sowie der Tonfall von „Vergleich in Worten“. **Nicht** synchronisiert werden
 * gerätespezifische Werte: Kalibrierung (IndexedDB), hohe Qualität, Vorlagenmodell, Studio-Ansicht/Filter und die
 * Altersbestätigung des Geräts.
 */
import { z } from 'zod';
import type { SyncSettingsAdapter } from '@/storage/sync';
import { useCommentary } from './commentary';
import { useSettings } from './settings';

const AppSettingsSchema = z
  .object({
    language: z.enum(['de', 'en', 'fr']),
    unitSystem: z.enum(['metric', 'imperial']),
    girthInput: z.enum(['circumference', 'diameter']),
    theme: z.enum(['system', 'dark', 'light']),
    displayMode: z.enum(['realistic', 'medical']),
    showGrid: z.boolean(),
    showDimensions: z.boolean(),
    showCenterline: z.boolean(),
    showBodyContext: z.boolean(),
  })
  .partial();
const CommentarySettingsSchema = z.object({ tone: z.enum(['neutral', 'playful']), visible: z.boolean() }).partial();
/** Unbekannte Felder (neuere App-Versionen) werden ignoriert, ungültige Werte verworfen. */
export const SyncedSettingsSchema = z.object({ app: AppSettingsSchema.optional(), commentary: CommentarySettingsSchema.optional() });
export type SyncedSettings = z.infer<typeof SyncedSettingsSchema>;

export function readSyncedSettings(): SyncedSettings {
  const s = useSettings.getState();
  const c = useCommentary.getState();
  return {
    app: {
      language: s.language,
      unitSystem: s.unitSystem,
      girthInput: s.girthInput,
      theme: s.theme,
      displayMode: s.displayMode,
      showGrid: s.showGrid,
      showDimensions: s.showDimensions,
      showCenterline: s.showCenterline,
      showBodyContext: s.showBodyContext,
    },
    commentary: { tone: c.tone, visible: c.visible },
  };
}

let applying = false;

/** Adapter für die Synchronisation (`startVaultSync({ settings: syncedSettingsAdapter })`). */
export const syncedSettingsAdapter: SyncSettingsAdapter = {
  read: readSyncedSettings,
  apply(data) {
    const parsed = SyncedSettingsSchema.safeParse(data);
    if (!parsed.success) return false;
    applying = true;
    try {
      if (parsed.data.app) useSettings.setState(parsed.data.app);
      if (parsed.data.commentary) useCommentary.setState(parsed.data.commentary);
    } finally {
      applying = false;
    }
    return true;
  },
  subscribe(onChange) {
    // Das Laden aus localStorage (Hydration) ist keine Änderung
    const hydrated = () => (useSettings.persist?.hasHydrated() ?? true) && (useCommentary.persist?.hasHydrated() ?? true);
    let last = JSON.stringify(readSyncedSettings());
    const check = () => {
      const next = JSON.stringify(readSyncedSettings());
      if (next === last) return;
      last = next;
      // Übernahme von einem anderen Gerät ist keine lokale Änderung
      if (!applying && hydrated()) onChange();
    };
    const offs = [useSettings.subscribe(check), useCommentary.subscribe(check)];
    return () => offs.forEach((off) => off());
  },
};
