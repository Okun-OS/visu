/**
 * Kryptografie der Online-Funktionen (ADR-0018): Ableitungen, Versiegeln des privaten Schlüssels,
 * Ende-zu-Ende-Verschlüsselung der Direktnachrichten.
 */
import { describe, expect, it } from 'vitest';
import { KDF_ITERATIONS, PublicKeyJwkSchema, SealedSchema } from '@/domain/online/contract';
import {
  conversationSalt,
  CryptoFailure,
  decryptMessage,
  deriveAuthSecret,
  deriveConversationKey,
  deriveCredentials,
  deriveKeyEncryptionKey,
  deriveRecoveryCredentials,
  encodeRecoveryKey,
  encryptMessage,
  fromBase64Url,
  generateKeyPair,
  generateRecoveryKey,
  importPrivateKey,
  parseRecoveryKey,
  passwordStrength,
  RECOVERY_KEY_BYTES,
  randomSalt,
  sealPrivateKey,
  toBase64Url,
  unsealPrivateJwk,
  unsealPrivateKey,
} from '@/online/crypto';

/** Wenige Iterationen in Tests (Geschwindigkeit); ein Test prüft den Standardwert. */
const IT = 1000;

async function party(id: string) {
  const keys = await generateKeyPair();
  return { id, publicJwk: keys.publicJwk, privateKey: await importPrivateKey(keys.privateJwk), privateJwk: keys.privateJwk };
}

async function expectFailure(p: Promise<unknown>, code: CryptoFailure['code']) {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(CryptoFailure);
  expect((err as CryptoFailure).code).toBe(code);
}

describe('Base64url und Salze', () => {
  it('Hin- und Rückweg, auch für klassisches Base64 mit Auffüllung', () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255]);
    const s = toBase64Url(bytes);
    expect(s).toMatch(/^[A-Za-z0-9_-]+$/);
    expect([...fromBase64Url(s)]).toEqual([...bytes]);
    expect([...fromBase64Url(btoa(String.fromCharCode(...bytes)))]).toEqual([...bytes]);
  });

  it('Salze sind zufällig, 16 Bytes und erfüllen das Vertragsformat', () => {
    const a = randomSalt();
    const b = randomSalt();
    expect(a).not.toBe(b);
    expect(fromBase64Url(a)).toHaveLength(16);
    expect(a).toMatch(/^[A-Za-z0-9+/=_-]+$/);
  });

  it('Ungültige Zeichen werden abgelehnt', () => {
    expect(() => fromBase64Url('ab$c')).toThrow(CryptoFailure);
  });
});

describe('Ableitung aus dem Passwort', () => {
  const salt = randomSalt();

  it('ist je Salz deterministisch und liefert 32 Bytes', async () => {
    const a = await deriveAuthSecret('richtig-langes-passwort', salt, IT);
    const b = await deriveAuthSecret('richtig-langes-passwort', salt, IT);
    expect(a).toBe(b);
    expect(fromBase64Url(a)).toHaveLength(32);
  });

  it('unterscheidet sich bei anderem Passwort, anderem Salz und anderer Iterationszahl', async () => {
    const base = await deriveAuthSecret('richtig-langes-passwort', salt, IT);
    expect(await deriveAuthSecret('richtig-langes-passwort!', salt, IT)).not.toBe(base);
    expect(await deriveAuthSecret('richtig-langes-passwort', randomSalt(), IT)).not.toBe(base);
    expect(await deriveAuthSecret('richtig-langes-passwort', salt, IT + 1)).not.toBe(base);
  });

  it('verwendet standardmäßig KDF_ITERATIONS (310 000)', async () => {
    expect(KDF_ITERATIONS).toBe(310_000);
    const explicit = await deriveAuthSecret('pw-standard-123', salt, KDF_ITERATIONS);
    expect(await deriveAuthSecret('pw-standard-123', salt)).toBe(explicit);
  });

  it('Schlüsselverschlüsselungsschlüssel ist ein nicht exportierbarer AES-GCM-Schlüssel', async () => {
    const kek = await deriveKeyEncryptionKey('richtig-langes-passwort', salt, IT);
    expect(kek.algorithm.name).toBe('AES-GCM');
    expect(kek.extractable).toBe(false);
    await expect(globalThis.crypto.subtle.exportKey('raw', kek)).rejects.toBeDefined();
  });

  it('authSecret und Schlüssel sind unabhängig (verschiedene Salze)', async () => {
    const salts = { authSalt: randomSalt(), encSalt: randomSalt() };
    const { authSecret, kek } = await deriveCredentials('richtig-langes-passwort', salts, IT);
    // Mit dem authSecret-Salz abgeleiteter Schlüssel kann den mit encSalt versiegelten Schlüssel nicht öffnen
    const wrongKek = await deriveKeyEncryptionKey('richtig-langes-passwort', salts.authSalt, IT);
    const keys = await generateKeyPair();
    const sealed = await sealPrivateKey(kek, keys.privateJwk);
    await expectFailure(unsealPrivateKey(wrongKek, sealed), 'wrong_password');
    expect(authSecret).not.toContain(salts.encSalt);
  });

  it('leeres Passwort wird abgelehnt', async () => {
    await expectFailure(deriveAuthSecret('', salt, IT), 'invalid_input');
  });
});

