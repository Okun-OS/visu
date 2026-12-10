/**
 * Persistenz der Nachweise (fake-indexeddb): Speichern ohne veraltete Nachweise, kein „Wiederaufleben“ alter
 * Nachweise aus dem gespeicherten Stand, Export/Import-Roundtrip. Fotos werden nie gespeichert.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { defaultContent } from '@/domain/measurement/defaults';
import { applyPhotoMeasurement, evidenceFor } from '@/domain/verification/evidence';
import type { PhotoMeasurement } from '@/domain/verification/types';
import { setDbForTesting, VisuDatabase } from '@/storage/db';
import { buildExport, deleteAllLocalData, importBundle, parseExportFile, serializeExport } from '@/storage/backup';
import { getProfile, saveProfile } from '@/storage/profiles';

let n = 0;
let db: VisuDatabase;
beforeEach(async () => {
  db = new VisuDatabase(`visu-verif-${n++}`);
  setDbForTesting(db);
  await db.open();
});
afterEach(() => {
  db.close();
  setDbForTesting(null);
});

const AT = '2026-12-10T09:30:00.000Z';
const measurement = (valueMm: number): PhotoMeasurement => ({
  kind: 'bodyHeight',
  valueMm,
  scale: { a: { x: 0, y: 0 }, b: { x: 0, y: 500 }, distanceMm: 1000 },
  points: [
    { x: 1, y: 0 },
    { x: 1, y: 400 },
  ],
  image: { width: 100, height: 600 },
  liveCapture: true,
  capturedAt: AT,
  warnings: [],
});

describe('Nachweise speichern', () => {
  it('gültiger Nachweis wird gespeichert, ohne Foto oder Messpunkte', async () => {
    const c = defaultContent();
    applyPhotoMeasurement(c, measurement(1776));
    const p = await saveProfile({ alias: 'Foto', content: c });
    const loaded = await getProfile(p.id);
    expect(loaded?.verifications).toEqual([{ kind: 'bodyHeight', evidence: 'photo', valueMm: 1776, at: AT }]);
    expect(JSON.stringify(loaded)).not.toMatch(/"points"|"scale"|"image"|blob|jpeg/i);
    expect(evidenceFor(loaded!, { kind: 'bodyHeight' }).evidence).toBe('photo');
  });

  it('nach Handänderung veralteter Nachweis wird beim Speichern entfernt und lebt nicht wieder auf', async () => {
    const c = defaultContent();
    applyPhotoMeasurement(c, measurement(1776));
    const p = await saveProfile({ alias: 'Foto', content: c });
    const edited = structuredClone(c);
    edited.bodyParameters.heightMm = 1790;
    const p2 = await saveProfile({ id: p.id, alias: 'Foto', content: edited });
    expect(p2.verifications).toBeUndefined();
    const loaded = await getProfile(p.id);
    expect(loaded).not.toHaveProperty('verifications');
    expect(loaded?.bodyParameters.heightMm).toBe(1790);
    expect(evidenceFor(loaded!, { kind: 'bodyHeight' })).toEqual({ evidence: 'self' });
  });

  it('Export/Import erhält die Nachweise', async () => {
    const c = defaultContent();
    applyPhotoMeasurement(c, measurement(1801));
    const p = await saveProfile({ alias: 'Export', content: c });
    const text = await serializeExport(await buildExport('full'));
    await deleteAllLocalData();
    const { bundle } = await parseExportFile(text);
    const report = await importBundle(bundle);
    expect(report.imported).toBe(1);
    expect((await getProfile(p.id))?.verifications).toEqual(p.verifications);
  });
});
