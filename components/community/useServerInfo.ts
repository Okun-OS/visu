'use client';
/**
 * Serverangaben (`GET /health`) einmal je Server-Adresse laden und teilen: Verfahren der Altersprüfung, ob die
 * Community eine Altersbestätigung verlangt, ob die Foto-Verifizierung eingeschaltet ist (ADR-0019) und der Kontomodus.
 * Gemeinsamer Speicher: `online/serverInfo.ts`.
 */
import { useEffect } from 'react';
import { useApi } from '@/online/hooks';
import type { Health } from '@/online/responses';
import { clearServerInfoCache, loadServerInfo, useServerInfoStore } from '@/online/serverInfo';

export function useServerInfo(): Health | null {
  const api = useApi();
  const url = useServerInfoStore((s) => s.serverUrl);
  const health = useServerInfoStore((s) => s.health);
  useEffect(() => {
    if (api) loadServerInfo(api).catch(() => {});
  }, [api]);
  return api && url === api.serverUrl ? health : null;
}

/** Zwischenspeicher leeren (z. B. nach Wechsel der Server-Adresse oder in Tests). */
export function clearServerInfo(): void {
  clearServerInfoCache();
}

/** Verlangt der Server eine Altersbestätigung über einen Dienst (nicht nur Selbstauskunft)? */
export function isFlowMode(mode: Health['ageVerification'] | undefined): boolean {
  return mode === 'oidc' || mode === 'provider' || mode === 'mock';
}
