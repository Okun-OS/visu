/**
 * Kryptografie der optionalen Online-Funktionen (ADR-0018). Ausschließlich Web Crypto API – keine eigene
 * Kryptografie, läuft im Browser und in Node ≥ 22 (`globalThis.crypto.subtle`).
 *
 * - Passwort → zwei unabhängige Werte per PBKDF2-SHA-256 (je eigenes Salz):
 *   `authSecret` (Anmeldung, 32 Bytes, base64url) und ein AES-GCM-Schlüssel (KEK), der den privaten
 *   Nachrichtenschlüssel verschlüsselt. Das Passwort selbst verlässt das Gerät nie.
 * - Nachrichtenschlüssel: ECDH P-256. Der private Schlüssel liegt beim Server nur versiegelt (AES-GCM mit KEK).
 * - Direktnachrichten: ECDH(eigener privater, öffentlicher der Gegenseite) → HKDF-SHA-256
 *   (Salz: sortiertes Paar der Konto-IDs, Info „visu-dm-v1“) → AES-GCM 256, je Nachricht zufälliger 12-Byte-IV.
 *   Absender und Empfänger werden als „Additional Authenticated Data“ gebunden: Ein Server, der die Richtung
 *   einer Nachricht vertauscht, erzeugt einen Entschlüsselungsfehler statt einer falsch zugeordneten Nachricht.
 */
import { KDF_ITERATIONS } from '@/domain/online/contract';

type Bytes = Uint8Array<ArrayBuffer>;

const subtle = (): SubtleCrypto => globalThis.crypto.subtle;
const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: true });

/** Info-String der HKDF-Ableitung für Direktnachrichten (Versionierung des Verfahrens). */
export const DM_INFO = 'visu-dm-v1';
/** Länge zufälliger Salze in Bytes. */
export const SALT_BYTES = 16;
/** Mindestanzahl PBKDF2-Iterationen; ein Server kann keine schwächere Ableitung erzwingen. */
export const MIN_KDF_ITERATIONS = KDF_ITERATIONS;

export type CryptoFailureCode = 'wrong_password' | 'decrypt_failed' | 'invalid_key' | 'invalid_input';

/** Fehler der Kryptografie-Schicht (ohne Klartext, ohne Schlüsselmaterial in der Meldung). */
export class CryptoFailure extends Error {
  constructor(readonly code: CryptoFailureCode) {
    super(code);
    this.name = 'CryptoFailure';
  }
}

// ------------------------------------------------------------------------------------------------ Base64url --

export function randomBytes(n: number): Bytes {
  return globalThis.crypto.getRandomValues(new Uint8Array(new ArrayBuffer(n)));
}

