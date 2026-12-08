import { createId } from '@/domain/id';
import { getDb, type HistoryEvent } from './db';

const HISTORY_MAX = 200;

export async function recordHistory(e: Omit<HistoryEvent, 'id' | 'at'>, now = new Date()): Promise<void> {
  const db = getDb();
  await db.history.put({ ...e, id: createId(), at: now.toISOString() });
  const count = await db.history.count();
  if (count > HISTORY_MAX) {
    const old = await db.history.orderBy('at').limit(count - HISTORY_MAX).primaryKeys();
    await db.history.bulkDelete(old);
  }
}

export async function listHistory(limit = 30): Promise<HistoryEvent[]> {
  return getDb().history.orderBy('at').reverse().limit(limit).toArray();
}

export async function clearHistory(): Promise<void> {
  await getDb().history.clear();
}
