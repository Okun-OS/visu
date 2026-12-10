/**
 * Sitzungsaktionen ohne React (Anmeldestatus prüfen, Sperrliste laden, abmelden, ausschalten).
 */
import { ApiError } from './api';
import { eventHub } from './events';
import { forgetServerInfo } from './serverInfo';
import { getApi, useOnline } from './session';

let pending: Promise<void> | null = null;

/** Prüft die Sitzung (`GET /me`). Mehrfache gleichzeitige Aufrufe teilen sich eine Anfrage. */
export function refreshSession(): Promise<void> {
  if (pending) return pending;
  const api = getApi();
  if (!api) return Promise.resolve();
  const store = useOnline.getState();
  if (store.status !== 'loggedIn') store.setStatus('checking');
  pending = (async () => {
    try {
      const me = await api.me();
      useOnline.getState().setMe(me);
      await loadBlocks();
    } catch (e) {
      if (e instanceof ApiError && (e.code === 'network' || e.code === 'internal' || e.code === 'invalid_response' || e.code === 'rate_limited')) {
        if (useOnline.getState().status !== 'loggedIn') useOnline.getState().setStatus('unreachable');
      } else {
        useOnline.getState().clearSession('loggedOut');
      }
    } finally {
      pending = null;
    }
  })();
  return pending;
}

export async function loadBlocks(): Promise<void> {
  const api = getApi();
  if (!api) return;
  try {
    const list = await api.blocks();
    useOnline.getState().setBlocked(list.items);
  } catch {
    /* Sperrliste ist optional für die Anzeige; der Server setzt Blockierungen ohnehin durch */
  }
}

/** Abmelden: Server-Sitzung beenden (best effort) und lokalen Zustand verwerfen. */
export async function logout(): Promise<void> {
  const api = getApi();
  eventHub.stop();
  try {
    await api?.logout();
  } catch {
    /* auch ohne Server lokal abmelden */
  }
  useOnline.getState().clearSession('loggedOut');
}

/** Ausschalten: abmelden (best effort) und lokale Online-Einstellungen entfernen. Serverdaten bleiben. */
export async function disableOnline(): Promise<void> {
  if (useOnline.getState().me) await logout();
  eventHub.stop();
  useOnline.getState().disable();
  forgetServerInfo();
}

/**
 * Gehostete App (gleiche Adresse wie der Server): Online-Funktionen ohne Einstellung einschalten. Die Einwilligungen
 * gibt es bei der Registrierung.
 */
export function attachHosted(origin: string): void {
  const s = useOnline.getState();
  if (s.enabled && s.serverUrl === origin) return;
  useOnline.setState({ enabled: true, serverUrl: origin, status: 'idle', me: null, privateKey: null, blocked: [] });
}