/** Bytes → base64url ohne Auffüllzeichen. */
export function toBase64Url(data: ArrayBuffer | Uint8Array): string {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** base64url (oder klassisches Base64, mit/ohne Auffüllung) → Bytes. */
export function fromBase64Url(s: string): Bytes {
  if (!/^[A-Za-z0-9+/_-]*={0,2}$/.test(s)) throw new CryptoFailure('invalid_input');
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  let bin: string;
  try {
    bin = atob(padded);
  } catch {
    throw new CryptoFailure('invalid_input');
  }
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Neues zufälliges Salz (16 Bytes, base64url). */
export function randomSalt(): string {
  return toBase64Url(randomBytes(SALT_BYTES));
}

// ---------------------------------------------------------------------------------------------- Ableitungen --

function checkIterations(iterations: number): number {
  if (!Number.isInteger(iterations) || iterations < 1) throw new CryptoFailure('invalid_input');
  return iterations;
}

async function passwordKey(password: string): Promise<CryptoKey> {
  if (typeof password !== 'string' || password.length === 0) throw new CryptoFailure('invalid_input');
  return subtle().importKey('raw', enc.encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveBits', 'deriveKey']);
}

/** `authSecret` = PBKDF2-SHA-256(Passwort, authSalt) → 32 Bytes, base64url. */
export async function deriveAuthSecret(password: string, authSalt: string, iterations: number = KDF_ITERATIONS): Promise<string> {
  const base = await passwordKey(password);
  const bits = await subtle().deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromBase64Url(authSalt), iterations: checkIterations(iterations) }, base, 256);
  return toBase64Url(bits);
}

/** Schlüssel zum Ver-/Entsiegeln des privaten Nachrichtenschlüssels: PBKDF2-SHA-256(Passwort, encSalt) → AES-GCM 256. */
export async function deriveKeyEncryptionKey(password: string, encSalt: string, iterations: number = KDF_ITERATIONS): Promise<CryptoKey> {
  const base = await passwordKey(password);
  return subtle().deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromBase64Url(encSalt), iterations: checkIterations(iterations) },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export interface DerivedCredentials {
  authSecret: string;
  kek: CryptoKey;
}

/** Beide Ableitungen (parallel). */
export async function deriveCredentials(password: string, salts: { authSalt: string; encSalt: string }, iterations: number = KDF_ITERATIONS): Promise<DerivedCredentials> {
  const [authSecret, kek] = await Promise.all([deriveAuthSecret(password, salts.authSalt, iterations), deriveKeyEncryptionKey(password, salts.encSalt, iterations)]);
  return { authSecret, kek };
}

// ------------------------------------------------------------------------------------------- Schlüsselpaare --

/** Öffentlicher Schlüssel im Vertragsformat (nur kty/crv/x/y, siehe `PublicKeyJwkSchema`). */
export interface PublicKeyJwk {
  kty: 'EC';
  crv: 'P-256';
  x: string;
  y: string;
}

export interface Sealed {
  iv: string;
  ct: string;
}

const ECDH = { name: 'ECDH', namedCurve: 'P-256' } as const;

function publicOnly(jwk: JsonWebKey): PublicKeyJwk {
  if (jwk.kty !== 'EC' || jwk.crv !== 'P-256' || typeof jwk.x !== 'string' || typeof jwk.y !== 'string') throw new CryptoFailure('invalid_key');
  return { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y };
}

function privateOnly(jwk: JsonWebKey): JsonWebKey {
  if (typeof jwk.d !== 'string') throw new CryptoFailure('invalid_key');
  return { ...publicOnly(jwk), d: jwk.d };
}

/** Neues ECDH-P-256-Schlüsselpaar. Der private Teil wird nur zum Versiegeln exportiert. */
export async function generateKeyPair(): Promise<{ publicJwk: PublicKeyJwk; privateJwk: JsonWebKey }> {
  const pair = await subtle().generateKey(ECDH, true, ['deriveBits']);
  const [pub, priv] = await Promise.all([subtle().exportKey('jwk', pair.publicKey), subtle().exportKey('jwk', pair.privateKey)]);
  return { publicJwk: publicOnly(pub), privateJwk: privateOnly(priv) };
}

/** Importiert den privaten Schlüssel **nicht exportierbar** (bleibt nur im Arbeitsspeicher). */
export async function importPrivateKey(jwk: JsonWebKey): Promise<CryptoKey> {
  try {
    return await subtle().importKey('jwk', privateOnly(jwk), ECDH, false, ['deriveBits']);
  } catch (e) {
    if (e instanceof CryptoFailure) throw e;
    throw new CryptoFailure('invalid_key');
  }
}

export async function importPublicKey(jwk: PublicKeyJwk): Promise<CryptoKey> {
  try {
    return await subtle().importKey('jwk', publicOnly(jwk as JsonWebKey), ECDH, false, []);
  } catch (e) {
    if (e instanceof CryptoFailure) throw e;
    throw new CryptoFailure('invalid_key');
  }
}

async function aesEncrypt(key: CryptoKey, plaintext: Bytes, aad?: Bytes): Promise<Sealed> {
  const iv = randomBytes(12);
  const ct = await subtle().encrypt(aad ? { name: 'AES-GCM', iv, additionalData: aad } : { name: 'AES-GCM', iv }, key, plaintext);
  return { iv: toBase64Url(iv), ct: toBase64Url(ct) };
}

async function aesDecrypt(key: CryptoKey, sealed: Sealed, failure: CryptoFailureCode, aad?: Bytes): Promise<ArrayBuffer> {
  let iv: Bytes;
  let ct: Bytes;
  try {
    iv = fromBase64Url(sealed.iv);
    ct = fromBase64Url(sealed.ct);
  } catch {
    throw new CryptoFailure(failure);
  }
  if (iv.length !== 12) throw new CryptoFailure(failure);
  try {
    return await subtle().decrypt(aad ? { name: 'AES-GCM', iv, additionalData: aad } : { name: 'AES-GCM', iv }, key, ct);
  } catch {
    throw new CryptoFailure(failure);
  }
}

/** Versiegelt den privaten Schlüssel (JWK) mit dem aus dem Passwort abgeleiteten Schlüssel. */
export async function sealPrivateKey(kek: CryptoKey, privateJwk: JsonWebKey): Promise<Sealed> {
  return aesEncrypt(kek, enc.encode(JSON.stringify(privateOnly(privateJwk))));
}

/** Entsiegelt den privaten Schlüssel als JWK (nur für das Neu-Versiegeln beim Passwortwechsel). */
export async function unsealPrivateJwk(kek: CryptoKey, sealed: Sealed): Promise<JsonWebKey> {
  const plain = await aesDecrypt(kek, sealed, 'wrong_password');
  try {
    return privateOnly(JSON.parse(dec.decode(plain)) as JsonWebKey);
  } catch {
    throw new CryptoFailure('invalid_key');
  }
}

/** Entsiegelt und importiert den privaten Schlüssel (nicht exportierbar). Falsches Passwort → `wrong_password`. */
export async function unsealPrivateKey(kek: CryptoKey, sealed: Sealed): Promise<CryptoKey> {
  return importPrivateKey(await unsealPrivateJwk(kek, sealed));
}

// ------------------------------------------------------------------------------ Wiederherstellungsschlüssel --
//
// Kontomodus („Passwort vergessen?“ ohne E-Mail): 20 Zufallsbytes (160 Bit), angezeigt als 32 Zeichen Crockford-Base32
// in Achtergruppen-Blöcken zu je vier Zeichen (`ABCD-EFGH-…`). Wegen der hohen Entropie genügt HKDF-SHA-256 (kein
// langsames PBKDF2): `authSecret` (der Server speichert scrypt davon) und ein AES-GCM-Schlüssel, mit dem der private
// Nachrichtenschlüssel zusätzlich versiegelt wird. Der Schlüssel selbst verlässt das Gerät nie.

/** Länge des Wiederherstellungsschlüssels in Bytes (160 Bit). */
export const RECOVERY_KEY_BYTES = 20;
/** Crockford-Base32 (ohne I, L, O, U – verwechslungsarm). */
const RECOVERY_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const RECOVERY_SALT = 'visu-recovery-v1';
export const RECOVERY_INFO_AUTH = 'visu-recovery-auth-v1';
export const RECOVERY_INFO_KEK = 'visu-recovery-kek-v1';

/** Bytes → Crockford-Base32 in Viererblöcken (`XXXX-XXXX-…`). */
export function encodeRecoveryKey(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += RECOVERY_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= (1 << bits) - 1;
  }
  if (bits > 0) out += RECOVERY_ALPHABET[(value << (5 - bits)) & 31];
  return out.match(/.{1,4}/g)!.join('-');
}

