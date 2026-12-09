'use client';
/**
 * Bekannte Konten (nur im Arbeitsspeicher): So lässt sich eine Unterhaltung benennen, ohne das Pseudonym
 * der Gegenstelle in die URL zu schreiben.
 */
import { create } from 'zustand';
import type { UserSummary } from '@/domain/online/contract';

export const useKnownUsers = create<{ users: Record<string, UserSummary> }>(() => ({ users: {} }));

export function rememberUsers(list: UserSummary[]): void {
  if (list.length === 0) return;
  useKnownUsers.setState((s) => ({ users: { ...s.users, ...Object.fromEntries(list.map((u) => [u.id, u])) } }));
}
