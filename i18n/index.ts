'use client';
/**
 * Mehrsprachigkeit der Oberfläche (Deutsch, Englisch, Französisch).
 * `useT()` liefert das Wörterbuch der aktuell gewählten Sprache (Einstellung, lokal gespeichert).
 *
 * Aufbau: Kernkatalog (`de.ts`/`en.ts`/`fr.ts`: gemeinsame Begriffe, Navigation, Aufzählungen, Feldnamen)
 * plus ein Katalog je Bereich in `sections/` (jeweils alle drei Sprachen in einer Datei).
 */
import type { Locale } from '@/domain/i18n/locale';
import { useSettings } from '@/state/settings';
import { useHydrated } from '@/components/shell/useHydrated';
import { de, type Messages as CoreMessages } from './de';
import { en } from './en';
import { fr } from './fr';
import { body } from './sections/body';
import { community } from './sections/community';
import { compare } from './sections/compare';
import { competitions } from './sections/competitions';
import { library } from './sections/library';
import { settings } from './sections/settings';
import { statistics } from './sections/statistics';
import { studio } from './sections/studio';
import { sync } from './sections/sync';
import { verification } from './sections/verification';

const CORE: Record<Locale, CoreMessages> = { de, en, fr };
type SectionCatalogs = {
  studio: typeof studio;
  body: typeof body;
  compare: typeof compare;
  statistics: typeof statistics;
  competitions: typeof competitions;
  library: typeof library;
  settings: typeof settings;
  community: typeof community;
  verification: typeof verification;
  sync: typeof sync;
};
type Sections = { [K in keyof SectionCatalogs]: SectionCatalogs[K]['de'] };

export type Messages = CoreMessages & Sections;

function build(l: Locale): Messages {
  return {
    ...CORE[l],
    studio: studio[l],
    body: body[l],
    compare: compare[l],
    statistics: statistics[l],
    competitions: competitions[l],
    library: library[l],
    settings: settings[l],
    community: community[l],
    verification: verification[l],
    sync: sync[l],
  };
}

export const MESSAGES: Record<Locale, Messages> = { de: build('de'), en: build('en'), fr: build('fr') };

/**
 * Gewählte Sprache, hydrationssicher: Der statische Export ist deutsch vorgerendert; bis zur Hydration
 * wird deshalb Deutsch geliefert, danach die gespeicherte Sprache (sonst Abweichung Server ↔ Client).
 */
export function useLocale(): Locale {
  const language = useSettings((s) => s.language);
  return useHydrated() ? language : 'de';
}

export function useT(): Messages {
  return MESSAGES[useLocale()];
}