describe('Privater Nachrichtenschlüssel', () => {
  it('öffentlicher Schlüssel und Siegel erfüllen den Vertrag', async () => {
    const keys = await generateKeyPair();
    expect(PublicKeyJwkSchema.safeParse(keys.publicJwk).success).toBe(true);
    expect(Object.keys(keys.publicJwk).sort()).toEqual(['crv', 'kty', 'x', 'y']);
    const kek = await deriveKeyEncryptionKey('pw-0123456789', randomSalt(), IT);
    const sealed = await sealPrivateKey(kek, keys.privateJwk);
    expect(SealedSchema.safeParse(sealed).success).toBe(true);
    expect(fromBase64Url(sealed.iv)).toHaveLength(12);
    // Der Chiffretext enthält den privaten Schlüssel nicht im Klartext
    expect(sealed.ct).not.toContain(String(keys.privateJwk.d));
  });

  it('Versiegeln und Entsiegeln: Hin- und Rückweg, Schlüssel nicht exportierbar', async () => {
    const encSalt = randomSalt();
    const keys = await generateKeyPair();
    const sealed = await sealPrivateKey(await deriveKeyEncryptionKey('pw-0123456789', encSalt, IT), keys.privateJwk);
    const kek = await deriveKeyEncryptionKey('pw-0123456789', encSalt, IT);
    expect((await unsealPrivateJwk(kek, sealed)).d).toBe(keys.privateJwk.d);
    const priv = await unsealPrivateKey(kek, sealed);
    expect(priv.extractable).toBe(false);
    expect(priv.type).toBe('private');
    await expect(globalThis.crypto.subtle.exportKey('jwk', priv)).rejects.toBeDefined();
  });

  it('falsches Passwort schlägt fehl', async () => {
    const encSalt = randomSalt();
    const keys = await generateKeyPair();
    const sealed = await sealPrivateKey(await deriveKeyEncryptionKey('pw-0123456789', encSalt, IT), keys.privateJwk);
    await expectFailure(unsealPrivateKey(await deriveKeyEncryptionKey('pw-0123456788', encSalt, IT), sealed), 'wrong_password');
  });

  it('beschädigtes Siegel schlägt fehl', async () => {
    const encSalt = randomSalt();
    const kek = await deriveKeyEncryptionKey('pw-0123456789', encSalt, IT);
    const sealed = await sealPrivateKey(kek, (await generateKeyPair()).privateJwk);
    const ct = fromBase64Url(sealed.ct);
    ct[0] = ct[0]! ^ 1;
    await expectFailure(unsealPrivateKey(kek, { iv: sealed.iv, ct: toBase64Url(ct) }), 'wrong_password');
    await expectFailure(unsealPrivateKey(kek, { iv: toBase64Url(new Uint8Array(8)), ct: sealed.ct }), 'wrong_password');
  });
});

