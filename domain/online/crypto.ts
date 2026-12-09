/**
 * Referenz-Kryptografie der Online-Funktionen (ADR-0018) mit WebCrypto – läuft im Browser und in Node ≥ 20.
 *
 * - `authSecret` = Base64(PBKDF2-SHA-256(Passwort, authSalt, KDF_ITERATIONS, 256 Bit)). Nur dieser Wert geht an den
 *   Server (der davon nur scrypt speichert); das Passwort verlässt das Gerät nie.
 * - Versiegelungsschlüssel = AES-GCM-256 aus PBKDF2-SHA-256(Passwort, encSalt, KDF_ITERATIONS). Damit wird der private
 *   ECDH-Schlüssel (JWK) verschlüsselt („versiegelt“) und so auf dem Server hinterlegt.
 * - Direktnachrichten: ECDH P-256 → HKDF-SHA-256 (leeres Salz, Info „visu-dm-v1“) → AES-GCM-256, 12-Byte-IV.
 *
 * Der Server verwendet dieses Modul nie zum Entschlüsseln; das Seed-Skript und die Tests nutzen es, damit
 * Demokonten mit derselben Ableitung wie die App funktionieren. Salze: 16 Zufallsbytes, Base64.
 */
import { KDF_ITERATIONS } from './contract';

export interface PublicJwk {
  kty: 'EC';
  crv: 'P-256';
  x: string;
  y: string;
}
export interface Sealed {
  iv: string;
  ct: string;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const DM_INFO = encoder.encode('visu-dm-v1');

function subtle(): SubtleCrypto {
  return globalThis.crypto.subtle;
}

export function toB64(bytes: Uint8Array | ArrayBuffer): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (const b of view) s += String.fromCharCode(b);
  return btoa(s);
}

export function fromB64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Zufälliges Salz (Standard 16 Byte) als Base64. */
export function randomSalt(bytes = 16): string {
  return toB64(globalThis.crypto.getRandomValues(new Uint8Array(bytes)));
}

async function pbkdf2(password: string, saltB64: string, iterations: number): Promise<ArrayBuffer> {
  const base = await subtle().importKey('raw', encoder.encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  return subtle().deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromB64(saltB64), iterations }, base, 256);
}

/** Anmeldegeheimnis für den Server (Base64, 32 Byte). */
export async function deriveAuthSecret(password: string, authSalt: string, iterations: number = KDF_ITERATIONS): Promise<string> {
  return toB64(await pbkdf2(password, authSalt, iterations));
}

/** Schlüssel zum Versiegeln des privaten Nachrichtenschlüssels. */
export async function deriveSealingKey(password: string, encSalt: string, iterations: number = KDF_ITERATIONS): Promise<CryptoKey> {
  const bits = await pbkdf2(password, encSalt, iterations);
  return subtle().importKey('raw', bits, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

/** Neues Schlüsselpaar (ECDH P-256); öffentlicher Teil als schlanker JWK, privater Teil als JWK. */
export async function generateIdentity(): Promise<{ publicKey: PublicJwk; privateJwk: JsonWebKey }> {
  const pair = (await subtle().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  const pub = await subtle().exportKey('jwk', pair.publicKey);
  const privateJwk = await subtle().exportKey('jwk', pair.privateKey);
  return { publicKey: { kty: 'EC', crv: 'P-256', x: pub.x!, y: pub.y! }, privateJwk };
}

async function aesEncrypt(key: CryptoKey, plaintext: Uint8Array<ArrayBuffer>): Promise<Sealed> {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = await subtle().encrypt({ name: 'AES-GCM', iv }, key, plaintext);
  return { iv: toB64(iv), ct: toB64(ct) };
}

async function aesDecrypt(key: CryptoKey, sealed: Sealed): Promise<Uint8Array> {
  return new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: fromB64(sealed.iv) }, key, fromB64(sealed.ct)));
}

export async function sealPrivateKey(privateJwk: JsonWebKey, sealingKey: CryptoKey): Promise<Sealed> {
  return aesEncrypt(sealingKey, encoder.encode(JSON.stringify(privateJwk)));
}

export async function openPrivateKey(sealed: Sealed, sealingKey: CryptoKey): Promise<CryptoKey> {
  const jwk = JSON.parse(decoder.decode(await aesDecrypt(sealingKey, sealed))) as JsonWebKey;
  return subtle().importKey('jwk', jwk, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
}

/** Gemeinsamer Nachrichtenschlüssel zweier Konten (symmetrisch: beide Seiten erhalten denselben Schlüssel). */
export async function deriveDmKey(myPrivateKey: CryptoKey, peerPublicKey: PublicJwk): Promise<CryptoKey> {
  const peer = await subtle().importKey('jwk', { ...peerPublicKey, ext: true }, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = await subtle().deriveBits({ name: 'ECDH', public: peer }, myPrivateKey, 256);
  const hkdfKey = await subtle().importKey('raw', shared, 'HKDF', false, ['deriveKey']);
  return subtle().deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: DM_INFO },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptDm(key: CryptoKey, plaintext: string): Promise<Sealed> {
  return aesEncrypt(key, encoder.encode(plaintext));
}

export async function decryptDm(key: CryptoKey, sealed: Sealed): Promise<string> {
  return decoder.decode(await aesDecrypt(key, sealed));
}
