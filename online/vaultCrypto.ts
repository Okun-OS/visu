/**
 * Kryptografie des verschlüsselten Datentresors (ADR-0020). Ausschließlich Web Crypto API und Compression Streams –
 * keine eigene Kryptografie; läuft im Browser und in Node ≥ 22.
 *
 * - **Tresorschlüssel**: zufällig, AES-GCM 256, im Arbeitsspeicher nur nicht exportierbar (`VaultKey`). Die Rohbytes
 *   existieren nur während des Ver-/Entpackens und werden danach überschrieben.
 * - **Kontofach** (`account`): Einmal-ECDH (P-256) mit dem öffentlichen Kontoschlüssel → HKDF-SHA-256 (Salz
 *   „visu-vault-v1|<Konto-ID>“) → AES-GCM. Öffnen kann nur, wer den privaten Kontoschlüssel entsperrt hat. Zum Anlegen
 *   genügt der öffentliche Schlüssel. Ein Passwortwechsel ändert den privaten Schlüssel nicht → Tresor bleibt gültig.
 * - **Wiederherstellungsfach** (`recovery`, optional): Tresorschlüssel mit einem aus dem Wiederherstellungsschlüssel
 *   abgeleiteten AES-GCM-Schlüssel versiegelt.
 * - **Inhalt**: JSON → gzip (falls verfügbar) → Rahmen [Version, Verfahren, Länge] → mit Nullen auf ein Vielfaches von
 *   `VAULT_LIMITS.padBlock` aufgefüllt (verbirgt die genaue Größe) → AES-GCM mit zufälligem IV. Die AAD bindet Konto und
 *   Version: Der Server kann weder Tresore zwischen Konten tauschen noch einen alten Stand als neue Version ausgeben.
 */
import { VAULT_LIMITS, type VaultAccountSlot, type VaultBlob } from '@/domain/online/contract';
import { CryptoFailure, fromBase64Url, importPublicKey, randomBytes, toBase64Url, type PublicKeyJwk, type Sealed } from './crypto';

type Bytes = Uint8Array<ArrayBuffer>;

/** Info/Versionskennung des Verfahrens (in Salz und AAD). */
export const VAULT_INFO = 'visu-vault-v1';
/** Obergrenze des entpackten Klartexts (Schutz vor „Kompressionsbomben“). */
export const VAULT_MAX_PLAINTEXT = 64 * 1024 * 1024;

const ECDH = { name: 'ECDH', namedCurve: 'P-256' } as const;
const subtle = (): SubtleCrypto => globalThis.crypto.subtle;
const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: true });

/** Tresorschlüssel im Arbeitsspeicher (nicht exportierbar) mit der Kennung aus dem Kontofach. */
export interface VaultKey {
  kid: string;
  key: CryptoKey;
}

/** Bindung des Inhalts (AAD): Konto und Version, unter der der Stand gespeichert wird. */
export interface VaultBinding {
  userId: string;
  version: number;
}

/** Der verschlüsselte Stand wäre größer als `VAULT_LIMITS.maxBytes`. */
export class VaultTooLargeError extends Error {
  constructor(readonly bytes: number) {
    super('vault_too_large');
    this.name = 'VaultTooLargeError';
  }
}

function aad(...parts: string[]): Bytes {
  return enc.encode([VAULT_INFO, ...parts].join('|')) as Bytes;
}

function publicOnly(jwk: JsonWebKey): PublicKeyJwk {
  if (jwk.kty !== 'EC' || jwk.crv !== 'P-256' || typeof jwk.x !== 'string' || typeof jwk.y !== 'string') throw new CryptoFailure('invalid_key');
  return { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y };
}

async function aesEncrypt(key: CryptoKey, plaintext: Bytes, additionalData: Bytes): Promise<Sealed> {
  const iv = randomBytes(12);
  const ct = await subtle().encrypt({ name: 'AES-GCM', iv, additionalData }, key, plaintext);
  return { iv: toBase64Url(iv), ct: toBase64Url(ct) };
}

async function aesDecrypt(key: CryptoKey, sealed: Sealed, additionalData: Bytes): Promise<Bytes> {
  let iv: Bytes;
  let ct: Bytes;
  try {
    iv = fromBase64Url(sealed.iv);
    ct = fromBase64Url(sealed.ct);
  } catch {
    throw new CryptoFailure('decrypt_failed');
  }
  if (iv.length !== 12) throw new CryptoFailure('decrypt_failed');
  try {
    return new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv, additionalData }, key, ct));
  } catch {
    throw new CryptoFailure('decrypt_failed');
  }
}

