/**
 * Zusammenführung des Datentresors (ADR-0020): letzte Änderung gewinnt je Datensatz, Grabsteine, Konflikte,
 * Verfall von Grabsteinen, Erhalt unbekannter Bereiche, Konvergenz zwischen Geräten.
 */
import { describe, expect, it } from 'vitest';
import {
  buildSnapshot,
  hasLocalChanges,
  mergeVault,
  parseSnapshot,
  recordKey,
  SnapshotError,
  snapshotIndex,
  stableStringify,
  TOMBSTONE_TTL_MS,
  type VaultRecord,
} from '@/domain/sync/vault';

const NOW = Date.parse('2027-03-01T12:00:00.000Z');
/** Änderungszeiten relativ zu „jetzt“ (kleine Zahlen = Millisekunden nach T). */
const T = NOW - 1_000_000;
const live = (id: string, mt: number, data: Record<string, unknown> = { id, alias: id }, table = 'profiles'): VaultRecord => ({ table, id, mt: mt === 0 ? 0 : T + mt, data });
const gone = (id: string, mt: number, table = 'profiles'): VaultRecord => ({ table, id, mt: T + mt, deleted: true });
const keys = (rs: VaultRecord[]) => rs.map((r) => recordKey(r.table, r.id));

describe('stableStringify', () => {
  it('ist unabhängig von der Schlüsselreihenfolge und ignoriert undefined', () => {
    expect(stableStringify({ b: 1, a: { d: [1, { y: 2, x: 1 }], c: undefined } })).toBe(stableStringify({ a: { d: [1, { x: 1, y: 2 }] }, b: 1 }));
    expect(stableStringify({ a: 1 })).not.toBe(stableStringify({ a: 2 }));
    expect(stableStringify(null)).toBe('null');
  });
});