/** Neuer zufälliger Wiederherstellungsschlüssel (Anzeige-Text und Bytes). */
export function generateRecoveryKey(): { key: string; bytes: Bytes } {
  const bytes = randomBytes(RECOVERY_KEY_BYTES);
  return { key: encodeRecoveryKey(bytes), bytes };
}

/**
 * Eingabe → Bytes. Tolerant: Groß-/Kleinschreibung, Leerzeichen und Bindestriche egal, O→0 sowie I/L→1 (Crockford).
 * Falsche Länge oder fremde Zeichen → `invalid_input` (ohne Anfrage an den Server).
 */
export function parseRecoveryKey(input: string): Bytes {
  const clean = input
    .toUpperCase()
    .replace(/[\s-]+/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  const chars = Math.ceil((RECOVERY_KEY_BYTES * 8) / 5);
  if (clean.length !== chars) throw new CryptoFailure('invalid_input');
  const out = new Uint8Array(new ArrayBuffer(RECOVERY_KEY_BYTES));
  let bits = 0;
  let value = 0;
  let i = 0;
  for (const ch of clean) {
    const v = RECOVERY_ALPHABET.indexOf(ch);
    if (v < 0) throw new CryptoFailure('invalid_input');
    value = (value << 5) | v;
    bits += 5;
    if (bits >= 8) {
      out[i++] = (value >>> (bits - 8)) & 0xff;
      bits -= 8;
    }
    value &= (1 << bits) - 1;
  }
  return out;
}

/** Beide Ableitungen aus dem Wiederherstellungsschlüssel (HKDF-SHA-256, getrennte Info-Strings). */
export async function deriveRecoveryCredentials(keyBytes: Uint8Array): Promise<DerivedCredentials> {
  if (keyBytes.length !== RECOVERY_KEY_BYTES) throw new CryptoFailure('invalid_input');
  const base = await subtle().importKey('raw', new Uint8Array(keyBytes) as Bytes, 'HKDF', false, ['deriveBits', 'deriveKey']);
  const salt = enc.encode(RECOVERY_SALT) as Bytes;
  const [auth, kek] = await Promise.all([
    subtle().deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode(RECOVERY_INFO_AUTH) as Bytes }, base, 256),
    subtle().deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode(RECOVERY_INFO_KEK) as Bytes }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
  ]);
  return { authSecret: toBase64Url(auth), kek };
}