describe('Direktnachrichten (Ende-zu-Ende)', () => {
  it('A verschlüsselt, B und A entschlüsseln', async () => {
    const a = await party('user-a');
    const b = await party('user-b');
    const kAB = await deriveConversationKey(a.privateKey, b.publicJwk, a.id, b.id);
    const kBA = await deriveConversationKey(b.privateKey, a.publicJwk, b.id, a.id);
    expect(kAB.extractable).toBe(false);
    const ctx = { from: a.id, to: b.id };
    const msg = await encryptMessage(kAB, 'Hallo B – äöü ß 👋\nZeile 2', ctx);
    expect(msg.ct).not.toContain('Hallo');
    expect(await decryptMessage(kBA, msg, ctx)).toBe('Hallo B – äöü ß 👋\nZeile 2');
    expect(await decryptMessage(kAB, msg, ctx)).toBe('Hallo B – äöü ß 👋\nZeile 2');
  });

  it('Salz ist das sortierte ID-Paar (gleich für beide Seiten)', () => {
    expect([...conversationSalt('x', 'y')]).toEqual([...conversationSalt('y', 'x')]);
  });

  it('Dritte können nicht entschlüsseln', async () => {
    const a = await party('user-a');
    const b = await party('user-b');
    const c = await party('user-c');
    const kAB = await deriveConversationKey(a.privateKey, b.publicJwk, a.id, b.id);
    const msg = await encryptMessage(kAB, 'geheim', { from: a.id, to: b.id });
    const kCA = await deriveConversationKey(c.privateKey, a.publicJwk, c.id, a.id);
    await expectFailure(decryptMessage(kCA, msg, { from: a.id, to: b.id }), 'decrypt_failed');
    // Falsches ID-Paar → anderer Schlüssel
    const kWrongIds = await deriveConversationKey(b.privateKey, a.publicJwk, b.id, 'user-z');
    await expectFailure(decryptMessage(kWrongIds, msg, { from: a.id, to: b.id }), 'decrypt_failed');
  });

  it('Manipulation wird erkannt (Chiffretext, IV, vertauschte Richtung)', async () => {
    const a = await party('user-a');
    const b = await party('user-b');
    const k = await deriveConversationKey(a.privateKey, b.publicJwk, a.id, b.id);
    const ctx = { from: a.id, to: b.id };
    const msg = await encryptMessage(k, 'unverändert', ctx);
    const ct = fromBase64Url(msg.ct);
    ct[ct.length - 1] = ct[ct.length - 1]! ^ 0x80;
    await expectFailure(decryptMessage(k, { iv: msg.iv, ct: toBase64Url(ct) }, ctx), 'decrypt_failed');
    const iv = fromBase64Url(msg.iv);
    iv[0] = iv[0]! ^ 1;
    await expectFailure(decryptMessage(k, { iv: toBase64Url(iv), ct: msg.ct }, ctx), 'decrypt_failed');
    await expectFailure(decryptMessage(k, msg, { from: b.id, to: a.id }), 'decrypt_failed');
    await expectFailure(decryptMessage(k, { iv: msg.iv, ct: msg.ct.slice(0, 10) }, ctx), 'decrypt_failed');
  });

  it('IVs sind je Nachricht verschieden (auch bei gleichem Text)', async () => {
    const a = await party('user-a');
    const b = await party('user-b');
    const k = await deriveConversationKey(a.privateKey, b.publicJwk, a.id, b.id);
    const msgs = await Promise.all(Array.from({ length: 64 }, () => encryptMessage(k, 'gleich', { from: a.id, to: b.id })));
    expect(new Set(msgs.map((m) => m.iv)).size).toBe(64);
    expect(new Set(msgs.map((m) => m.ct)).size).toBe(64);
    for (const m of msgs) expect(fromBase64Url(m.iv)).toHaveLength(12);
  });

  it('entsiegelter Schlüssel kann alte Nachrichten lesen (Registrierung → Anmeldung)', async () => {
    const encSalt = randomSalt();
    const keys = await generateKeyPair();
    const sealed = await sealPrivateKey(await deriveKeyEncryptionKey('pw-0123456789', encSalt, IT), keys.privateJwk);
    const b = await party('user-b');
    const kBA = await deriveConversationKey(b.privateKey, keys.publicJwk, b.id, 'user-a');
    const msg = await encryptMessage(kBA, 'vor dem Neuladen', { from: b.id, to: 'user-a' });
    const restored = await unsealPrivateKey(await deriveKeyEncryptionKey('pw-0123456789', encSalt, IT), sealed);
    const kAB = await deriveConversationKey(restored, b.publicJwk, 'user-a', b.id);
    expect(await decryptMessage(kAB, msg, { from: b.id, to: 'user-a' })).toBe('vor dem Neuladen');
  });
});

