import { ComparisonSchema, type Comparison } from '@/domain/comparison/comparison';
import { createId } from '@/domain/id';
import { getDb } from './db';
import { recordHistory } from './history';

export async function listComparisons(): Promise<Comparison[]> {
  return (await getDb().comparisons.toArray()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function saveComparison(input: Omit<Comparison, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }, now = new Date()): Promise<Comparison> {
  const db = getDb();
  const existing = input.id ? await db.comparisons.get(input.id) : undefined;
  const c = ComparisonSchema.parse({
    ...input,
    id: input.id ?? createId(),
    createdAt: existing?.createdAt ?? now.toISOString(),
    updatedAt: now.toISOString(),
  });
  await db.comparisons.put(c);
  await recordHistory({ kind: 'comparison-opened', refId: c.id, label: c.name }, now);
  return c;
}

export async function deleteComparison(id: string): Promise<void> {
  await getDb().comparisons.delete(id);
}