function importVaultKey(raw: Bytes): Promise<CryptoKey> {
  return subtle().importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

// ------------------------------------------------------------------------------------------ Schlüsselfächer --

/** Schlüssel des Kontofachs: ECDH(privat, öffentlich) → HKDF-SHA-256 → AES-GCM 256 (nicht exportierbar). */
async function accountSlotKey(privateKey: CryptoKey, peer: PublicKeyJwk, userId: string): Promise<CryptoKey> {
  const pub = await importPublicKey(peer);
  const shared = await subtle().deriveBits({ name: 'ECDH', public: pub }, privateKey, 256);
  const hkdf = await subtle().importKey('raw', shared, 'HKDF', false, ['deriveKey']);
  return subtle().deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: aad(userId), info: aad('account-slot') },
    hkdf,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function wrapForAccount(raw: Bytes, kid: string, publicJwk: PublicKeyJwk, userId: string): Promise<VaultAccountSlot> {
  const eph = await subtle().generateKey(ECDH, false, ['deriveBits']);
  const kek = await accountSlotKey(eph.privateKey, publicJwk, userId);
  const wrapped = await aesEncrypt(kek, raw, aad('account', userId, kid));
  const epk = publicOnly(await subtle().exportKey('jwk', eph.publicKey));
  return { v: 1, kid, epk, iv: wrapped.iv, wrapped: wrapped.ct };
}

async function unwrapAccountRaw(privateKey: CryptoKey, slot: VaultAccountSlot, userId: string): Promise<Bytes> {
  const kek = await accountSlotKey(privateKey, slot.epk, userId);
  const raw = await aesDecrypt(kek, { iv: slot.iv, ct: slot.wrapped }, aad('account', userId, slot.kid));
  if (raw.length !== 32) {
    raw.fill(0);
    throw new CryptoFailure('decrypt_failed');
  }
  return raw;
}

/**
 * Neuer Tresorschlüssel, sofort für den öffentlichen Kontoschlüssel verpackt (kein entsperrter privater Schlüssel
 * nötig). Die Rohbytes werden danach überschrieben.
 */
export async function createVaultKey(publicJwk: PublicKeyJwk, userId: string): Promise<{ vaultKey: VaultKey; slot: VaultAccountSlot }> {
  const raw = randomBytes(32);
  const kid = toBase64Url(randomBytes(12));
  try {
    const slot = await wrapForAccount(raw, kid, publicJwk, userId);
    return { vaultKey: { kid, key: await importVaultKey(raw) }, slot };
  } finally {
    raw.fill(0);
  }
}

/** Öffnet das Kontofach mit dem entsperrten privaten Schlüssel. Fremder Schlüssel oder Manipulation → `decrypt_failed`. */
export async function openAccountSlot(privateKey: CryptoKey, slot: VaultAccountSlot, userId: string): Promise<VaultKey> {
  const raw = await unwrapAccountRaw(privateKey, slot, userId);
  try {
    return { kid: slot.kid, key: await importVaultKey(raw) };
  } finally {
    raw.fill(0);
  }
}

/**
 * Wiederherstellungsfach erzeugen: öffnet das Kontofach (privater Schlüssel nötig) und versiegelt den Tresorschlüssel
 * mit `recoveryKey` (AES-GCM, aus dem Wiederherstellungsschlüssel abgeleitet, Verwendung `encrypt`).
 * Ergebnis für `PUT /vault/keys` `{ recovery }`.
 */
export async function sealRecoverySlot(privateKey: CryptoKey, accountSlot: VaultAccountSlot, userId: string, recoveryKey: CryptoKey): Promise<Sealed> {
  const raw = await unwrapAccountRaw(privateKey, accountSlot, userId);
  try {
    return await aesEncrypt(recoveryKey, raw, aad('recovery', userId, accountSlot.kid));
  } finally {
    raw.fill(0);
  }
}

/**
 * Wiederherstellungsfach öffnen (`kid` aus dem Kontofach). Mit `newPublicJwk` wird der Tresorschlüssel zugleich neu für
 * einen (neuen) öffentlichen Kontoschlüssel verpackt – für `PUT /vault/keys` `{ account }` nach einem Schlüsselwechsel.
 */
export async function openRecoverySlot(
  recoveryKey: CryptoKey,
  sealed: Sealed,
  userId: string,
  kid: string,
  newPublicJwk?: PublicKeyJwk,
): Promise<{ vaultKey: VaultKey; account?: VaultAccountSlot }> {
  const raw = await aesDecrypt(recoveryKey, sealed, aad('recovery', userId, kid));
  try {
    if (raw.length !== 32) throw new CryptoFailure('decrypt_failed');
    const vaultKey = { kid, key: await importVaultKey(raw) };
    return newPublicJwk ? { vaultKey, account: await wrapForAccount(raw, kid, newPublicJwk, userId) } : { vaultKey };
  } finally {
    raw.fill(0);
  }
}

// ---------------------------------------------------------------------------------- Kompression und Rahmen --

/** Verfahren im Rahmen: 0 = unkomprimiert, 1 = gzip. */
export type CompressionMethod = 0 | 1;
const FRAME_VERSION = 1;
const HEADER = 6;

async function readAll(stream: ReadableStream<Uint8Array>, max: number): Promise<Bytes> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) {
      await reader.cancel().catch(() => undefined);
      throw new CryptoFailure('invalid_input');
    }
    chunks.push(value);
  }
  const out = new Uint8Array(new ArrayBuffer(total));
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/** gzip über `CompressionStream` (Browser, Node ≥ 18); ohne Unterstützung unkomprimiert. */
export async function compress(data: Bytes): Promise<{ method: CompressionMethod; data: Bytes }> {
  if (typeof CompressionStream === 'undefined') return { method: 0, data };
  const stream = new Blob([data]).stream().pipeThrough(new CompressionStream('gzip'));
  return { method: 1, data: await readAll(stream, Number.MAX_SAFE_INTEGER) };
}

