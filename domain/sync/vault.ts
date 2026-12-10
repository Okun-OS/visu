/**
 * Inhalt und Zusammenführung des verschlüsselten Datentresors (ADR-0020). Rein und deterministisch – ohne Dexie,
 * ohne Netz, ohne Kryptografie (die liegt in `online/vaultCrypto.ts`).
 *
 * Ein Stand („Schnappschuss“) ist eine Liste von Datensätzen `{ table, id, mt, deleted?, data? }`:
 * - `mt` = Änderungszeit (ms seit 1970, Uhr des ändernden Geräts, nie rückwärts, siehe `storage/syncTracking.ts`),
 * - `deleted` = Grabstein (Löschung), damit eine Löschung auf allen Geräten ankommt.
 *
 * Zusammenführung je Datensatz: **letzte Änderung gewinnt** (größeres `mt`). Bei gleicher Zeit gilt der Server-Stand
 * (konvergiert ohne Hin und Her). Ein **Konflikt** liegt vor, wenn beide Seiten denselben Datensatz seit dem letzten
 * Abgleich unterschiedlich geändert haben – er wird automatisch nach derselben Regel aufgelöst und nur gezählt.
 * Unbekannte Tabellen (neuere App-Version) bleiben unverändert erhalten. Grabsteine verfallen nach
 * `TOMBSTONE_TTL_MS`.
 */
import { z } from 'zod';

/** Synchronisierte Bereiche. Kalibrierungen (gerätespezifisch) und der Verlauf bleiben lokal. */
export const SYNC_TABLES = ['profiles', 'comparisons', 'competitions', 'entries', 'settings'] as const;
export type SyncTable = (typeof SYNC_TABLES)[number];
/** Die Einstellungen sind ein einzelner Datensatz. */
export const SETTINGS_RECORD_ID = 'app';

export const VAULT_SNAPSHOT_FORMAT = 'visu-vault';
export const VAULT_SNAPSHOT_VERSION = 1;
const DAY = 24 * 60 * 60 * 1000;
/** Grabsteine werden nach einem Jahr entfernt (ein länger getrenntes Gerät kann Gelöschtes zurückbringen). */
export const TOMBSTONE_TTL_MS = 365 * DAY;

export const VaultRecordSchema = z.object({
  /** Freier Text statt Aufzählung: Bereiche neuerer App-Versionen bleiben erhalten. */
  table: z.string().min(1).max(40),
  id: z.string().min(1).max(200),
  mt: z.number().int().min(0),
  deleted: z.literal(true).optional(),
  data: z.unknown().optional(),
});
export type VaultRecord = z.infer<typeof VaultRecordSchema>;

export const VaultSnapshotSchema = z.object({
  format: z.literal(VAULT_SNAPSHOT_FORMAT),
  formatVersion: z.number().int().min(1),
  writtenAt: z.string().max(40),
  records: z.array(VaultRecordSchema),
});
export type VaultSnapshot = z.infer<typeof VaultSnapshotSchema>;

export type SnapshotErrorCode = 'invalid' | 'tooNew';
export class SnapshotError extends Error {
  constructor(readonly code: SnapshotErrorCode) {
    super(code);
    this.name = 'SnapshotError';
  }
}

export function recordKey(table: string, id: string): string {
  return `${table}:${id}`;
}

export function isSyncTable(table: string): table is SyncTable {
  return (SYNC_TABLES as readonly string[]).includes(table);
}

/** JSON mit sortierten Schlüsseln (ohne `undefined`-Felder) – für Inhaltsvergleiche unabhängig von der Reihenfolge. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map((v) => (v === undefined ? 'null' : stableStringify(v))).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const parts: string[] = [];
  for (const k of Object.keys(obj).sort()) {
    const v = obj[k];
    if (v === undefined || typeof v === 'function') continue;
    parts.push(`${JSON.stringify(k)}:${stableStringify(v)}`);
  }
  return `{${parts.join(',')}}`;
}

/** Gleicher Inhalt (Löschstatus und Daten), unabhängig von `mt`. */
export function sameContent(a: VaultRecord, b: VaultRecord): boolean {
  if (!!a.deleted !== !!b.deleted) return false;
  return a.deleted ? true : stableStringify(a.data) === stableStringify(b.data);
}

export function buildSnapshot(records: readonly VaultRecord[], now: Date): VaultSnapshot {
  return { format: VAULT_SNAPSHOT_FORMAT, formatVersion: VAULT_SNAPSHOT_VERSION, writtenAt: now.toISOString(), records: [...records] };
}

/** Liest einen entschlüsselten Stand. Unbekanntes Format → `invalid`, neuere Version → `tooNew` (nichts überschreiben). */
export function parseSnapshot(json: string): VaultSnapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new SnapshotError('invalid');
  }
  const version = (raw as { formatVersion?: unknown } | null)?.formatVersion;
  if (typeof version === 'number' && version > VAULT_SNAPSHOT_VERSION) throw new SnapshotError('tooNew');
  const parsed = VaultSnapshotSchema.safeParse(raw);
  if (!parsed.success) throw new SnapshotError('invalid');
  return parsed.data;
}

