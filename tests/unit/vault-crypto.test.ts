/**
 * Kryptografie des Datentresors (ADR-0020): Schlüsselverpackung (Kontofach, Wiederherstellungsfach), Ver- und
 * Entschlüsselung mit Bindung an Konto und Version, Kompression, Auffüllung, Größengrenze.
 */
import { describe, expect, it } from 'vitest';
import { VAULT_LIMITS } from '@/domain/online/contract';
import { CryptoFailure, fromBase64Url, generateKeyPair, importPrivateKey, randomBytes, toBase64Url } from '@/online/crypto';
import {
  compress,
  createVaultKey,
  decompress,
  decryptSnapshot,
  encryptSnapshot,
  frame,
  openAccountSlot,
  openRecoverySlot,
  sealRecoverySlot,
  unframe,
  VaultTooLargeError,
} from '@/online/vaultCrypto';

const USER = 'konto-1';

async function account() {
  const pair = await generateKeyPair();
  return { pub: pair.publicJwk, priv: await importPrivateKey(pair.privateJwk) };
}

async function recoveryKey(): Promise<CryptoKey> {
  return globalThis.crypto.subtle.importKey('raw', randomBytes(32), 'AES-GCM', false, ['encrypt', 'decrypt']);
}

describe('Kontofach', () => {
  it('nur der passende private Schlüssel (und das richtige Konto) öffnet den Tresorschlüssel', async () => {
    const me = await account();
    const other = await account();
    const { vaultKey, slot } = await createVaultKey(me.pub, USER);
    expect(slot.kid).toBe(vaultKey.kid);
    expect(vaultKey.key.extractable).toBe(false);
    await expect(globalThis.crypto.subtle.exportKey('raw', vaultKey.key)).rejects.toThrow();

    const opened = await openAccountSlot(me.priv, slot, USER);
    const blob = await encryptSnapshot(vaultKey, '{"x":1}', { userId: USER, version: 1 });
    expect(await decryptSnapshot(opened, blob, { userId: USER, version: 1 })).toBe('{"x":1}');

    await expect(openAccountSlot(other.priv, slot, USER)).rejects.toThrow(new CryptoFailure('decrypt_failed'));
    await expect(openAccountSlot(me.priv, slot, 'konto-2')).rejects.toThrow('decrypt_failed');
    await expect(openAccountSlot(me.priv, { ...slot, kid: 'anderekennung' }, USER)).rejects.toThrow('decrypt_failed');
    const tampered = fromBase64Url(slot.wrapped);
    tampered[0] = tampered[0]! ^ 1;
    await expect(openAccountSlot(me.priv, { ...slot, wrapped: toBase64Url(tampered) }, USER)).rejects.toThrow('decrypt_failed');
  });

  it('jeder Tresorschlüssel ist zufällig (eigene Kennung, eigener Einmalschlüssel)', async () => {
    const me = await account();
    const a = await createVaultKey(me.pub, USER);
    const b = await createVaultKey(me.pub, USER);
    expect(a.slot.kid).not.toBe(b.slot.kid);
    expect(a.slot.epk).not.toEqual(b.slot.epk);
    const blob = await encryptSnapshot(a.vaultKey, 'x', { userId: USER, version: 1 });
    await expect(decryptSnapshot(b.vaultKey, blob, { userId: USER, version: 1 })).rejects.toThrow('decrypt_failed');
  });
});

describe('Wiederherstellungsfach', () => {
  it('versiegelt den Tresorschlüssel und verpackt ihn für einen neuen Kontoschlüssel', async () => {
    const me = await account();
    const rk = await recoveryKey();
    const { vaultKey, slot } = await createVaultKey(me.pub, USER);
    const blob = await encryptSnapshot(vaultKey, 'Inhalt', { userId: USER, version: 3 });
    const recovery = await sealRecoverySlot(me.priv, slot, USER, rk);

    // Nach einem Schlüsselwechsel: Wiederherstellungsfach öffnen, neues Kontofach erzeugen
    const fresh = await account();
    const restored = await openRecoverySlot(rk, recovery, USER, slot.kid, fresh.pub);
    expect(await decryptSnapshot(restored.vaultKey, blob, { userId: USER, version: 3 })).toBe('Inhalt');
    const reopened = await openAccountSlot(fresh.priv, restored.account!, USER);
    expect(reopened.kid).toBe(slot.kid);
    expect(await decryptSnapshot(reopened, blob, { userId: USER, version: 3 })).toBe('Inhalt');

    await expect(openRecoverySlot(await recoveryKey(), recovery, USER, slot.kid)).rejects.toThrow('decrypt_failed');
    await expect(openRecoverySlot(rk, recovery, 'konto-2', slot.kid)).rejects.toThrow('decrypt_failed');
    expect((await openRecoverySlot(rk, recovery, USER, slot.kid)).account).toBeUndefined();
  });
});

