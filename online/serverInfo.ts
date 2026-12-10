/**
 * Serverangaben (`GET /health`) und Kontomodus.
 *
 * - **Gehostet** (`NEXT_PUBLIC_VISU_SAME_ORIGIN=1`, z. B. Railway): App und Server unter derselben Adresse. Die
 *   Online-Funktionen sind dann automatisch an (keine Einstellung, keine Adresse); die Einwilligungen gibt es bei der
 *   Registrierung.
 * - **Kontomodus**: Meldet der verbundene Server `accountRequired: true`, ist ohne Anmeldung nur „Modell bauen“ nutzbar.
 *   Ein rein statischer Build ohne Server bleibt local-first (nichts gesperrt).
 *
 * Persistiert (localStorage `visu-server-info`) wird nur, zu welcher Adresse welcher Kontomodus zuletzt gemeldet wurde –
 * damit beim Neuladen (auch offline) nichts Gesperrtes aufblitzt. Keine Konto- oder Messdaten.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Api } from './api';
import type { Health } from './responses';
import type { SessionStatus } from './session';

export const SERVER_INFO_STORAGE_KEY = 'visu-server-info';

/** Beim Build gesetzt, wenn der Server dieselbe Adresse wie die App hat (siehe docs/deploy-railway.md). */
export const HOSTED = process.env.NEXT_PUBLIC_VISU_SAME_ORIGIN === '1';

export type InfoStatus = 'idle' | 'loading' | 'ok' | 'failed';

export interface ServerInfoState {
  /** Adresse, zu der `accountRequired` und `health` gehören. */
  serverUrl: string | null;
  /** Zuletzt gemeldeter Kontomodus dieser Adresse (`null` = unbekannt). */
  accountRequired: boolean | null;
  /** Letzte Antwort (nur im Arbeitsspeicher). */
  health: Health | null;
  status: InfoStatus;
}

export const useServerInfoStore = create<ServerInfoState>()(
  persist((): ServerInfoState => ({ serverUrl: null, accountRequired: null, health: null, status: 'idle' }), {
    name: SERVER_INFO_STORAGE_KEY,
    version: 1,
    storage: createJSONStorage(() => localStorage),
    partialize: ({ serverUrl, accountRequired }) => ({ serverUrl, accountRequired }),
  }),
);

const inflight = new Map<string, Promise<Health>>();

/** Lädt `GET /health` einmal je Adresse (gleichzeitige Aufrufe teilen sich die Anfrage) und merkt sich den Kontomodus. */
export function loadServerInfo(api: Api): Promise<Health> {
  const url = api.serverUrl;
  const cur = useServerInfoStore.getState();
  if (cur.serverUrl === url && cur.health) return Promise.resolve(cur.health);
  let p = inflight.get(url);
  if (!p) {
    if (cur.serverUrl !== url) useServerInfoStore.setState({ serverUrl: url, accountRequired: null, health: null, status: 'loading' });
    else useServerInfoStore.setState({ status: 'loading' });
    p = api.health().then(
      (health) => {
        if (useServerInfoStore.getState().serverUrl === url) useServerInfoStore.setState({ health, accountRequired: health.accountRequired === true, status: 'ok' });
        return health;
      },
      (e: unknown) => {
        inflight.delete(url);
        // Zuletzt bekannter Kontomodus bleibt (offline kein Aufblitzen gesperrter Inhalte)
        if (useServerInfoStore.getState().serverUrl === url) useServerInfoStore.setState({ status: 'failed' });
        throw e;
      },
    );
    inflight.set(url, p);
  }
  return p;
}

/** Zwischenspeicher leeren (nach Wechsel der Server-Adresse oder in Tests). Der gemerkte Kontomodus bleibt. */
export function clearServerInfoCache(): void {
  inflight.clear();
  useServerInfoStore.setState({ health: null, status: 'idle' });
}

/** Alles vergessen (Online-Funktionen ausgeschaltet). */
export function forgetServerInfo(): void {
  inflight.clear();
  useServerInfoStore.setState({ serverUrl: null, accountRequired: null, health: null, status: 'idle' });
}

export type Access = 'open' | 'loading' | 'locked';

export interface AccessInput {
  hosted: boolean;
  /** Online eingeschaltet (gehostet: automatisch) und Adresse der Sitzung. */
  enabled: boolean;
  serverUrl: string;
  info: Pick<ServerInfoState, 'serverUrl' | 'accountRequired' | 'status'>;
  session: SessionStatus;
}

export interface AccessState {
  /** Kontomodus aktiv (oder bei gehosteter App noch unbekannt, dann angenommen). */
  accountMode: boolean;
  /** `open` = alles nutzbar, `loading` = Anmeldung/Server wird geprüft, `locked` = nur „Modell bauen“. */
  access: Access;
}

/**
 * Reine Entscheidung, ob die App gesperrt ist. Gesperrt wird nur im Kontomodus und nur ohne Anmeldung. Ist der Server
 * nicht erreichbar, gilt der zuletzt gemeldete Kontomodus; bei einer gehosteten App ohne Angabe wird er angenommen.
 */
export function computeAccess(i: AccessInput): AccessState {
  const enabled = i.enabled || i.hosted;
  if (!enabled) return { accountMode: false, access: 'open' };
  const known = i.info.serverUrl !== null && i.info.serverUrl === i.serverUrl ? i.info.accountRequired : null;
  const accountMode = known === true || (known === null && i.hosted);
  if (!accountMode) return { accountMode: false, access: 'open' };
  // Gehostet, Angabe noch unterwegs: warten statt aufblitzen
  if (known === null && (i.info.status === 'idle' || i.info.status === 'loading')) return { accountMode, access: 'loading' };
  if (i.session === 'loggedIn') return { accountMode, access: 'open' };
  if (i.session === 'idle' || i.session === 'checking') return { accountMode, access: 'loading' };
  return { accountMode, access: 'locked' };
}
