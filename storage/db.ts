/**
 * Lokale Datenbank (IndexedDB über Dexie, ADR-0006).
 *
 * Wichtig: IndexedDB ist **nicht verschlüsselt**. Wer Zugriff auf das Browserprofil hat,
 * kann die Daten lesen. Siehe docs/datenschutz.md.
 */
import Dexie, { type Table } from 'dexie';
import type { Calibration } from '@/domain/calibration/calibration';
import type { Comparison } from '@/domain/comparison/comparison';
import type { Competition, Entry } from '@/domain/competition/competition';
import type { Profile } from '@/domain/measurement/schema';

export interface HistoryEvent {
  id: string;
  kind: 'profile-opened' | 'profile-saved' | 'comparison-opened';
  refId: string;
  label: string;
  at: string;
}

export interface MetaRecord {
  key: string;
  value: unknown;
}

export const DB_NAME = 'visu';

export class VisuDatabase extends Dexie {
  profiles!: Table<Profile, string>;
  comparisons!: Table<Comparison, string>;
  calibrations!: Table<Calibration, string>;
  competitions!: Table<Competition, string>;
  entries!: Table<Entry, string>;
  history!: Table<HistoryEvent, string>;
  meta!: Table<MetaRecord, string>;

  constructor(name = DB_NAME) {
    super(name);
    // Schema-Version 1. Neue Versionen nur additiv mit .upgrade()-Migration (siehe storage/migrations.ts).
    this.version(1).stores({
      profiles: 'id, alias, updatedAt, provenance',
      comparisons: 'id, updatedAt',
      calibrations: 'id, timestamp',
      competitions: 'id, status, updatedAt',
      entries: 'id, competitionId, submittedAt',
      history: 'id, at, kind, refId',
      meta: 'key',
    });
  }
}

let instance: VisuDatabase | null = null;

export function getDb(): VisuDatabase {
  if (!instance) instance = new VisuDatabase();
  return instance;
}

/** Nur für Tests: eigene Instanz verwenden. */
export function setDbForTesting(db: VisuDatabase | null): void {
  instance = db;
}
