'use client';
/**
 * Mehrsprachigkeit der Oberfläche (Deutsch, Englisch, Französisch).
 * `useT()` liefert das Wörterbuch der aktuell gewählten Sprache (Einstellung, lokal gespeichert).
 */
import type { Locale } from '@/domain/i18n/locale';
import { useSettings } from '@/state/settings';
import { de, type Messages } from './de';
import { en } from './en';
import { fr } from './fr';

export const MESSAGES: Record<Locale, Messages> = { de, en, fr };
export type { Messages };

export function useT(): Messages {
  return MESSAGES[useSettings((s) => s.language)];
}

export function useLocale(): Locale {
  return useSettings((s) => s.language);
}
