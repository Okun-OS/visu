/**
 * Wettbewerbe und Einträge – getrennt von Profilen gespeichert (Briefing: nur freigegebene Werte).
 */
import { CompetitionSchema, EntrySchema, type Competition, type Entry } from '@/domain/competition/competition';
import { getDb } from './db';

export async function listCompetitions(): Promise<Competition[]> {
  return (await getDb().competitions.toArray()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function putCompetition(c: Competition): Promise<Competition> {
  const parsed = CompetitionSchema.parse(c);
  await getDb().competitions.put(parsed);
  return parsed;
}

export async function deleteCompetition(id: string): Promise<void> {
  const db = getDb();
  await db.transaction('rw', db.competitions, db.entries, async () => {
    await db.entries.where('competitionId').equals(id).delete();
    await db.competitions.delete(id);
  });
}

export async function listEntries(competitionId: string): Promise<Entry[]> {
  return getDb().entries.where('competitionId').equals(competitionId).toArray();
}

export async function putEntry(e: Entry): Promise<Entry> {
  const parsed = EntrySchema.parse(e);
  await getDb().entries.put(parsed);
  return parsed;
}

export async function putEntries(es: Entry[]): Promise<void> {
  await getDb().entries.bulkPut(es.map((e) => EntrySchema.parse(e)));
}

export async function deleteEntry(id: string): Promise<void> {
  await getDb().entries.delete(id);
}

/** Lokale, pseudonyme Besitzer-ID (zufällig, nicht personenbezogen). */
export async function localOwnerId(): Promise<string> {
  const db = getDb();
  const rec = await db.meta.get('ownerId');
  if (typeof rec?.value === 'string') return rec.value;
  const { createId } = await import('@/domain/id');
  const id = createId();
  await db.meta.put({ key: 'ownerId', value: id });
  return id;
}
