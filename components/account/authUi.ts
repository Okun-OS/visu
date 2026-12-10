'use client';
/**
 * Zustand der Konto-Oberfläche (nur im Arbeitsspeicher, nie persistiert):
 * - Anmelde-/Registrierungsdialog aus der Kopfzeile (mit optionalem Anlass, z. B. „Speichern“),
 * - einmalige Anzeige eines neuen Wiederherstellungsschlüssels (nach Registrierung, Zurücksetzen oder Erneuern),
 * - danach ggf. das Angebot „Mein Modell übernehmen“.
 * Dazu die gemeinsamen Abschlussschritte einer Anmeldung.
 */
import { create } from 'zustand';
import type { Session } from '@/online/account';
import { loadBlocks } from '@/online/actions';
import { useOnline } from '@/online/session';
import { useBuilder } from '@/state/builder';
import { useEditor } from '@/state/editor';
import { saveProfile } from '@/storage/profiles';

export type AuthMode = 'login' | 'register' | 'recover';
export type AuthReason = 'save' | 'locked';
export type RecoveryOrigin = 'register' | 'recover' | 'renew';

interface AuthUiState {
  dialog: { mode: AuthMode; reason: AuthReason | null } | null;
  /** Neuer Wiederherstellungsschlüssel zur einmaligen Anzeige. */
  recovery: { key: string; pseudonym: string; origin: RecoveryOrigin } | null;
  /** Nach der Registrierung: Modell aus „Modell bauen“ übernehmen? */
  offerTakeover: boolean;
  openAuth: (mode: AuthMode, reason?: AuthReason | null) => void;
  closeAuth: () => void;
  showRecovery: (key: string, pseudonym: string, origin: RecoveryOrigin) => void;
  /** Schlüssel bestätigt: ausblenden und ggf. das Übernehmen anbieten. */
  confirmRecovery: () => void;
  closeTakeover: () => void;
}

export const useAuthUi = create<AuthUiState>()((set, get) => ({
  dialog: null,
  recovery: null,
  offerTakeover: false,
  openAuth: (mode, reason = null) => set({ dialog: { mode, reason } }),
  closeAuth: () => set({ dialog: null }),
  showRecovery: (key, pseudonym, origin) => set({ recovery: { key, pseudonym, origin } }),
  confirmRecovery: () => {
    const origin = get().recovery?.origin;
    set({ recovery: null, offerTakeover: origin === 'register' && useBuilder.getState().changed });
  },
  closeTakeover: () => set({ offerTakeover: false }),
}));

/**
 * Gemeinsamer Abschluss von Anmeldung, Registrierung und Zurücksetzen: Konto und entsiegelten Schlüssel übernehmen;
 * ein neuer Wiederherstellungsschlüssel wird einmal angezeigt.
 */
export function applySession(session: Session, origin: 'login' | 'register' | 'recover'): void {
  const s = useOnline.getState();
  s.setMe(session.me);
  s.setPrivateKey(session.privateKey);
  void loadBlocks();
  const ui = useAuthUi.getState();
  ui.closeAuth();
  if (session.recoveryKey && origin !== 'login') ui.showRecovery(session.recoveryKey, session.me.user.pseudonym, origin);
}

/** „Mein Modell übernehmen“: Entwurf aus „Modell bauen“ als neue Person speichern und im Studio öffnen. */
export async function takeOverBuilderModel(alias: string): Promise<string> {
  const content = structuredClone(useBuilder.getState().content);
  const profile = await saveProfile({ id: null, alias, content });
  useEditor.getState().load(profile);
  return profile.alias;
}
