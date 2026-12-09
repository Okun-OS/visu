/**
 * Serverseitige Kryptografie: Sitzungstoken, scrypt-Hashes des authSecret, Schein-Salze, IDs und Einladungscodes.
 */
import { createHash, createHmac, randomBytes, randomInt, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from 'node:crypto';

function scrypt(password: string, salt: Buffer, keylen: number, opts: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => scryptCb(password, salt, keylen, opts, (err, key) => (err ? reject(err) : resolve(key))));
}

export interface ScryptParams {
  N: number;
  r: number;
  p: number;
}

const KEYLEN = 32;

/** Zufällige, URL-sichere ID (128 Bit). */
export function newId(): string {
  return randomBytes(16).toString('base64url');
}

/** Sitzungstoken: 32 Zufallsbytes (base64url). Gespeichert wird nur `sha256Hex(token)`. */
export function newSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/** Zeichen ohne Verwechslungsgefahr (kein 0/O, 1/I/L). */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function newInviteCode(length = 10): string {
  let s = '';
  for (let i = 0; i < length; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return s;
}

export function normalizeCode(code: string): string {
  return code.trim().toUpperCase();
}

/** Hash des authSecret: `scrypt$N$r$p$salt$hash` (Base64). Kosten je Hash gespeichert, damit sie später steigen können. */
export async function hashAuthSecret(secret: string, params: ScryptParams): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(secret, salt, KEYLEN, { ...params, maxmem: 256 * params.N * params.r + 1024 * 1024 });
  return ['scrypt', params.N, params.r, params.p, salt.toString('base64'), key.toString('base64')].join('$');
}

/** Konstantzeit-Vergleich. Bei ungültigem Format wird trotzdem gerechnet (gleiche Laufzeit). */
export async function verifyAuthSecret(secret: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  const valid = parts.length === 6 && parts[0] === 'scrypt';
  const N = valid ? Number(parts[1]) : 16384;
  const r = valid ? Number(parts[2]) : 8;
  const p = valid ? Number(parts[3]) : 1;
  const salt = Buffer.from(valid ? parts[4]! : '', 'base64');
  const expected = Buffer.from(valid ? parts[5]! : '', 'base64');
  const key = await scrypt(secret, salt, KEYLEN, { N, r, p, maxmem: 256 * N * r + 1024 * 1024 });
  if (expected.length !== key.length) return false;
  return timingSafeEqual(key, expected) && valid;
}

/** Schein-Hash mit denselben Kosten, damit unbekannte Pseudonyme gleich lange brauchen. */
export function dummyHash(params: ScryptParams): string {
  return ['scrypt', params.N, params.r, params.p, Buffer.alloc(16).toString('base64'), Buffer.alloc(KEYLEN).toString('base64')].join('$');
}

/** Deterministische Schein-Salze für unbekannte Pseudonyme (16 Byte wie echte App-Salze). */
export function fakeSalt(secret: string, purpose: 'auth' | 'enc', pseudonymKey: string): string {
  return createHmac('sha256', secret).update(`${purpose}\u0000${pseudonymKey}`, 'utf8').digest().subarray(0, 16).toString('base64url');
}

export function randomSecret(): string {
  return randomBytes(32).toString('base64url');
}

/** Vergleichsschlüssel für Pseudonyme: Unicode-NFKC, Kleinschreibung (Eindeutigkeit ohne Groß-/Kleinschreibung). */
export function pseudonymKey(pseudonym: string): string {
  return pseudonym.trim().normalize('NFKC').toLowerCase();
}
