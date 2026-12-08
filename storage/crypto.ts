/**
 * Verschlüsselter Export (ADR-0006): AES-256-GCM, Schlüssel per PBKDF2-SHA-256.
 * Ausschließlich Web Crypto API – keine eigene Kryptografie.
 */
export const PBKDF2_ITERATIONS = 600_000;

export interface EncryptedEnvelope {
  format: 'visu-encrypted';
  formatVersion: 1;
  kdf: { name: 'PBKDF2'; hash: 'SHA-256'; iterations: number; salt: string };
  cipher: { name: 'AES-GCM'; iv: string };
  data: string;
}

const b64 = (buf: ArrayBuffer | Uint8Array): string => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};
const unb64 = (s: string): Uint8Array<ArrayBuffer> => {
  const bin = atob(s);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const subtle = globalThis.crypto.subtle;
  const base = await subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
}

export function passwordProblems(password: string): string[] {
  const p: string[] = [];
  if (password.length < 10) p.push('Mindestens 10 Zeichen.');
  return p;
}

export async function encryptText(plaintext: string, password: string, iterations = PBKDF2_ITERATIONS): Promise<EncryptedEnvelope> {
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
  const key = await deriveKey(password, salt, iterations);
  const data = await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plaintext));
  return {
    format: 'visu-encrypted',
    formatVersion: 1,
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt: b64(salt) },
    cipher: { name: 'AES-GCM', iv: b64(iv) },
    data: b64(data),
  };
}

export class DecryptionError extends Error {}

export async function decryptText(env: EncryptedEnvelope, password: string): Promise<string> {
  if (env.format !== 'visu-encrypted' || env.formatVersion !== 1) throw new DecryptionError('Unbekanntes Format.');
  const key = await deriveKey(password, unb64(env.kdf.salt), env.kdf.iterations);
  try {
    const plain = await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(env.cipher.iv) }, key, unb64(env.data));
    return new TextDecoder().decode(plain);
  } catch {
    throw new DecryptionError('Entschlüsselung fehlgeschlagen – falsches Passwort oder beschädigte Datei.');
  }
}

export function isEncryptedEnvelope(x: unknown): x is EncryptedEnvelope {
  return typeof x === 'object' && x !== null && (x as { format?: unknown }).format === 'visu-encrypted';
}