// ---------------------------------------------------------------------------------------- Direktnachrichten --

/** HKDF-Salz: sortiertes Paar der Konto-IDs (beide Seiten erhalten denselben Schlüssel). */
export function conversationSalt(a: string, b: string): Bytes {
  const [x, y] = [a, b].sort();
  return enc.encode(`${x}\u0000${y}`) as Bytes;
}

/** Gemeinsamer Unterhaltungsschlüssel (AES-GCM 256, nicht exportierbar). */
export async function deriveConversationKey(privateKey: CryptoKey, peerPublicJwk: PublicKeyJwk, myId: string, peerId: string): Promise<CryptoKey> {
  const peer = await importPublicKey(peerPublicJwk);
  const shared = await subtle().deriveBits({ name: 'ECDH', public: peer }, privateKey, 256);
  const hkdf = await subtle().importKey('raw', shared, 'HKDF', false, ['deriveKey']);
  return subtle().deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: conversationSalt(myId, peerId), info: enc.encode(DM_INFO) },
    hkdf,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/** Richtung einer Nachricht (Absender → Empfänger), als AAD gebunden. */
export interface MessageContext {
  from: string;
  to: string;
}

function messageAad(ctx: MessageContext | undefined): Bytes | undefined {
  return ctx ? (enc.encode(`${DM_INFO}|${ctx.from}|${ctx.to}`) as Bytes) : undefined;
}

/** Verschlüsselt eine Nachricht (zufälliger IV je Nachricht). */
export async function encryptMessage(key: CryptoKey, text: string, ctx?: MessageContext): Promise<Sealed> {
  return aesEncrypt(key, enc.encode(text) as Bytes, messageAad(ctx));
}

/** Entschlüsselt eine Nachricht; manipulierte oder fremde Nachrichten → `decrypt_failed`. */
export async function decryptMessage(key: CryptoKey, msg: Sealed, ctx?: MessageContext): Promise<string> {
  const plain = await aesDecrypt(key, msg, 'decrypt_failed', messageAad(ctx));
  try {
    return dec.decode(plain);
  } catch {
    throw new CryptoFailure('decrypt_failed');
  }
}

// --------------------------------------------------------------- Verifizierungsfotos (mehrere Empfänger) --
//
// ADR-0019: Ein Foto zur Verifizierung wird mit einem zufälligen Inhaltsschlüssel (AES-GCM 256) verschlüsselt. Die
// zusätzlichen authentifizierten Daten binden Konto, Art und Wert – vertauscht der Server Fotos zwischen Einreichungen,
// schlägt die Entschlüsselung fehl. Der Inhaltsschlüssel wird je Moderationsperson verpackt: Einmal-ECDH-Schlüssel
// (P-256) mit ihrem öffentlichen Schlüssel → HKDF-SHA-256 (Salz: Konto-ID + Moderations-ID, Info „visu-verify-v1“) →
// AES-GCM. Entschlüsseln kann nur, wer den passenden privaten Schlüssel entsperrt hat.

/** Info-String der Schlüsselverpackung für Verifizierungsfotos. */
export const VERIFY_INFO = 'visu-verify-v1';

/** Bindung eines Fotos an die Einreichung (als AAD). */
export interface VerificationBinding {
  ownerId: string;
  kind: string;
  valueMm: number;
  /**
   * Ergänzung (0.17.0): Umrissbild statt Foto. Wird mit gebunden (Foto-Bindung unverändert): Gibt der Server einen
   * Umriss als Foto aus oder umgekehrt, scheitert die Entschlüsselung.
   */
  evidence?: 'photo' | 'silhouette';
}

export interface ModeratorRecipient {
  moderatorId: string;
  publicKey: PublicKeyJwk;
}

export interface WrappedContentKey {
  moderatorId: string;
  epk: PublicKeyJwk;
  iv: string;
  wrapped: string;
}

export interface ModeratorEnvelope {
  v: 1;
  iv: string;
  ct: string;
  keys: WrappedContentKey[];
}

function contentAad(b: VerificationBinding): Bytes {
  if (!Number.isFinite(b.valueMm)) throw new CryptoFailure('invalid_input');
  const suffix = b.evidence === 'silhouette' ? '|silhouette' : '';
  return enc.encode(`${VERIFY_INFO}|content|${b.ownerId}|${b.kind}|${String(b.valueMm)}${suffix}`) as Bytes;
}

function wrapAad(ownerId: string, moderatorId: string): Bytes {
  return enc.encode(`${VERIFY_INFO}|key|${ownerId}|${moderatorId}`) as Bytes;
}