/** Entpackt höchstens `max` Bytes (sonst `invalid_input`). */
export async function decompress(method: CompressionMethod, data: Bytes, max = VAULT_MAX_PLAINTEXT): Promise<Bytes> {
  if (method === 0) {
    if (data.length > max) throw new CryptoFailure('invalid_input');
    return data;
  }
  if (typeof DecompressionStream === 'undefined') throw new CryptoFailure('invalid_input');
  try {
    return await readAll(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip')), max);
  } catch (e) {
    if (e instanceof CryptoFailure) throw e;
    throw new CryptoFailure('invalid_input');
  }
}

/** Rahmen: [Version, Verfahren, Länge (uint32, BE)] + Daten, mit Nullen auf ein Vielfaches von `padBlock` aufgefüllt. */
export function frame(method: CompressionMethod, data: Bytes, padBlock: number = VAULT_LIMITS.padBlock): Bytes {
  const size = Math.ceil((HEADER + data.length) / padBlock) * padBlock;
  const out = new Uint8Array(new ArrayBuffer(size));
  out[0] = FRAME_VERSION;
  out[1] = method;
  new DataView(out.buffer).setUint32(2, data.length);
  out.set(data, HEADER);
  return out;
}

export function unframe(bytes: Bytes): { method: CompressionMethod; data: Bytes } {
  if (bytes.length < HEADER || bytes[0] !== FRAME_VERSION || (bytes[1] !== 0 && bytes[1] !== 1)) throw new CryptoFailure('invalid_input');
  const length = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(2);
  if (HEADER + length > bytes.length) throw new CryptoFailure('invalid_input');
  return { method: bytes[1] as CompressionMethod, data: bytes.slice(HEADER, HEADER + length) };
}

// --------------------------------------------------------------------------------------------------- Inhalt --

/** Verschlüsselt einen Stand (JSON-Text). Größer als `VAULT_LIMITS.maxBytes` → `VaultTooLargeError`. */
export async function encryptSnapshot(vaultKey: VaultKey, json: string, binding: VaultBinding): Promise<VaultBlob> {
  const packed = await compress(enc.encode(json) as Bytes);
  const plain = frame(packed.method, packed.data);
  // Grenze des Servers: Klartext ≤ maxBytes (+ 16 Byte GCM-Tag); vorab prüfen, statt umsonst zu verschlüsseln
  if (plain.length > VAULT_LIMITS.maxBytes) throw new VaultTooLargeError(plain.length + 16);
  const sealed = await aesEncrypt(vaultKey.key, plain, aad('blob', binding.userId, String(binding.version)));
  return { v: 1, iv: sealed.iv, ct: sealed.ct };
}

/** Entschlüsselt einen Stand. Falscher Schlüssel, andere Bindung oder Manipulation → `decrypt_failed`. */
export async function decryptSnapshot(vaultKey: VaultKey, blob: VaultBlob, binding: VaultBinding): Promise<string> {
  const plain = await aesDecrypt(vaultKey.key, { iv: blob.iv, ct: blob.ct }, aad('blob', binding.userId, String(binding.version)));
  const { method, data } = unframe(plain);
  try {
    return dec.decode(await decompress(method, data));
  } catch (e) {
    if (e instanceof CryptoFailure) throw e;
    throw new CryptoFailure('invalid_input');
  }
}
