/**
 * Zustand der Online-Funktionen.
 *
 * Persistiert (localStorage `visu-online`) werden ausschließlich die Einstellungen: eingeschaltet, Server-Adresse,
 * Zeitpunkt der Einwilligung. Keine Messwerte, keine Kontodaten, keine Schlüssel.
 *
 * Nur im Arbeitsspeicher (nie persistiert): Kontoangaben (`me`), Sperrliste und der entsiegelte private
 * Nachrichtenschlüssel. Der Schlüssel wird nicht exportierbar importiert und weder in localStorage noch in
 * IndexedDB abgelegt. **Bewusste Entscheidung:** Nach einem Neuladen bleibt die Sitzung (HttpOnly-Cookie) zwar
 * angemeldet, Direktnachrichten sind aber gesperrt, bis das Passwort erneut eingegeben wird („Nachrichten
 * entsperren“). So kann niemand mit Zugriff auf das Browserprofil Nachrichten ohne Passwort lesen.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Me, UserSummary } from '@/domain/online/contract';
import { createApi, type Api } from './api';

export const ONLINE_STORAGE_KEY = 'visu-online';

export type SessionStatus = 'idle' | 'checking' | 'loggedOut' | 'loggedIn' | 'unreachable';

export interface OnlineSettings {
  enabled: boolean;
  serverUrl: string;
  /** Zeitpunkt der Einwilligung beim Einschalten (ISO). */
  consentAt: string | null;
}

export interface OnlineState extends OnlineSettings {
  status: SessionStatus;
  me: Me | null;
  /** Entsiegelter privater ECDH-Schlüssel (nicht exportierbar, nur im Arbeitsspeicher). */
  privateKey: CryptoKey | null;
  blocked: UserSummary[];
  enable: (serverUrl: string, now?: Date) => void;
  /** Schaltet aus und verwirft den lokalen Sitzungszustand (nicht die Daten auf dem Server). */
  disable: () => void;
  setStatus: (status: SessionStatus) => void;
  setMe: (me: Me | null) => void;
  setPrivateKey: (key: CryptoKey | null) => void;
  setBlocked: (blocked: UserSummary[]) => void;
  /** Abmelden bzw. Sitzung abgelaufen: Kontodaten und Schlüssel verwerfen. */
  clearSession: (status?: SessionStatus) => void;
}

const DEFAULTS: OnlineSettings = { enabled: false, serverUrl: '', consentAt: null };

/** Abgeleitete Unterhaltungsschlüssel (je Gegenstelle), nur im Arbeitsspeicher. */
export const conversationKeys = new Map<string, CryptoKey>();

export const useOnline = create<OnlineState>()(
  persist(
    (set) => ({
      ...DEFAULTS,
      status: 'idle',
      me: null,
      privateKey: null,
      blocked: [],
      enable: (serverUrl, now = new Date()) => {
        conversationKeys.clear();
        set({ enabled: true, serverUrl, consentAt: now.toISOString(), status: 'idle', me: null, privateKey: null, blocked: [] });
      },
      disable: () => {
        conversationKeys.clear();
        set({ ...DEFAULTS, status: 'idle', me: null, privateKey: null, blocked: [] });
      },
      setStatus: (status) => set({ status }),
      setMe: (me) => set(me ? { me, status: 'loggedIn' } : { me: null, privateKey: null, blocked: [], status: 'loggedOut' }),
      setPrivateKey: (privateKey) => {
        conversationKeys.clear();
        set({ privateKey });
      },
      setBlocked: (blocked) => set({ blocked }),
      clearSession: (status = 'loggedOut') => {
        conversationKeys.clear();
        set({ me: null, privateKey: null, blocked: [], status });
      },
    }),
    {
      name: ONLINE_STORAGE_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      // Nur Einstellungen – niemals `me`, Schlüssel oder Sperrliste.
      partialize: ({ enabled, serverUrl, consentAt }): OnlineSettings => ({ enabled, serverUrl, consentAt }),
    },
  ),
);

let cached: { url: string; api: Api } | null = null;

/** API-Client für die eingestellte Server-Adresse (oder `null`, wenn ausgeschaltet). */
export function getApi(): Api | null {
  const { enabled, serverUrl } = useOnline.getState();
  if (!enabled || !serverUrl) return null;
  if (cached?.url !== serverUrl) cached = { url: serverUrl, api: createApi({ serverUrl }) };
  return cached.api;
}

export function isModerator(me: Me | null): boolean {
  return me?.user.role === 'moderator' || me?.user.role === 'admin';
}
