/**
 * Persistenz (fake-indexeddb): Speichern, Reload, Export/Import, Migration, Löschen, Trennung.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { defaultContent } from '@/domain/measurement/defaults';
import { CURRENT_SCHEMA_VERSION } from '@/domain/measurement/schema';
import { decryptText, encryptText, isEncryptedEnvelope } from '@/storage/crypto';
import { setDbForTesting, VisuDatabase } from '@/storage/db';
import { buildExport, deleteAllLocalData, importBundle, ImportError, parseExportFile, serializeExport } from '@/storage/backup';
import { migrate, MigrationError } from '@/storage/migrations';
import { deleteProfile, duplicateProfile, getProfile, listProfiles, saveProfile, toggleFavorite } from '@/storage/profiles';
import { listComparisons, saveComparison } from '@/storage/comparisons';
import { listHistory } from '@/storage/history';

let n = 0;
let db: VisuDatabase;
beforeEach(async () => {
  db = new VisuDatabase(`visu-test-${n++}`);
  setDbForTesting(db);
  await db.open();
});
afterEach(async () => {
  db.close();
  setDbForTesting(null);
});

describe('Profile', () => {
  it('bleiben nach „Reload“ (neue DB-Instanz) erhalten', async () => {
    const saved = await saveProfile({ alias: 'Test A', content: defaultContent() });
    const name = db.name;
    db.close();
    const reopened = new VisuDatabase(name);
    setDbForTesting(reopened);
    const loaded = await getProfile(saved.id);
    expect(loaded?.alias).toBe('Test A');
    expect(loaded?.measurements.lengthMm).toBe(131.2);
    expect(loaded?.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    reopened.close();
  });

  it('Speichern validiert; ungültige Profile werden nicht gespeichert', async () => {
    const c = defaultContent();
    c.measurements.lengthMm = -1;
    await expect(saveProfile({ alias: 'X', content: c })).rejects.toThrow();
    expect(await listProfiles()).toHaveLength(0);
  });

  it('Aktualisieren behält die ID, Duplizieren erzeugt neue', async () => {
    const a = await saveProfile({ alias: 'A', content: defaultContent() });
    const c = defaultContent();
    c.measurements.lengthMm = 150;
    const a2 = await saveProfile({ id: a.id, alias: 'A2', content: c });
    expect(a2.id).toBe(a.id);
    expect(a2.createdAt).toBe(a.createdAt);
    const copy = await duplicateProfile(a.id);
    expect(copy?.id).not.toBe(a.id);
    expect(copy?.measurements.lengthMm).toBe(150);
    expect(await listProfiles()).toHaveLength(2);
  });

  it('Favoriten umschalten', async () => {
    const a = await saveProfile({ alias: 'A', content: defaultContent() });
    await toggleFavorite(a.id);
    expect((await getProfile(a.id))?.favorite).toBe(true);
  });

  it('Löschen entfernt Profil, Verlauf und Verweise in Vergleichen', async () => {
    const a = await saveProfile({ alias: 'A', content: defaultContent() });
    const b = await saveProfile({ alias: 'B', content: defaultContent() });
    await saveComparison({ name: 'V', profileIds: [a.id, b.id], baselineProfileId: a.id, cameraMode: 'side', displayMode: 'sideBySide', referenceObjectIds: [] });
    await deleteProfile(a.id);
    expect(await getProfile(a.id)).toBeUndefined();
    const comps = await listComparisons();
    expect(comps[0]?.profileIds).toEqual([b.id]);
    expect(comps[0]?.baselineProfileId).toBe(b.id);
    expect((await listHistory()).some((h) => h.refId === a.id)).toBe(false);
  });
});

describe('Export / Import', () => {
  it('Roundtrip unverschlüsselt: Import in leere DB stellt Profile identisch her', async () => {
    const a = await saveProfile({ alias: 'A', content: defaultContent() });
    const text = await serializeExport(await buildExport('full'));
    await deleteAllLocalData();
    const { bundle } = await parseExportFile(text);
    const report = await importBundle(bundle);
    expect(report.imported).toBe(1);
    expect((await getProfile(a.id))?.measurements).toEqual(a.measurements);
  });

  it('Erneuter Import identischer Daten verändert nichts', async () => {
    await saveProfile({ alias: 'A', content: defaultContent() });
    const { bundle } = await parseExportFile(await serializeExport(await buildExport('profiles')));
    const report = await importBundle(bundle);
    expect(report.unchanged).toBe(1);
    expect(await listProfiles()).toHaveLength(1);
  });

  it('Konflikt (gleiche ID, anderer Inhalt) → Import als Kopie, nichts wird überschrieben', async () => {
    const a = await saveProfile({ alias: 'A', content: defaultContent() });
    const { bundle } = await parseExportFile(await serializeExport(await buildExport('profiles')));
    const c = defaultContent();
    c.measurements.lengthMm = 99;
    await saveProfile({ id: a.id, alias: 'A', content: c });
    const report = await importBundle(bundle);
    expect(report.renamedDueToConflict).toBe(1);
    expect((await getProfile(a.id))?.measurements.lengthMm).toBe(99);
    expect(await listProfiles()).toHaveLength(2);
  });

  it('Ungültige Profile werden mit Grund abgelehnt, gültige importiert', async () => {
    const bundle = {
      format: 'visu-export' as const,
      formatVersion: 1,
      exportedAt: new Date().toISOString(),
      kind: 'profiles' as const,
      profiles: [{ schemaVersion: 1, id: 'x' }, (await buildExport('profiles')).profiles[0] ?? null].filter(Boolean),
    };
    const report = await importBundle(bundle);
    expect(report.rejected).toHaveLength(1);
    expect(report.rejected[0]?.reason).toBeTruthy();
  });

  it('Zukünftige Schema-Version wird abgelehnt statt geraten', async () => {
    const bundle = { format: 'visu-export' as const, formatVersion: 1, exportedAt: '', kind: 'profiles' as const, profiles: [{ schemaVersion: 99 }] };
    const report = await importBundle(bundle);
    expect(report.rejected[0]?.reason).toMatch(/neuer als diese App/);
  });

  it('Fremde Dateien werden verständlich abgelehnt', async () => {
    await expect(parseExportFile('nicht json')).rejects.toBeInstanceOf(ImportError);
    await expect(parseExportFile('{"foo":1}')).rejects.toThrow(/Unbekanntes Dateiformat/);
  });

  it('Verschlüsselter Export: nur mit richtigem Passwort lesbar', async () => {
    await saveProfile({ alias: 'Geheim', content: defaultContent() });
    const text = await serializeExport(await buildExport('profiles'), 'sehr-langes-passwort');
    expect(text).not.toContain('Geheim');
    expect(isEncryptedEnvelope(JSON.parse(text))).toBe(true);
    await expect(parseExportFile(text)).rejects.toThrow(/verschlüsselt/);
    await expect(parseExportFile(text, 'falsches-passwort')).rejects.toThrow(/falsches Passwort/);
    const { bundle, encrypted } = await parseExportFile(text, 'sehr-langes-passwort');
    expect(encrypted).toBe(true);
    expect(bundle.profiles).toHaveLength(1);
  }, 20000);

  it('Alles löschen entfernt Datenbankinhalte und lokale Schlüssel', async () => {
    await saveProfile({ alias: 'A', content: defaultContent() });
    const store = new Map<string, string>([['visu-settings', '{}'], ['visu-editor-draft', '{}'], ['fremd', 'x']]);
    const ls = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
      key: (i: number) => [...store.keys()][i] ?? null,
      get length() {
        return store.size;
      },
    };
    (globalThis as { localStorage?: unknown }).localStorage = ls;
    await deleteAllLocalData();
    expect(await listProfiles()).toHaveLength(0);
    expect(store.has('visu-settings')).toBe(false);
    expect(store.has('visu-editor-draft')).toBe(false);
    expect(store.has('fremd')).toBe(true);
    delete (globalThis as { localStorage?: unknown }).localStorage;
  });
});

describe('Migration', () => {
  it('Kette hebt Versionen schrittweise an', () => {
    const migrations = {
      0: (d: Record<string, unknown>) => ({ ...d, lengthMm: (d.lengthCm as number) * 10 }),
      1: (d: Record<string, unknown>) => ({ ...d, migratedTwice: true }),
    };
    const out = migrate({ schemaVersion: 0, lengthCm: 13.1 }, 2, migrations);
    expect(out).toMatchObject({ schemaVersion: 2, lengthMm: 131, migratedTwice: true });
  });
  it('Fehlende Migration oder ungültige Version → Fehler', () => {
    expect(() => migrate({ schemaVersion: 0 }, 1, {})).toThrow(MigrationError);
    expect(() => migrate({}, 1, {})).toThrow(MigrationError);
  });
});

describe('Kryptografie', () => {
  it('AES-GCM Roundtrip und Manipulationserkennung', async () => {
    const env = await encryptText('hallo welt', 'passwort-123456', 1000);
    expect(await decryptText(env, 'passwort-123456')).toBe('hallo welt');
    const tampered = { ...env, data: env.data.slice(0, -4) + (env.data.endsWith('AAAA') ? 'BBBB' : 'AAAA') };
    await expect(decryptText(tampered, 'passwort-123456')).rejects.toThrow();
  });
});
