/**
 * Zufällige IDs (UUID v4) über `crypto.getRandomValues` – funktioniert auch außerhalb
 * sicherer Kontexte (anders als `crypto.randomUUID`).
 */
export function createId(): string {
  const b = new Uint8Array(16);
  globalThis.crypto.getRandomValues(b);
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Gut lesbarer Code ohne verwechselbare Zeichen (für Einladungscodes). */
export function createCode(length = 10): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const out: string[] = [];
  const buf = new Uint8Array(length * 2);
  globalThis.crypto.getRandomValues(buf);
  for (const x of buf) {
    // Ablehnungsverfahren gegen Modulo-Verzerrung
    if (x < 256 - (256 % alphabet.length)) out.push(alphabet[x % alphabet.length]!);
    if (out.length === length) break;
  }
  while (out.length < length) out.push(createCode(1));
  return out.join('');
}

/** Zufälliger, gut lesbarer Seed (0 … 999 999) für reproduzierbare Auslosungen. */
export function createSeed(): number {
  const b = new Uint32Array(1);
  globalThis.crypto.getRandomValues(b);
  return b[0]! % 1_000_000;
}