describe('mergeVault', () => {
  it('nur lokal → hochladen; nur im Tresor → lokal übernehmen', () => {
    const r = mergeVault({ local: [live('a', 10)], remote: [live('b', 20)], now: NOW });
    expect(keys(r.merged)).toEqual(['profiles:a', 'profiles:b']);
    expect(r.push).toBe(true);
    expect(keys(r.apply)).toEqual(['profiles:b']);
    expect(r.conflicts).toEqual([]);
    expect(r.maxMt).toBe(T + 20);
  });

  it('gleicher Stand → nichts zu tun', () => {
    const r = mergeVault({ local: [live('a', 10)], remote: [live('a', 10, { alias: 'a', id: 'a' })], now: NOW });
    expect(r.push).toBe(false);
    expect(r.apply).toEqual([]);
  });

  it('letzte Änderung gewinnt (beide Richtungen)', () => {
    const newerLocal = mergeVault({ local: [live('a', 30, { v: 'lokal' })], remote: [live('a', 20, { v: 'server' })], now: NOW });
    expect(newerLocal.merged[0]!.data).toEqual({ v: 'lokal' });
    expect(newerLocal.push).toBe(true);
    expect(newerLocal.apply).toEqual([]);

    const newerRemote = mergeVault({ local: [live('a', 20, { v: 'lokal' })], remote: [live('a', 30, { v: 'server' })], now: NOW });
    expect(newerRemote.merged[0]!.data).toEqual({ v: 'server' });
    expect(newerRemote.push).toBe(false);
    expect(newerRemote.apply.map((x) => x.data)).toEqual([{ v: 'server' }]);
  });

  it('gleiche Zeit, anderer Inhalt → Server-Stand gilt (kein Hin und Her)', () => {
    const r = mergeVault({ local: [live('a', 20, { v: 'lokal' })], remote: [live('a', 20, { v: 'server' })], now: NOW });
    expect(r.merged[0]!.data).toEqual({ v: 'server' });
    expect(r.push).toBe(false);
    expect(r.apply).toHaveLength(1);
  });

  it('Löschungen als Grabsteine: neuere Löschung gewinnt, neuere Bearbeitung „belebt“ wieder', () => {
    const deletedHere = mergeVault({ local: [gone('a', 40)], remote: [live('a', 30)], now: NOW });
    expect(deletedHere.merged).toEqual([gone('a', 40)]);
    expect(deletedHere.push).toBe(true);

    const deletedElsewhere = mergeVault({ local: [live('a', 30)], remote: [gone('a', 40)], now: NOW });
    expect(deletedElsewhere.apply).toEqual([gone('a', 40)]);
    expect(deletedElsewhere.push).toBe(false);

    const editedAfterDelete = mergeVault({ local: [live('a', 50, { v: 'neu' })], remote: [gone('a', 40)], now: NOW });
    expect(editedAfterDelete.merged[0]).toMatchObject({ mt: T + 50, data: { v: 'neu' } });
    expect(editedAfterDelete.merged[0]!.deleted).toBeUndefined();
    expect(editedAfterDelete.push).toBe(true);

    // Grabstein im Tresor, lokal nichts (schon gelöscht oder nie vorhanden) → Grabstein merken
    const unknownHere = mergeVault({ local: [], remote: [gone('a', 40)], now: NOW });
    expect(unknownHere.apply).toEqual([gone('a', 40)]);
  });

  it('Konflikt nur, wenn beide Seiten seit dem letzten Abgleich verschieden geändert haben', () => {
    const base = { 'profiles:a': T + 10, 'profiles:b': T + 10, 'profiles:c': T + 10 };
    const r = mergeVault({
      local: [live('a', 20, { v: 'A-Gerät' }), live('b', 10, { v: 'alt' }), live('c', 25, { v: 'gleich' })],
      remote: [live('a', 30, { v: 'B-Gerät' }), live('b', 30, { v: 'neu' }), live('c', 30, { v: 'gleich' })],
      base,
      now: NOW,
    });
    // a: beide geändert, verschieden → Konflikt (neuere gewinnt); b: nur Server geändert; c: beide gleich geändert
    expect(r.conflicts).toEqual([{ key: 'profiles:a', table: 'profiles', id: 'a', winner: 'remote' }]);
    expect(r.merged.find((x) => x.id === 'a')!.data).toEqual({ v: 'B-Gerät' });

    const localWins = mergeVault({ local: [live('a', 40, { v: 'A' })], remote: [live('a', 30, { v: 'B' })], base, now: NOW });
    expect(localWins.conflicts.map((c) => c.winner)).toEqual(['local']);
    // Ohne Grundlage (erster Abgleich) zählen verschiedene Stände als Konflikt, unberührte (mt 0) nie
    expect(mergeVault({ local: [live('a', 40, { v: 'A' })], remote: [live('a', 30, { v: 'B' })], now: NOW }).conflicts).toHaveLength(1);
    expect(mergeVault({ local: [live('s', 0, { lang: 'en' }, 'settings')], remote: [live('s', 30, { lang: 'de' }, 'settings')], now: NOW }).conflicts).toEqual([]);
  });

  it('verfallene Grabsteine werden entfernt; die Löschung kommt trotzdem an', () => {
    // relativ zu T: älter als die Aufbewahrungsfrist
    const old = -(TOMBSTONE_TTL_MS + 1000);
    const remoteOld = mergeVault({ local: [], remote: [gone('a', old), live('b', 10)], now: NOW });
    expect(keys(remoteOld.merged)).toEqual(['profiles:b']);
    expect(remoteOld.pruned).toEqual(['profiles:a']);
    expect(remoteOld.push).toBe(true);

    const localOld = mergeVault({ local: [gone('a', old)], remote: [], now: NOW });
    expect(localOld.merged).toEqual([]);
    expect(localOld.pruned).toEqual(['profiles:a']);
    expect(localOld.push).toBe(false);

    // Lokal noch vorhanden (älter als die Löschung): löschen und Grabstein verwerfen
    const stillHere = mergeVault({ local: [live('a', old - 5000)], remote: [gone('a', old)], now: NOW });
    expect(stillHere.apply).toEqual([gone('a', old)]);
    expect(stillHere.pruned).toEqual(['profiles:a']);
    expect(stillHere.merged).toEqual([]);
  });

  it('unbekannte Bereiche (neuere App) bleiben erhalten und werden nie lokal geschrieben', () => {
    const future = live('x', 50, { neu: true }, 'zukunft');
    const r = mergeVault({ local: [live('a', 60)], remote: [future], now: NOW });
    expect(r.merged).toContainEqual(future);
    // „apply“ enthält ihn – die Speicherschicht ignoriert unbekannte Bereiche
    expect(r.apply).toEqual([future]);
  });

  it('zwei Geräte konvergieren (A gleicht ab, B gleicht ab, A gleicht ab)', () => {
    let server: VaultRecord[] = [live('p1', 10, { v: 1 }), live('p2', 10, { v: 1 })];
    let base: Record<string, number> = snapshotIndex(server);
    // A bearbeitet p1 (t=20) und legt p3 an; B löscht p2 (t=25) und bearbeitet p1 später (t=30)
    let a: VaultRecord[] = [live('p1', 20, { v: 'A' }), live('p2', 10, { v: 1 }), live('p3', 21, { v: 'neu' })];
    let b: VaultRecord[] = [live('p1', 30, { v: 'B' }), gone('p2', 25)];
    const baseA = { ...base };
    const baseB = { ...base };

    const sync = (local: VaultRecord[], b0: Record<string, number>) => {
      const r = mergeVault({ local, remote: server, base: b0, now: NOW });
      if (r.push) server = r.merged;
      const applied = new Map(local.map((x) => [recordKey(x.table, x.id), x]));
      for (const x of r.apply) applied.set(recordKey(x.table, x.id), x);
      return { local: [...applied.values()], base: snapshotIndex(r.merged), r };
    };
    const s1 = sync(a, baseA);
    a = s1.local;
    const s2 = sync(b, baseB);
    b = s2.local;
    expect(s2.r.conflicts.map((c) => c.id)).toEqual(['p1']);
    const s3 = sync(a, s1.base);
    a = s3.local;
    base = s3.base;
    const norm = (rs: VaultRecord[]) => rs.map((x) => stableStringify(x)).sort();
    expect(norm(a)).toEqual(norm(b));
    expect(norm(server)).toEqual(norm([live('p1', 30, { v: 'B' }), gone('p2', 25), live('p3', 21, { v: 'neu' })]));
    expect(hasLocalChanges(server, base)).toBe(false);
  });
});

