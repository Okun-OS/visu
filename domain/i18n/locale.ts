/**
 * Sprachen der Anwendung (UI und fachliche Meldungen).
 * Deutsch ist Quellsprache; Englisch und Französisch müssen alle Schlüssel enthalten (Typprüfung).
 */
export type Locale = 'de' | 'en' | 'fr';

export const LOCALES: { id: Locale; label: string; short: string }[] = [
  { id: 'de', label: 'Deutsch', short: 'DE' },
  { id: 'en', label: 'English', short: 'EN' },
  { id: 'fr', label: 'Français', short: 'FR' },
];

/** BCP-47-Tag für Zahlen- und Datumsformate. */
export const LOCALE_TAG: Record<Locale, string> = { de: 'de-DE', en: 'en-US', fr: 'fr-FR' };

/** Erste unterstützte Sprache aus der Browser-Präferenz, sonst Deutsch. */
export function detectLocale(languages: readonly string[] | undefined): Locale {
  for (const l of languages ?? []) {
    const p = l.toLowerCase().slice(0, 2);
    if (p === 'de' || p === 'en' || p === 'fr') return p;
  }
  return 'de';
}

/** Mehrsprachiger Text (für Daten wie Referenzdatensätze). */
export type LocalizedText = Record<Locale, string>;
