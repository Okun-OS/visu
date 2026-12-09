/**
 * Migrationskette für importierte bzw. gespeicherte Dokumente.
 *
 * Jede Migration hebt ein Dokument von Version n auf n+1. Neue Schema-Versionen fügen hier
 * eine Funktion hinzu. Unbekannte (zukünftige) Versionen werden abgelehnt statt geraten.
 */
import type { Locale } from '@/domain/i18n/locale';

export type Migration = (doc: Record<string, unknown>) => Record<string, unknown>;

export class MigrationError extends Error {}

/** Meldungen in allen Oberflächensprachen (Deutsch = Quellsprache). */
const de = {
  invalidVersion: 'Dokument ohne gültige Schema-Version.',
  tooNew: (v: number, target: number) => `Schema-Version ${v} ist neuer als diese App (${target}). Bitte App aktualisieren.`,
  noMigration: (v: number) => `Keine Migration von Version ${v} verfügbar.`,
};
const en: typeof de = {
  invalidVersion: 'Document without a valid schema version.',
  tooNew: (v, target) => `Schema version ${v} is newer than this app (${target}). Please update the app.`,
  noMigration: (v) => `No migration available from version ${v}.`,
};
const fr: typeof de = {
  invalidVersion: 'Document sans version de schéma valide.',
  tooNew: (v, target) => `La version de schéma ${v} est plus récente que cette application (${target}). Veuillez mettre l’application à jour.`,
  noMigration: (v) => `Aucune migration disponible depuis la version ${v}.`,
};
const MSG: Record<Locale, typeof de> = { de, en, fr };

export function migrate(
  doc: Record<string, unknown>,
  targetVersion: number,
  migrations: Readonly<Record<number, Migration>>,
  locale: Locale = 'de',
): Record<string, unknown> {
  const m = MSG[locale];
  let v = typeof doc.schemaVersion === 'number' ? doc.schemaVersion : NaN;
  if (!Number.isInteger(v) || v < 0) throw new MigrationError(m.invalidVersion);
  if (v > targetVersion) throw new MigrationError(m.tooNew(v, targetVersion));
  let out = doc;
  while (v < targetVersion) {
    const step = migrations[v];
    if (!step) throw new MigrationError(m.noMigration(v));
    out = { ...step(out), schemaVersion: v + 1 };
    v++;
  }
  return out;
}

/** Profil-Migrationen: Schema-Version 1 ist die erste veröffentlichte Version. */
export const PROFILE_MIGRATIONS: Readonly<Record<number, Migration>> = {};
