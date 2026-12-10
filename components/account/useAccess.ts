'use client';
/**
 * Kontomodus in React: Ist die App gesperrt (nur „Modell bauen“) oder offen? Siehe `computeAccess` in
 * `online/serverInfo.ts`. Bis zur Hydration gilt `loading` (statischer Export kennt weder Sitzung noch Server).
 */
import { useHydrated } from '@/components/shell/useHydrated';
import { computeAccess, HOSTED, useServerInfoStore, type AccessState } from '@/online/serverInfo';
import { useOnline } from '@/online/session';

export function useAccess(): AccessState {
  const hydrated = useHydrated();
  const enabled = useOnline((s) => s.enabled);
  const serverUrl = useOnline((s) => s.serverUrl);
  const session = useOnline((s) => s.status);
  const infoUrl = useServerInfoStore((s) => s.serverUrl);
  const accountRequired = useServerInfoStore((s) => s.accountRequired);
  const status = useServerInfoStore((s) => s.status);
  if (!hydrated) return { accountMode: HOSTED, access: 'loading' };
  return computeAccess({ hosted: HOSTED, enabled, serverUrl, info: { serverUrl: infoUrl, accountRequired, status }, session });
}

/** Nur das Kennzeichen „Kontomodus“ (z. B. für die Sprache vor der Registrierung). */
export function useAccountMode(): boolean {
  return useAccess().accountMode;
}
