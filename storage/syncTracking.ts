/**
 * Änderungsprotokoll für die verschlüsselte Synchronisation (ADR-0020).
 *
 * Eine Dexie-Middleware vermerkt jede Schreib- und Löschoperation auf den synchronisierten Tabellen in `syncLog`
 * (Schlüssel, Änderungszeit, gelöscht ja/nein) – **in derselben Transaktion**, also atomar mit der Änderung. So erfasst
 * die Synchronisation auch Änderungen, die nicht über die Repository-Funktionen laufen (Import, Favorit, Umbenennen,
 * Verweise beim Löschen). Löschungen bleiben als Grabsteine im Protokoll, bis sie verfallen.
 *
 * Die Änderungszeit läuft nie rückwärts und nie hinter Änderungen zurück, die bereits von anderen Geräten bekannt sind
 * (`observeTime`) – eine spätere Änderung auf diesem Gerät gewinnt damit auch bei leicht nachgehender Uhr.
 */
import type { DBCore, DBCoreMutateRequest, DBCoreMutateResponse, DBCoreTable, Middleware } from 'dexie';
import { recordKey } from '@/domain/sync/vault';

export const SYNC_LOG_TABLE = 'syncLog';
/** Dexie-Tabellen, deren Änderungen synchronisiert werden (Einstellungen kommen aus localStorage). */
export const TRACKED_TABLES = ['profiles', 'comparisons', 'competitions', 'entries'] as const;
export type TrackedTable = (typeof TRACKED_TABLES)[number];

export function isTrackedTable(name: string): name is TrackedTable {
  return (TRACKED_TABLES as readonly string[]).includes(name);
}

/** Eintrag des Änderungsprotokolls (`key` = `<tabelle>:<id>`). */
export interface SyncLogEntry {
  key: string;
  table: string;
  id: string;
  /** Änderungszeit (ms seit 1970). */
  mt: number;
  deleted: boolean;
}

let lastStamp = 0;

/** Neue Änderungszeit: aktuelle Uhrzeit, aber streng monoton und nie vor bereits bekannten Änderungen. */
export function stamp(now = Date.now()): number {
  lastStamp = Math.max(now, lastStamp + 1);
  return lastStamp;
}

/** Bekannte Änderungszeit (z. B. eines anderen Geräts) berücksichtigen. */
export function observeTime(mt: number): void {
  if (mt > lastStamp) lastStamp = mt;
}

type Listener = (table: string) => void;
const listeners = new Set<Listener>();

/** Benachrichtigung bei jeder protokollierten Änderung (Auslöser für das verzögerte Hochladen). */
export function onTrackedChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notify(table: string): void {
  for (const fn of listeners) {
    try {
      fn(table);
    } catch {
      /* Beobachter dürfen Schreibvorgänge nie stören */
    }
  }
}

function primaryKeyOf(table: DBCoreTable, value: unknown): unknown {
  const extract = table.schema.primaryKey.extractKey;
  return extract ? extract(value) : (value as { id?: unknown } | null)?.id;
}

async function trackedMutate(down: DBCore, table: DBCoreTable, req: DBCoreMutateRequest): Promise<DBCoreMutateResponse> {
  let keys: unknown[];
  let deleted: boolean;
  if (req.type === 'deleteRange') {
    // Bereichslöschung (z. B. `clear()`): betroffene Schlüssel vorher in derselben Transaktion ermitteln
    const found = await table.query({ trans: req.trans, values: false, query: { index: table.schema.primaryKey, range: req.range } });
    keys = found.result;
    deleted = true;
  } else if (req.type === 'delete') {
    keys = req.keys;
    deleted = true;
  } else {
    keys = req.keys ?? req.values.map((v) => primaryKeyOf(table, v));
    deleted = false;
  }
  const res = await table.mutate(req);
  const ok = keys.filter((k, i) => k !== undefined && k !== null && !(i in res.failures));
  if (ok.length > 0) {
    const mt = stamp();
    const values: SyncLogEntry[] = ok.map((k) => ({ key: recordKey(table.name, String(k)), table: table.name, id: String(k), mt, deleted }));
    await down.table(SYNC_LOG_TABLE).mutate({ trans: req.trans, type: 'put', values });
    notify(table.name);
  }
  return res;
}

/**
 * Middleware: erweitert Schreibtransaktionen auf synchronisierten Tabellen um `syncLog` und protokolliert dort
 * jede Änderung. Nur für `VisuDatabase` (Schema ab Version 2).
 */
export const syncTrackingMiddleware: Middleware<DBCore> = {
  stack: 'dbcore',
  name: 'VisuSyncTracking',
  create(down) {
    const hasLog = down.schema.tables.some((t) => t.name === SYNC_LOG_TABLE);
    return {
      ...down,
      transaction(stores, mode, options) {
        const extend = hasLog && mode === 'readwrite' && !stores.includes(SYNC_LOG_TABLE) && stores.some(isTrackedTable);
        return down.transaction(extend ? [...stores, SYNC_LOG_TABLE] : stores, mode, options);
      },
      table(name) {
        const table = down.table(name);
        if (!hasLog || !isTrackedTable(name)) return table;
        return { ...table, mutate: (req: DBCoreMutateRequest) => trackedMutate(down, table, req) };
      },
    };
  },
};
