/**
 * Profil-Repository. Validiert jedes Profil vor dem Schreiben (Zod) und protokolliert den Verlauf.
 */
import { createId } from '@/domain/id';
import { ProfileSchema, type Profile, type ProfileContent } from '@/domain/measurement/schema';
import { newProfile } from '@/domain/measurement/defaults';
import { pruneStaleVerifications } from '@/domain/verification/evidence';
import { getDb } from './db';
import { recordHistory } from './history';

export async function listProfiles(): Promise<Profile[]> {
  const all = await getDb().profiles.toArray();
  return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getProfile(id: string): Promise<Profile | undefined> {
  return getDb().profiles.get(id);
}

/**
 * Legt ein Profil an oder aktualisiert es. Gibt das gespeicherte Profil zurück.
 * `tags` (optional) ersetzt die Schlagwörter, z. B. „community“ bei aus der Community übernommenen Karten.
 */
export async function saveProfile(input: { id?: string | null; alias: string; content: ProfileContent; tags?: string[] }, now = new Date()): Promise<Profile> {
  const db = getDb();
  const existing = input.id ? await db.profiles.get(input.id) : undefined;
  const base = existing ?? newProfile(input.id ?? createId(), input.alias, now, input.content);
  // Nachweise kommen ausschließlich aus dem Inhalt (nie aus dem alten Stand); veraltete werden nicht gespeichert.
  const { verifications: _previous, ...baseRest } = base;
  const content = structuredClone(input.content);
  pruneStaleVerifications(content);
  const profile: Profile = ProfileSchema.parse({
    ...baseRest,
    ...content,
    alias: input.alias,
    ...(input.tags ? { tags: input.tags } : {}),
    updatedAt: now.toISOString(),
  });
  await db.profiles.put(profile);
  await recordHistory({ kind: 'profile-saved', refId: profile.id, label: profile.alias }, now);
  return profile;
}

/** Kopie eines Profils; `copyWord` ist das Wort im Namenszusatz (Sprache der Oberfläche). */
export async function duplicateProfile(id: string, now = new Date(), copyWord = 'Kopie'): Promise<Profile | undefined> {
  const p = await getProfile(id);
  if (!p) return undefined;
  const copy: Profile = { ...structuredClone(p), id: createId(), alias: `${p.alias} (${copyWord})`.slice(0, 60), createdAt: now.toISOString(), updatedAt: now.toISOString(), favorite: false };
  await getDb().profiles.put(ProfileSchema.parse(copy));
  return copy;
}

export async function toggleFavorite(id: string): Promise<void> {
  const db = getDb();
  const p = await db.profiles.get(id);
  if (p) await db.profiles.update(id, { favorite: !p.favorite });
}

export async function renameProfile(id: string, alias: string, now = new Date()): Promise<void> {
  const trimmed = alias.trim();
  if (!trimmed) throw new Error('Alias erforderlich');
  await getDb().profiles.update(id, { alias: trimmed.slice(0, 60), updatedAt: now.toISOString() });
}

/** Löscht ein Profil inklusive Verlaufseinträgen und Verweisen in Vergleichen. */
export async function deleteProfile(id: string): Promise<void> {
  const db = getDb();
  await db.transaction('rw', db.profiles, db.history, db.comparisons, async () => {
    await db.profiles.delete(id);
    await db.history.where('refId').equals(id).delete();
    const comps = await db.comparisons.toArray();
    for (const c of comps) {
      if (!c.profileIds.includes(id)) continue;
      const profileIds = c.profileIds.filter((p) => p !== id);
      if (profileIds.length === 0) await db.comparisons.delete(c.id);
      else
        await db.comparisons.put({
          ...c,
          profileIds,
          ...(c.baselineProfileId === id ? { baselineProfileId: profileIds[0] } : {}),
        });
    }
  });
}