describe('Schnappschuss', () => {
  it('liest gültige Stände, lehnt unbekannte und neuere Formate ab', () => {
    const snap = buildSnapshot([live('a', 1), gone('b', 2)], new Date(NOW));
    expect(parseSnapshot(JSON.stringify(snap)).records).toHaveLength(2);
    expect(() => parseSnapshot('kein json')).toThrow(SnapshotError);
    expect(() => parseSnapshot(JSON.stringify({ ...snap, format: 'anders' }))).toThrow('invalid');
    expect(() => parseSnapshot(JSON.stringify({ ...snap, formatVersion: 2 }))).toThrow('tooNew');
    expect(() => parseSnapshot(JSON.stringify({ ...snap, records: [{ table: 'profiles', id: 'a', mt: -1 }] }))).toThrow('invalid');
  });

  it('erkennt lokale Änderungen gegenüber der Grundlage', () => {
    const base = snapshotIndex([live('a', 1), gone('b', 2)]);
    expect(base).toEqual({ 'profiles:a': T + 1, 'profiles:b': T + 2 });
    expect(hasLocalChanges([live('a', 1), gone('b', 2)], base)).toBe(false);
    expect(hasLocalChanges([live('a', 3)], base)).toBe(true);
    expect(hasLocalChanges([live('c', 1)], base)).toBe(true);
    expect(hasLocalChanges([], undefined)).toBe(false);
    expect(hasLocalChanges([live('a', 1)], undefined)).toBe(true);
  });
});
