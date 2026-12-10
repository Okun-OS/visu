/**
 * Kontoabläufe (Registrierung, Anmeldung, Entsperren, Passwortwechsel, Löschen) – verbindet API und Kryptografie.
 * Das Passwort wird nur hier verarbeitet und nie gesendet oder gespeichert.
 */
import { KDF_ITERATIONS, type Me, type RecoveryData } from '@/domain/online/contract';
import type { Api } from './api';
import {
  deriveAuthSecret,
  deriveCredentials,
  deriveKeyEncryptionKey,
  deriveRecoveryCredentials,
  generateKeyPair,
  generateRecoveryKey,
  importPrivateKey,
  MIN_KDF_ITERATIONS,
  parseRecoveryKey,
  randomSalt,
  sealPrivateKey,
  unsealPrivateJwk,
  unsealPrivateKey,
} from './crypto';

export interface Session {
  me: Me;
  privateKey: CryptoKey;
  /** Neuer Wiederherstellungsschlüssel (nur nach Registrierung bzw. Wiederherstellung) – einmal anzeigen, nie speichern. */
  recoveryKey?: string;
}

export interface RecoveryBundle {
  /** Anzeige-Text (`XXXX-XXXX-…`), nur zum einmaligen Anzeigen. */
  key: string;
  /** Für den Server: Verifizierer und mit dem Wiederherstellungsschlüssel versiegelter privater Schlüssel. */
  data: RecoveryData;
}

/** Neuer Wiederherstellungsschlüssel für einen privaten Schlüssel (JWK). */
export async function createRecovery(privateJwk: JsonWebKey): Promise<RecoveryBundle> {
  const { key, bytes } = generateRecoveryKey();
  try {
    const { authSecret, kek } = await deriveRecoveryCredentials(bytes);
    return { key, data: { authSecret, encryptedPrivateKey: await sealPrivateKey(kek, privateJwk) } };
  } finally {
    bytes.fill(0);
  }
}

/**
 * Iterationszahl aus `prelogin`, aber nie unter dem Mindestwert (kein Herabstufen durch den Server).
 * Die Registrierung verwendet `KDF_ITERATIONS`; der Server muss diesen Wert in `prelogin` zurückgeben.
 */
export function effectiveIterations(serverIterations: number | undefined): number {
  return Math.max(MIN_KDF_ITERATIONS, serverIterations ?? KDF_ITERATIONS);
}

export interface RegisterInput {
  pseudonym: string;
  password: string;
  consents: { terms: true; sensitiveData: true; adult: true; ageDeclaration?: string };
  ageVerificationToken?: string;
  /** Einladungscode der geschlossenen Beta (nur wenn der Server ihn verlangt). */
  registrationCode?: string;
}

export async function register(api: Api, input: RegisterInput, iterations: number = KDF_ITERATIONS): Promise<Session> {
  const authSalt = randomSalt();
  const encSalt = randomSalt();
  const [{ authSecret, kek }, keys] = await Promise.all([deriveCredentials(input.password, { authSalt, encSalt }, iterations), generateKeyPair()]);
  const [encryptedPrivateKey, recovery] = await Promise.all([sealPrivateKey(kek, keys.privateJwk), createRecovery(keys.privateJwk)]);
  const registered = await api.register({
    pseudonym: input.pseudonym,
    authSecret,
    authSalt,
    encSalt,
    publicKey: keys.publicJwk,
    encryptedPrivateKey,
    consents: input.consents,
    ...(input.ageVerificationToken ? { ageVerificationToken: input.ageVerificationToken } : {}),
    ...(input.registrationCode ? { registrationCode: input.registrationCode } : {}),
    recovery: recovery.data,
  });
  // Liefert die Registrierung keine Kontodaten (bzw. keine Sitzung), regulär anmelden.
  const me = registered ?? (await api.login({ pseudonym: input.pseudonym, authSecret })) ?? (await api.me());
  const privateKey = await importPrivateKey(keys.privateJwk);
  return { me, privateKey, recoveryKey: recovery.key };
}

export async function login(api: Api, pseudonym: string, password: string): Promise<Session> {
  const pre = await api.prelogin(pseudonym);
  const iterations = effectiveIterations(pre.iterations);
  const { authSecret, kek } = await deriveCredentials(password, pre, iterations);
  const me = (await api.login({ pseudonym, authSecret })) ?? (await api.me());
  const privateKey = await unsealPrivateKey(kek, me.keys.encryptedPrivateKey);
  return { me, privateKey };
}

/** Nach einem Neuladen: privaten Schlüssel mit dem Passwort entsiegeln (kein Netzverkehr außer `me`). */
export async function unlock(me: Me, password: string): Promise<CryptoKey> {
  const kek = await deriveKeyEncryptionKey(password, me.keys.encSalt, KDF_ITERATIONS);
  return unsealPrivateKey(kek, me.keys.encryptedPrivateKey);
}