export interface MergeInput {
  /** Lokaler Stand: vorhandene Datensätze und lokale Grabsteine. */
  local: readonly VaultRecord[];
  /** Stand im Tresor. */
  remote: readonly VaultRecord[];
  /** `mt` je Schlüssel beim letzten erfolgreichen Abgleich (Konflikterkennung); fehlt beim ersten Abgleich. */
  base?: Readonly<Record<string, number>>;
  /** Jetzt (ms) – für das Verfallen von Grabsteinen. */
  now: number;
  tombstoneTtlMs?: number;
}

export interface MergeConflict {
  key: string;
  table: string;
  id: string;
  winner: 'local' | 'remote';
}

export interface MergeResult {
  /** Zusammengeführter Stand (nach Schlüssel sortiert). */
  merged: VaultRecord[];
  /** Datensätze des Servers, die lokal geschrieben bzw. gelöscht werden müssen. */
  apply: VaultRecord[];
  /** Schlüssel verfallener Grabsteine (lokal aus dem Änderungsprotokoll entfernen). */
  pruned: string[];
  /** Der zusammengeführte Stand weicht vom Server ab → hochladen. */
  push: boolean;
  conflicts: MergeConflict[];
  /** Größte bekannte Änderungszeit (damit die lokale Uhr nie hinter bekannte Änderungen zurückfällt). */
  maxMt: number;
}

function byKey(records: readonly VaultRecord[]): Map<string, VaultRecord> {
  const m = new Map<string, VaultRecord>();
  for (const r of records) m.set(recordKey(r.table, r.id), r);
  return m;
}

/**
 * Führt lokalen Stand und Tresor zusammen (siehe Modulbeschreibung). Kommutativ im Ergebnis: Zwei Geräte, die
 * nacheinander zusammenführen, erhalten denselben Stand.
 */
export function mergeVault(input: MergeInput): MergeResult {
  const ttl = input.tombstoneTtlMs ?? TOMBSTONE_TTL_MS;
  const local = byKey(input.local);
  const remote = byKey(input.remote);
  const keys = [...new Set([...local.keys(), ...remote.keys()])].sort();
  const merged: VaultRecord[] = [];
  const apply: VaultRecord[] = [];
  const pruned: string[] = [];
  const conflicts: MergeConflict[] = [];
  let push = false;
  let maxMt = 0;

  const changed = (key: string, r: VaultRecord) => input.base?.[key] === undefined || input.base[key] !== r.mt;

  for (const key of keys) {
    const l = local.get(key);
    const r = remote.get(key);
    maxMt = Math.max(maxMt, l?.mt ?? 0, r?.mt ?? 0);
    let win: VaultRecord;
    let fromLocal: boolean;
    if (l && !r) {
      win = l;
      fromLocal = true;
    } else if (r && !l) {
      win = r;
      fromLocal = false;
    } else {
      const lr = l!;
      const rr = r!;
      // Gleiche Zeit: Server-Stand gilt (keine Pendelbewegung zwischen Geräten)
      fromLocal = lr.mt > rr.mt;
      win = fromLocal ? lr : rr;
      // Konflikt nur, wenn beide Seiten seit dem letzten Abgleich verschieden geändert haben (mt 0 = nie geändert)
      if (lr.mt > 0 && rr.mt > 0 && changed(key, lr) && changed(key, rr) && !sameContent(lr, rr)) {
        conflicts.push({ key, table: win.table, id: win.id, winner: fromLocal ? 'local' : 'remote' });
      }
    }
    if (win.deleted && win.mt < input.now - ttl) {
      // Verfallener Grabstein: entfernen; der Server-Stand ändert sich, wenn dort noch etwas steht
      pruned.push(key);
      if (r) push = true;
      if (!fromLocal && l && !l.deleted) apply.push(win);
      continue;
    }
    merged.push(win);
    if (fromLocal) push = true;
    else if (!l || l.mt !== win.mt || !sameContent(l, win)) apply.push(win);
  }
  return { merged, apply, pruned, push, conflicts, maxMt };
}

/** Index `Schlüssel → mt` eines Stands (Grundlage des nächsten Abgleichs). */
export function snapshotIndex(records: readonly VaultRecord[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of records) out[recordKey(r.table, r.id)] = r.mt;
  return out;
}

/** Gibt es lokale Änderungen gegenüber dem letzten Abgleich? */
export function hasLocalChanges(local: readonly VaultRecord[], base: Readonly<Record<string, number>> | undefined): boolean {
  if (!base) return local.length > 0;
  return local.some((r) => base[recordKey(r.table, r.id)] !== r.mt);
}
