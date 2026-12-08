/**
 * Migrationskette für importierte bzw. gespeicherte Dokumente.
 *
 * Jede Migration hebt ein Dokument von Version n auf n+1. Neue Schema-Versionen fügen hier
 * eine Funktion hinzu. Unbekannte (zukünftige) Versionen werden abgelehnt statt geraten.
 */
export type Migration = (doc: Record<string, unknown>) => Record<string, unknown>;

export class MigrationError extends Error {}

export function migrate(
  doc: Record<string, unknown>,
  targetVersion: number,
  migrations: Readonly<Record<number, Migration>>,
): Record<string, unknown> {
  let v = typeof doc.schemaVersion === 'number' ? doc.schemaVersion : NaN;
  if (!Number.isInteger(v) || v < 0) throw new MigrationError('Dokument ohne gültige Schema-Version.');
  if (v > targetVersion) {
    throw new MigrationError(`Schema-Version ${v} ist neuer als diese App (${targetVersion}). Bitte App aktualisieren.`);
  }
  let out = doc;
  while (v < targetVersion) {
    const step = migrations[v];
    if (!step) throw new MigrationError(`Keine Migration von Version ${v} verfügbar.`);
    out = { ...step(out), schemaVersion: v + 1 };
    v++;
  }
  return out;
}

/** Profil-Migrationen: Schema-Version 1 ist die erste veröffentlichte Version. */
export const PROFILE_MIGRATIONS: Readonly<Record<number, Migration>> = {};