/** `authSecret` des aktuellen Passworts (für Passwortwechsel und Kontolöschung). */
export async function currentAuthSecret(api: Api, pseudonym: string, password: string): Promise<string> {
  const pre = await api.prelogin(pseudonym);
  return deriveAuthSecret(password, pre.authSalt, effectiveIterations(pre.iterations));
}

/** Passwortwechsel: neue Salze, neues authSecret, privater Schlüssel neu versiegelt (Schlüsselpaar bleibt). */
export async function changePassword(api: Api, me: Me, oldPassword: string, newPassword: string): Promise<void> {
  const pre = await api.prelogin(me.user.pseudonym);
  const iterations = effectiveIterations(pre.iterations);
  const [authSecret, oldKek] = await Promise.all([deriveAuthSecret(oldPassword, pre.authSalt, iterations), deriveKeyEncryptionKey(oldPassword, me.keys.encSalt, iterations)]);
  const privateJwk = await unsealPrivateJwk(oldKek, me.keys.encryptedPrivateKey);
  const newAuthSalt = randomSalt();
  const newEncSalt = randomSalt();
  const fresh = await deriveCredentials(newPassword, { authSalt: newAuthSalt, encSalt: newEncSalt }, iterations);
  const encryptedPrivateKey = await sealPrivateKey(fresh.kek, privateJwk);
  await api.changePassword({ authSecret, newAuthSecret: fresh.authSecret, newAuthSalt, newEncSalt, encryptedPrivateKey });
}

export async function deleteAccount(api: Api, me: Me, password: string): Promise<void> {
  const authSecret = await currentAuthSecret(api, me.user.pseudonym, password);
  await api.deleteMe({ authSecret });
}

/**
 * Neuen Wiederherstellungsschlüssel hinterlegen (ersetzt den alten): Der private Schlüssel wird mit dem Passwort entsiegelt
 * (falsches Passwort → `wrong_password`, ohne Anfrage an den Server) und mit dem neuen Wiederherstellungsschlüssel versiegelt.
 */
export async function setupRecovery(api: Api, me: Me, password: string): Promise<{ me: Me; recoveryKey: string }> {
  const pre = await api.prelogin(me.user.pseudonym);
  const iterations = effectiveIterations(pre.iterations);
  const [authSecret, kek] = await Promise.all([deriveAuthSecret(password, pre.authSalt, iterations), deriveKeyEncryptionKey(password, me.keys.encSalt, iterations)]);
  const privateJwk = await unsealPrivateJwk(kek, me.keys.encryptedPrivateKey);
  const recovery = await createRecovery(privateJwk);
  const updated = (await api.setRecovery({ authSecret, recovery: recovery.data })) ?? (await api.me());
  return { me: updated, recoveryKey: recovery.key };
}

/**
 * „Passwort vergessen?“: Pseudonym + Wiederherstellungsschlüssel + neues Passwort. Der Server prüft den Schlüssel und liefert
 * den damit versiegelten privaten Schlüssel; die App versiegelt ihn mit dem neuen Passwort neu (das Schlüsselpaar bleibt –
 * Nachrichten bleiben lesbar) und hinterlegt einen **neuen** Wiederherstellungsschlüssel. Danach ist die Person angemeldet.
 * Ungültige Eingabe → `CryptoFailure('invalid_input')`; falscher Schlüssel oder unbekanntes Pseudonym → `ApiError('unauthorized')`.
 */
export async function recoverAccount(api: Api, pseudonym: string, recoveryKey: string, newPassword: string): Promise<Session & { recoveryKey: string }> {
  const bytes = parseRecoveryKey(recoveryKey);
  let recoveryAuth: string;
  let recoveryKek: CryptoKey;
  try {
    ({ authSecret: recoveryAuth, kek: recoveryKek } = await deriveRecoveryCredentials(bytes));
  } finally {
    bytes.fill(0);
  }
  const { encryptedPrivateKey: sealedByRecovery } = await api.recover({ pseudonym, recoveryAuth });
  const privateJwk = await unsealPrivateJwk(recoveryKek, sealedByRecovery);
  const newAuthSalt = randomSalt();
  const newEncSalt = randomSalt();
  const [fresh, recovery] = await Promise.all([deriveCredentials(newPassword, { authSalt: newAuthSalt, encSalt: newEncSalt }, KDF_ITERATIONS), createRecovery(privateJwk)]);
  const encryptedPrivateKey = await sealPrivateKey(fresh.kek, privateJwk);
  const me =
    (await api.recoverReset({ pseudonym, recoveryAuth, newAuthSecret: fresh.authSecret, newAuthSalt, newEncSalt, encryptedPrivateKey, recovery: recovery.data })) ??
    (await api.me());
  const privateKey = await importPrivateKey(privateJwk);
  return { me, privateKey, recoveryKey: recovery.key };
}
