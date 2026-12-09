/**
 * Kontoabläufe (Registrierung, Anmeldung, Entsperren, Passwortwechsel, Löschen) – verbindet API und Kryptografie.
 * Das Passwort wird nur hier verarbeitet und nie gesendet oder gespeichert.
 */
import { KDF_ITERATIONS, type Me } from '@/domain/online/contract';
import type { Api } from './api';
import {
  deriveAuthSecret,
  deriveCredentials,
  deriveKeyEncryptionKey,
  generateKeyPair,
  importPrivateKey,
  MIN_KDF_ITERATIONS,
  randomSalt,
  sealPrivateKey,
  unsealPrivateJwk,
  unsealPrivateKey,
} from './crypto';

export interface Session {
  me: Me;
  privateKey: CryptoKey;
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
  consents: { terms: true; sensitiveData: true; adult: true };
  ageVerificationToken?: string;
  /** Einladungscode der geschlossenen Beta (nur wenn der Server ihn verlangt). */
  registrationCode?: string;
}

export async function register(api: Api, input: RegisterInput, iterations: number = KDF_ITERATIONS): Promise<Session> {
  const authSalt = randomSalt();
  const encSalt = randomSalt();
  const [{ authSecret, kek }, keys] = await Promise.all([deriveCredentials(input.password, { authSalt, encSalt }, iterations), generateKeyPair()]);
  const encryptedPrivateKey = await sealPrivateKey(kek, keys.privateJwk);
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
  });
  // Liefert die Registrierung keine Kontodaten (bzw. keine Sitzung), regulär anmelden.
  const me = registered ?? (await api.login({ pseudonym: input.pseudonym, authSecret })) ?? (await api.me());
  const privateKey = await importPrivateKey(keys.privateJwk);
  return { me, privateKey };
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
