'use client';
/**
 * Serverangaben (`GET /health`) einmal je Server-Adresse laden und teilen: Verfahren der Altersprüfung, ob die
 * Community eine Altersbestätigung verlangt und ob die Foto-Verifizierung eingeschaltet ist (ADR-0019).
 */
import { useEffect, useState } from 'react';
import { useApi } from '@/online/hooks';
import type { Health } from '@/online/responses';

const cache = new Map<string, Promise<Health>>();

export function useServerInfo(): Health | null {
  const api = useApi();
  const [info, setInfo] = useState<{ url: string; health: Health } | null>(null);
  useEffect(() => {
    if (!api) return;
    let alive = true;
    let p = cache.get(api.serverUrl);
    if (!p) {
      p = api.health();
      cache.set(api.serverUrl, p);
      p.catch(() => cache.delete(api.serverUrl));
    }
    p.then(
      (health) => alive && setInfo({ url: api.serverUrl, health }),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [api]);
  return api && info?.url === api.serverUrl ? info.health : null;
}

/** Zwischenspeicher leeren (z. B. nach Wechsel der Server-Adresse oder in Tests). */
export function clearServerInfo(): void {
  cache.clear();
}

/** Verlangt der Server eine Altersbestätigung über einen Dienst (nicht nur Selbstauskunft)? */
export function isFlowMode(mode: Health['ageVerification'] | undefined): boolean {
  return mode === 'oidc' || mode === 'provider' || mode === 'mock';
}
