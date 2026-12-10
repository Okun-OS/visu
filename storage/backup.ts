/**
 * Export, Import und vollständige Löschung (ADR-0006).
 * Export wird ausschließlich bewusst durch den Nutzer ausgelöst. Es gibt keine automatischen Uploads.
 */
import { z } from 'zod';
import { ComparisonSchema, type Comparison } from '@/domain/comparison/comparison';
import { CompetitionSchema, EntrySchema, type Competition, type Entry } from '@/domain/competition/competition';
import type { Locale } from '@/domain/i18n/locale';
import { createId } from '@/domain/id';
import { CURRENT_SCHEMA_VERSION, ProfileSchema, type Profile } from '@/domain/measurement/schema';
import { DecryptionError, decryptText, encryptText, isEncryptedEnvelope } from './crypto';
import { DB_NAME, getDb } from './db';
import { migrate, MigrationError, PROFILE_MIGRATIONS } from './migrations';

export const EXPORT_FORMAT = 'visu-export';
export const EXPORT_FORMAT_VERSION = 1;

const ExportHeaderSchema = z.object({
  format: z.literal(EXPORT_FORMAT),
  formatVersion: z.number().int(),
  exportedAt: z.string(),
  kind: z.enum(['profiles', 'full']),
  profiles: z.array(z.unknown()),
  comparisons: z.array(z.unknown()).optional(),
  competitions: z.array(z.unknown()).optional(),
  entries: z.array(z.unknown()).optional(),
});

export interface ExportBundle {
  format: typeof EXPORT_FORMAT;
  formatVersion: number;
  exportedAt: string;
  kind: 'profiles' | 'full';
  profiles: Profile[];
  comparisons?: Comparison[];
  competitions?: Competition[];
  entries?: Entry[];
}

export async function buildExport(kind: 'profiles' | 'full', profileIds?: string[], now = new Date()): Promise<ExportBundle> {
  const db = getDb();
  let profiles = await db.profiles.toArray();
  if (profileIds) profiles = profiles.filter((p) => profileIds.includes(p.id));
  const bundle: ExportBundle = {
    format: EXPORT_FORMAT,
    formatVersion: EXPORT_FORMAT_VERSION,
    exportedAt: now.toISOString(),
    kind,
    profiles,
  };
  if (kind === 'full') {
    bundle.comparisons = await db.comparisons.toArray();
    bundle.competitions = await db.competitions.toArray();
    bundle.entries = await db.entries.toArray();
  }
  return bundle;
}

export async function serializeExport(bundle: ExportBundle, password?: string): Promise<string> {
  const json = JSON.stringify(bundle, null, 2);
  if (!password) return json;
  return JSON.stringify(await encryptText(json, password), null, 2);
}

export interface ImportReport {
  imported: number;
  renamedDueToConflict: number;
  unchanged: number;
  rejected: { index: number; reason: string }[];
  comparisons: number;
  competitions: number;
  entries: number;
}

/** Meldungen in allen Oberflächensprachen (Deutsch = Quellsprache). */
const de = {
  invalidJson: 'Die Datei ist kein gültiges JSON.',
  encrypted: 'Die Datei ist verschlüsselt. Bitte Passwort angeben.',
  decryptFailed: 'Entschlüsselung fehlgeschlagen.',
  unknownFormat: 'Unbekanntes Dateiformat (kein Visu-Export).',
  formatTooNew: (v: number) => `Exportformat ${v} ist neuer als diese App unterstützt.`,
  notObject: 'Kein Objekt.',
  /** Schemaprüfung: `details` sind technische Feldpfade mit Prüfmeldung. */
  invalidFields: (details: string) => details,
  invalidProfile: 'Ungültiges Profil',
};
const en: typeof de = {
  invalidJson: 'The file is not valid JSON.',
  encrypted: 'The file is encrypted. Please enter the password.',
  decryptFailed: 'Decryption failed.',
  unknownFormat: 'Unknown file format (not a Visu export).',
  formatTooNew: (v) => `Export format ${v} is newer than this app supports.`,
  notObject: 'Not an object.',
  invalidFields: (details) => `Invalid values: ${details}`,
  invalidProfile: 'Invalid profile',
};
const fr: typeof de = {
  invalidJson: 'Le fichier n’est pas un JSON valide.',
  encrypted: 'Le fichier est chiffré. Veuillez saisir le mot de passe.',
  decryptFailed: 'Échec du déchiffrement.',
  unknownFormat: 'Format de fichier inconnu (pas un export Visu).',
  formatTooNew: (v) => `Le format d’export ${v} est plus récent que ce que prend en charge cette application.`,
  notObject: 'Pas un objet.',
  invalidFields: (details) => `Valeurs invalides : ${details}`,
  invalidProfile: 'Profil invalide',
};
const MSG: Record<Locale, typeof de> = { de, en, fr };

/** Sprachunabhängiger Grund eines Importfehlers (z. B. um verschlüsselte Dateien zu erkennen). */
export type ImportErrorCode = 'invalidJson' | 'encrypted' | 'decryptFailed' | 'unknownFormat' | 'formatTooNew' | 'notObject' | 'invalidFields';