describe('Passwortstärke', () => {
  it('bewertet Länge und Zeichenklassen', () => {
    expect(passwordStrength('kurz')).toBe('tooShort');
    expect(passwordStrength('aaaaaaaaaaaa')).toBe('weak');
    expect(passwordStrength('passwort1234')).toBe('weak');
    expect(passwordStrength('blauer-himmel')).toBe('fair');
    expect(passwordStrength('Blauer-Himmel-42')).toBe('strong');
  });
});

describe('Wiederherstellungsschlüssel (Passwort vergessen, ohne E-Mail)', () => {
  it('160 Bit Zufall, angezeigt als 8 Blöcke à 4 Zeichen Crockford-Base32; jedes Mal anders', () => {
    const a = generateRecoveryKey();
    const b = generateRecoveryKey();
    expect(a.bytes).toHaveLength(RECOVERY_KEY_BYTES);
    expect(a.key).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){7}[0-9A-HJKMNP-TV-Z]{4}$/);
    expect(a.key).not.toBe(b.key);
    expect(encodeRecoveryKey(new Uint8Array(20))).toBe('0000-0000-0000-0000-0000-0000-0000-0000');
    expect(encodeRecoveryKey(new Uint8Array(20).fill(255))).toBe('ZZZZ-ZZZZ-ZZZZ-ZZZZ-ZZZZ-ZZZZ-ZZZZ-ZZZZ');
  });

  it('Eingabe tolerant: Klein-/Großschreibung, Leerzeichen, ohne Bindestriche, O→0 und I/L→1', () => {
    const { key, bytes } = generateRecoveryKey();
    expect([...parseRecoveryKey(key)]).toEqual([...bytes]);
    expect([...parseRecoveryKey(key.toLowerCase().replace(/-/g, ' '))]).toEqual([...bytes]);
    expect([...parseRecoveryKey(key.replace(/-/g, ''))]).toEqual([...bytes]);
    const zeros = '0000-0000-0000-0000-0000-0000-0000-0000';
    expect([...parseRecoveryKey(zeros.replace(/0/g, 'O'))]).toEqual([...new Uint8Array(20)]);
    expect(encodeRecoveryKey(parseRecoveryKey('1111 iiii LLLL llll 1111 1111 1111 1111'))).toBe('1111-1111-1111-1111-1111-1111-1111-1111');
  });

  it('falsche Länge oder fremde Zeichen → invalid_input', () => {
    expect(() => parseRecoveryKey('')).toThrow(CryptoFailure);
    expect(() => parseRecoveryKey('ABCD-EFGH')).toThrow(CryptoFailure);
    expect(() => parseRecoveryKey('UUUU-UUUU-UUUU-UUUU-UUUU-UUUU-UUUU-UUUU')).toThrow(CryptoFailure);
    expect(() => parseRecoveryKey(generateRecoveryKey().key + 'A')).toThrow(CryptoFailure);
  });

  it('Ableitung deterministisch; authSecret und Versiegelungsschlüssel unabhängig; anderer Schlüssel → anderes Ergebnis', async () => {
    const { bytes } = generateRecoveryKey();
    const a = await deriveRecoveryCredentials(bytes);
    const b = await deriveRecoveryCredentials(new Uint8Array(bytes));
    expect(a.authSecret).toBe(b.authSecret);
    expect(fromBase64Url(a.authSecret)).toHaveLength(32);
    expect(a.kek.extractable).toBe(false);
    const other = await deriveRecoveryCredentials(generateRecoveryKey().bytes);
    expect(other.authSecret).not.toBe(a.authSecret);
    await expect(deriveRecoveryCredentials(new Uint8Array(16))).rejects.toBeInstanceOf(CryptoFailure);
  });

  it('versiegelt den privaten Schlüssel zusätzlich; nur der richtige Wiederherstellungsschlüssel entsiegelt', async () => {
    const keys = await generateKeyPair();
    const { bytes } = generateRecoveryKey();
    const { kek } = await deriveRecoveryCredentials(bytes);
    const sealed = await sealPrivateKey(kek, keys.privateJwk);
    expect(SealedSchema.safeParse(sealed).success).toBe(true);
    expect(JSON.stringify(sealed)).not.toContain(String(keys.privateJwk.d));
    expect((await unsealPrivateJwk((await deriveRecoveryCredentials(bytes)).kek, sealed)).d).toBe(keys.privateJwk.d);
    await expectFailure(unsealPrivateJwk((await deriveRecoveryCredentials(generateRecoveryKey().bytes)).kek, sealed), 'wrong_password');
  });
});