describe('Inhalt', () => {
  it('Bindung an Konto und Version; Manipulation fällt auf', async () => {
    const me = await account();
    const { vaultKey } = await createVaultKey(me.pub, USER);
    const blob = await encryptSnapshot(vaultKey, 'Personen ✓', { userId: USER, version: 7 });
    expect(await decryptSnapshot(vaultKey, blob, { userId: USER, version: 7 })).toBe('Personen ✓');
    await expect(decryptSnapshot(vaultKey, blob, { userId: USER, version: 6 })).rejects.toThrow('decrypt_failed');
    await expect(decryptSnapshot(vaultKey, blob, { userId: 'konto-2', version: 7 })).rejects.toThrow('decrypt_failed');
    const ct = fromBase64Url(blob.ct);
    ct[10] = ct[10]! ^ 0xff;
    await expect(decryptSnapshot(vaultKey, { ...blob, ct: toBase64Url(ct) }, { userId: USER, version: 7 })).rejects.toThrow('decrypt_failed');
    await expect(decryptSnapshot(vaultKey, { ...blob, iv: 'AAAA' }, { userId: USER, version: 7 })).rejects.toThrow('decrypt_failed');
  });

  it('komprimiert vor dem Verschlüsseln und füllt auf ein Vielfaches von 4 KiB auf', async () => {
    const me = await account();
    const { vaultKey } = await createVaultKey(me.pub, USER);
    const small = await encryptSnapshot(vaultKey, '{}', { userId: USER, version: 1 });
    const alsoSmall = await encryptSnapshot(vaultKey, JSON.stringify({ a: 'x'.repeat(500) }), { userId: USER, version: 1 });
    // Größe verrät nur den 4-KiB-Block
    expect(fromBase64Url(small.ct).length).toBe(VAULT_LIMITS.padBlock + 16);
    expect(fromBase64Url(alsoSmall.ct).length).toBe(VAULT_LIMITS.padBlock + 16);

    const profiles = Array.from({ length: 300 }, (_, i) => ({ id: `p${i}`, alias: `Person ${i}`, measurements: { lengthMm: 130 + (i % 20), circumferenceMidMm: 120 } }));
    const json = JSON.stringify({ records: profiles });
    const big = await encryptSnapshot(vaultKey, json, { userId: USER, version: 2 });
    const size = fromBase64Url(big.ct).length;
    expect((size - 16) % VAULT_LIMITS.padBlock).toBe(0);
    expect(size).toBeLessThan(json.length / 3);
    expect(await decryptSnapshot(vaultKey, big, { userId: USER, version: 2 })).toBe(json);
  });

  it('zu große Stände werden vor dem Hochladen abgelehnt', async () => {
    const me = await account();
    const { vaultKey } = await createVaultKey(me.pub, USER);
    // Zufallsdaten lassen sich nicht komprimieren
    const { randomBytes: nodeRandom } = await import('node:crypto');
    const noise = nodeRandom(6 * 1024 * 1024).toString('base64');
    await expect(encryptSnapshot(vaultKey, noise, { userId: USER, version: 1 })).rejects.toBeInstanceOf(VaultTooLargeError);
  });
});

describe('Kompression und Rahmen', () => {
  it('Rahmen hin und zurück; beschädigte Rahmen werden abgelehnt', async () => {
    const data = new TextEncoder().encode('Hallo Tresor') as Uint8Array<ArrayBuffer>;
    const packed = await compress(data);
    expect(packed.method).toBe(1);
    const f = frame(packed.method, packed.data, 64);
    expect(f.length % 64).toBe(0);
    const back = unframe(f);
    expect(new TextDecoder().decode(await decompress(back.method, back.data))).toBe('Hallo Tresor');
    expect(unframe(frame(0, data)).data).toEqual(data);
    expect(() => unframe(new Uint8Array(new ArrayBuffer(3)))).toThrow('invalid_input');
    const wrongVersion = frame(0, data);
    wrongVersion[0] = 9;
    expect(() => unframe(wrongVersion)).toThrow('invalid_input');
    const tooLong = frame(0, data);
    new DataView(tooLong.buffer).setUint32(2, 1_000_000);
    expect(() => unframe(tooLong)).toThrow('invalid_input');
  });

  it('Schutz vor „Kompressionsbomben“ und kaputten Daten', async () => {
    const zeros = new Uint8Array(new ArrayBuffer(2 * 1024 * 1024));
    const packed = await compress(zeros);
    expect(packed.data.length).toBeLessThan(10_000);
    await expect(decompress(1, packed.data, 1024 * 1024)).rejects.toThrow('invalid_input');
    expect((await decompress(1, packed.data)).length).toBe(zeros.length);
    await expect(decompress(1, new Uint8Array(new ArrayBuffer(20)).fill(7))).rejects.toThrow('invalid_input');
    await expect(decompress(0, zeros, 1024)).rejects.toThrow('invalid_input');
  });
});
