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
import { useAccountMode } from '@/components/account/useAccess';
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
import { verificationPromo } from './sections/verificationPromo';
import { account } from './sections/account';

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
  verificationPromo: typeof verificationPromo;
  sync: typeof sync;
  account: typeof account;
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
    verificationPromo: verificationPromo[l],
    sync: sync[l],
    account: account[l],
  };
}

export const MESSAGES: Record<Locale, Messages> = { de: build('de'), en: build('en'), fr: build('fr') };

/**
 * Sprache der Oberfläche: im Kontomodus Englisch, solange niemand ausdrücklich eine Sprache gewählt hat (Erlebnis vor
 * der Registrierung – die Browser-Erkennung gilt dort nicht; nach der Anmeldung bleibt es bei der Sprache, in der man
 * sich registriert hat, bis eine andere gewählt wird). Sonst die gespeicherte bzw. erkannte Sprache.
 */
export function effectiveLocale(language: Locale, languageChosen: boolean, accountMode: boolean): Locale {
  return accountMode && !languageChosen ? 'en' : language;
}

/**
 * Gewählte Sprache, hydrationssicher: Der statische Export ist deutsch vorgerendert; bis zur Hydration
 * wird deshalb Deutsch geliefert, danach die gespeicherte Sprache (sonst Abweichung Server ↔ Client).
 */
export function useLocale(): Locale {
  const language = useSettings((s) => s.language);
  const chosen = useSettings((s) => s.languageChosen);
  const accountMode = useAccountMode();
  return useHydrated() ? effectiveLocale(language, chosen, accountMode) : 'de';
}

export function useT(): Messages {
  return MESSAGES[useLocale()];
}
