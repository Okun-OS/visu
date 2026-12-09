import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Competition, Entry } from '@/domain/competition/competition';
import { setDbForTesting, VisuDatabase } from '@/storage/db';
import { deleteCompetition, deleteEntry, listCompetitions, listEntries, localOwnerId, putCompetition, putEntries, putEntry } from '@/storage/competitions';
import { clearCalibrations, latestCalibration, saveCalibration } from '@/storage/calibrations';
import { commitGuessTarget } from '@/storage/commitment';
import { clearHistory, listHistory, recordHistory } from '@/storage/history';
import { getProfile, saveProfile } from '@/storage/profiles';
import { defaultContent } from '@/domain/measurement/defaults';

let n = 0;
let db: VisuDatabase;
beforeEach(async () => {
  db = new VisuDatabase(`visu-comp-${n++}`);
  setDbForTesting(db);
  await db.open();
});
afterEach(() => {
  db.close();
  setDbForTesting(null);
});

const comp: Competition = {
  id: 'c1',
  schemaVersion: 1,
  ownerId: 'o',
  title: 'T',
  metric: { kind: 'length' },
  direction: 'desc',
  protocol: { state: 'erect', lengthReference: 'bonePressed', lengthPath: 'straight', primaryCircumference: 'mid', measuredBy: 'self' },
  visibility: 'private',
  participantLimit: 5,
  startAt: '2026-12-01T00:00:00.000Z',
  endAt: '2026-12-31T00:00:00.000Z',
  tiePolicy: 'shared',
  inviteCodes: [],
  status: 'active',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};
const entry = (id: string): Entry => ({
  id,
  competitionId: 'c1',
  pseudonym: id,
  consentAt: '2026-12-02T00:00:00.000Z',
  submittedValue: 130,
  provenance: 'selfReported',
  protocol: comp.protocol,
  submittedAt: '2026-12-02T00:00:00.000Z',
});

describe('Wettbewerbsspeicher', () => {
  it('Speichern, Auflisten, Einträge, Löschen inkl. Einträgen', async () => {
    await putCompetition(comp);
    await putEntries([entry('a'), entry('b')]);
    await putEntry(entry('c'));
    expect(await listCompetitions()).toHaveLength(1);
    expect(await listEntries('c1')).toHaveLength(3);
    await deleteEntry('c');
    expect(await listEntries('c1')).toHaveLength(2);
    await deleteCompetition('c1');
    expect(await listCompetitions()).toHaveLength(0);
    expect(await listEntries('c1')).toHaveLength(0);
  });

  it('Ungültige Daten werden nicht gespeichert', async () => {
    await expect(putCompetition({ ...comp, title: '' })).rejects.toThrow();
    await expect(putEntry({ ...entry('x'), submittedValue: Number.NaN })).rejects.toThrow();
  });

  it('Wettbewerbsdaten sind von Profilen getrennt (Löschen eines Wettbewerbs berührt keine Profile)', async () => {
    const p = await saveProfile({ alias: 'Privat', content: defaultContent() });
    await putCompetition(comp);
    await putEntry(entry('a'));
    await deleteCompetition('c1');
    expect(await getProfile(p.id)).toBeDefined();
    expect(JSON.stringify(await db.entries.toArray())).not.toContain(p.id);
  });

  it('Formate, Klassen, Teams und verdeckter Zielwert werden gespeichert und gelesen (ADR-0017)', async () => {
    const guess = await commitGuessTarget('c1', 142.5, 'manual');
    const c: Competition = { ...comp, format: 'guess', guess, heightClasses: { boundariesMm: [1700, 1850] }, teams: { minSize: 2 } };
    await putCompetition(c);
    await putEntry({ ...entry('a'), bodyHeightMm: 1777, team: 'Nord' });
    const [stored] = await listCompetitions();
    expect(stored).toEqual(c);
    expect(stored!.guess!.reveal).toEqual(guess.reveal);
    expect((await listEntries('c1'))[0]).toMatchObject({ bodyHeightMm: 1777, team: 'Nord' });
    // Ältere Datensätze ohne die neuen Felder bleiben lesbar
    await putCompetition({ ...comp, id: 'old' });
    expect((await listCompetitions()).find((x) => x.id === 'old')?.format).toBeUndefined();
  });

  it('Lokale Besitzer-ID ist stabil und zufällig', async () => {
    const a = await localOwnerId();
    const b = await localOwnerId();
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('Kalibrierungs- und Verlaufsspeicher', () => {
  it('Neueste Kalibrierung, Löschen', async () => {
    const ctx = { devicePixelRatio: 1, screenWidth: 1, screenHeight: 1, viewportScale: 1 };
    await saveCalibration(3.7, 'card', ctx, new Date('2026-12-01'));
    await saveCalibration(3.9, 'ruler', ctx, new Date('2026-12-02'));
    expect((await latestCalibration())?.pixelsPerMm).toBe(3.9);
    await expect(saveCalibration(-1, 'card', ctx)).rejects.toThrow();
    await clearCalibrations();
    expect(await latestCalibration()).toBeUndefined();
  });

  it('Verlauf ist begrenzt und löschbar', async () => {
    for (let i = 0; i < 205; i++) await recordHistory({ kind: 'profile-opened', refId: String(i), label: 'x' }, new Date(2026, 0, 1, 0, 0, i));
    expect(await db.history.count()).toBe(200);
    expect((await listHistory(1))[0]?.refId).toBe('204');
    await clearHistory();
    expect(await db.history.count()).toBe(0);
  });
});