export class ImportError extends Error {
  readonly code: ImportErrorCode | undefined;
  constructor(message: string, code?: ImportErrorCode) {
    super(message);
    this.code = code;
  }
}

/** Liest eine Exportdatei (ggf. verschlüsselt) und gibt das geprüfte Bündel zurück. Meldungen in `locale`. */
export async function parseExportFile(
  text: string,
  password?: string,
  locale: Locale = 'de',
): Promise<{ bundle: z.infer<typeof ExportHeaderSchema>; encrypted: boolean }> {
  const m = MSG[locale];
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ImportError(m.invalidJson, 'invalidJson');
  }
  let encrypted = false;
  if (isEncryptedEnvelope(raw)) {
    encrypted = true;
    if (!password) throw new ImportError(m.encrypted, 'encrypted');
    try {
      raw = JSON.parse(await decryptText(raw, password, locale));
    } catch (e) {
      throw new ImportError(e instanceof DecryptionError ? e.message : m.decryptFailed, 'decryptFailed');
    }
  }
  const header = ExportHeaderSchema.safeParse(raw);
  if (!header.success) throw new ImportError(m.unknownFormat, 'unknownFormat');
  if (header.data.formatVersion > EXPORT_FORMAT_VERSION) {
    throw new ImportError(m.formatTooNew(header.data.formatVersion), 'formatTooNew');
  }
  return { bundle: header.data, encrypted };
}

/** Migriert und validiert ein einzelnes Profil aus einem Import. Meldungen in `locale`. */
export function migrateProfile(doc: unknown, locale: Locale = 'de'): Profile {
  if (typeof doc !== 'object' || doc === null) throw new ImportError(MSG[locale].notObject, 'notObject');
  const migrated = migrate(doc as Record<string, unknown>, CURRENT_SCHEMA_VERSION, PROFILE_MIGRATIONS, locale);
  const parsed = ProfileSchema.safeParse(migrated);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new ImportError(MSG[locale].invalidFields(details), 'invalidFields');
  }
  return parsed.data;
}

const stable = (p: Profile) => JSON.stringify({ ...p, updatedAt: undefined, favorite: undefined });

/** Übernimmt ein geprüftes Bündel; Ablehnungsgründe im Bericht in `locale`. */
export async function importBundle(bundle: z.infer<typeof ExportHeaderSchema>, locale: Locale = 'de'): Promise<ImportReport> {
  const db = getDb();
  const report: ImportReport = { imported: 0, renamedDueToConflict: 0, unchanged: 0, rejected: [], comparisons: 0, competitions: 0, entries: 0 };
  const idMap = new Map<string, string>();

  await db.transaction('rw', [db.profiles, db.comparisons, db.competitions, db.entries], async () => {
    for (let i = 0; i < bundle.profiles.length; i++) {
      let p: Profile;
      try {
        p = migrateProfile(bundle.profiles[i], locale);
      } catch (e) {
        report.rejected.push({ index: i, reason: e instanceof ImportError || e instanceof MigrationError ? e.message : MSG[locale].invalidProfile });
        continue;
      }
      const existing = await db.profiles.get(p.id);
      if (existing && stable(existing) === stable(p)) {
        report.unchanged++;
        continue;
      }
      if (existing) {
        const newId = createId();
        idMap.set(p.id, newId);
        p = { ...p, id: newId, alias: `${p.alias} (Import)`.slice(0, 60) };
        report.renamedDueToConflict++;
      }
      await db.profiles.put(p);
      report.imported++;
    }
    for (const raw of bundle.comparisons ?? []) {
      const c = ComparisonSchema.safeParse(raw);
      if (!c.success) continue;
      const profileIds = c.data.profileIds.map((id) => idMap.get(id) ?? id);
      if (!(await db.comparisons.get(c.data.id))) {
        await db.comparisons.put({ ...c.data, profileIds });
        report.comparisons++;
      }
    }
    for (const raw of bundle.competitions ?? []) {
      const c = CompetitionSchema.safeParse(raw);
      if (c.success && !(await db.competitions.get(c.data.id))) {
        await db.competitions.put(c.data);
        report.competitions++;
      }
    }
    for (const raw of bundle.entries ?? []) {
      const e = EntrySchema.safeParse(raw);
      if (e.success && !(await db.entries.get(e.data.id))) {
        await db.entries.put(e.data);
        report.entries++;
      }
    }
  });
  return report;
}

/**
 * Löscht **alle** lokalen Daten: Datenbank, Einstellungen, Entwürfe. `keepLocalStorage` nennt localStorage-Schlüssel,
 * die erhalten bleiben (z. B. beim Abmelden mit Löschen: Server-Adresse und nicht personenbezogene Einstellungen).
 */
export async function deleteAllLocalData(opts: { keepLocalStorage?: readonly string[] } = {}): Promise<void> {
  const db = getDb();
  db.close();
  await db.delete();
  await db.open();
  if (typeof localStorage !== 'undefined') {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith('visu-') && !opts.keepLocalStorage?.includes(key)) keys.push(key);
    }
    for (const key of keys) localStorage.removeItem(key);
  }
  if (typeof sessionStorage !== 'undefined') sessionStorage.clear();
}

export { DB_NAME };