/** Schlüssel zum (Ent-)Packen des Inhaltsschlüssels: ECDH → HKDF-SHA-256 → AES-GCM 256 (nicht exportierbar). */
async function deriveWrapKey(privateKey: CryptoKey, peerPublicJwk: PublicKeyJwk, ownerId: string, moderatorId: string): Promise<CryptoKey> {
  const peer = await importPublicKey(peerPublicJwk);
  const shared = await subtle().deriveBits({ name: 'ECDH', public: peer }, privateKey, 256);
  const hkdf = await subtle().importKey('raw', shared, 'HKDF', false, ['deriveKey']);
  return subtle().deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: enc.encode(`${ownerId}\u0000${moderatorId}`) as Bytes, info: enc.encode(VERIFY_INFO) as Bytes },
    hkdf,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/**
 * Verschlüsselt ein Foto für mehrere Moderationspersonen. Der Inhaltsschlüssel existiert nur während des Aufrufs im
 * Arbeitsspeicher (danach überschrieben); Einmal-Schlüssel werden nie exportiert (nur ihr öffentlicher Teil).
 */
export async function encryptForModerators(data: Uint8Array, recipients: readonly ModeratorRecipient[], binding: VerificationBinding): Promise<ModeratorEnvelope> {
  if (recipients.length === 0 || data.length === 0) throw new CryptoFailure('invalid_input');
  const raw = randomBytes(32);
  try {
    const contentKey = await subtle().importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
    const content = await aesEncrypt(contentKey, new Uint8Array(data) as Bytes, contentAad(binding));
    const keys: WrappedContentKey[] = [];
    for (const r of recipients) {
      const eph = await subtle().generateKey(ECDH, false, ['deriveBits']);
      const kek = await deriveWrapKey(eph.privateKey, r.publicKey, binding.ownerId, r.moderatorId);
      const wrapped = await aesEncrypt(kek, raw, wrapAad(binding.ownerId, r.moderatorId));
      const epk = publicOnly(await subtle().exportKey('jwk', eph.publicKey));
      keys.push({ moderatorId: r.moderatorId, epk, iv: wrapped.iv, wrapped: wrapped.ct });
    }
    return { v: 1, iv: content.iv, ct: content.ct, keys };
  } finally {
    raw.fill(0);
  }
}

/**
 * Entschlüsselt ein Foto mit dem eigenen privaten Schlüssel (Moderation). Fremde, manipulierte oder vertauschte
 * Einreichungen → `decrypt_failed`.
 */
export async function decryptForModerator(
  privateKey: CryptoKey,
  myId: string,
  envelope: { iv: string; ct: string; key: WrappedContentKey },
  binding: VerificationBinding,
): Promise<Uint8Array<ArrayBuffer>> {
  if (envelope.key.moderatorId !== myId) throw new CryptoFailure('decrypt_failed');
  const kek = await deriveWrapKey(privateKey, envelope.key.epk, binding.ownerId, myId);
  const raw = new Uint8Array(await aesDecrypt(kek, { iv: envelope.key.iv, ct: envelope.key.wrapped }, 'decrypt_failed', wrapAad(binding.ownerId, myId)));
  try {
    if (raw.length !== 32) throw new CryptoFailure('decrypt_failed');
    const contentKey = await subtle().importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
    return new Uint8Array(await aesDecrypt(contentKey, { iv: envelope.iv, ct: envelope.ct }, 'decrypt_failed', contentAad(binding)));
  } finally {
    raw.fill(0);
  }
}

/** JPEG-Signatur (FF D8 FF). */
export function isJpeg(data: Uint8Array): boolean {
  return data.length > 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
}

// ------------------------------------------------------------------------------------------- Passwortstärke --

/** Mindestlänge des Kontopassworts. */
export const MIN_PASSWORD_LENGTH = 10;

export type PasswordStrength = 'tooShort' | 'weak' | 'fair' | 'good' | 'strong';

/**
 * Grobe Einschätzung (nur Hinweis, keine Garantie): Länge und Zeichenklassen, Abzug für Wiederholungen
 * und sehr häufige Muster.
 */
export function passwordStrength(password: string): PasswordStrength {
  if (password.length < MIN_PASSWORD_LENGTH) return 'tooShort';
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(password)).length;
  const unique = new Set(password).size;
  let score = 0;
  if (password.length >= 12) score++;
  if (password.length >= 16) score++;
  if (password.length >= 22) score++;
  if (classes >= 3) score++;
  if (unique < 5 || /^(?:password|passwort|123456|qwertz|qwerty|azerty)/i.test(password)) score = 0;
  return score <= 0 ? 'weak' : score === 1 ? 'fair' : score === 2 ? 'good' : 'strong';
}
