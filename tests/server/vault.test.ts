/**
 * Verschlüsselter Datentresor (ADR-0020): Zugriff nur für das eigene Konto, optimistische Nebenläufigkeit (If-Match →
 * 409), bedingter Abruf (304), Größen- und Ratengrenzen, Schlüsselfächer, Export (nur Chiffretext) und Löschen mit dem
 * Konto. Der Server sieht nie Klartext.
 */
import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AccountExportSchema, API_PREFIX, VAULT_LIMITS, VaultMetaSchema, VaultSchema, type VaultAccountSlot } from '@/domain/online/contract';
import { generateKeyPair, importPrivateKey } from '@/online/crypto';
import { createVaultKey, decryptSnapshot, encryptSnapshot, openAccountSlot } from '@/online/vaultCrypto';
import { b64, Client, makeApp, setRole, user, type TestEnv } from './helpers';

let env: TestEnv;
let anna: Client;
beforeEach(async () => {
  env = await makeApp();
  anna = await user(env.app, 'Anna');
});
afterEach(async () => {
  await env.app.close();
});

const slot = (): VaultAccountSlot => ({
  v: 1,
  kid: b64(12),
  epk: { kty: 'EC', crv: 'P-256', x: randomBytes(32).toString('base64url'), y: randomBytes(32).toString('base64url') },
  iv: b64(12),
  wrapped: b64(48),
});
const blob = (bytes = 4096 + 16) => ({ v: 1 as const, iv: b64(12), ct: b64(bytes) });
const put = (c: Client, ifMatch: string | null, body: unknown, path = '/vault') => c.req('PUT', path, body, ifMatch === null ? {} : { 'if-match': ifMatch });

describe('Datentresor', () => {
  it('nur angemeldet; ohne Tresor Version 0', async () => {
    const guest = new Client(env.app);
    expect((await guest.get('/vault')).status).toBe(401);
    expect((await put(guest, '"0"', { keys: { account: slot() }, blob: blob() })).status).toBe(401);
    const r = await anna.get('/vault');
    expect(r.status).toBe(200);
    expect(r.headers.etag).toBe('"0"');
    expect(VaultSchema.parse(r.body)).toEqual({ version: 0, size: 0, createdAt: null, updatedAt: null, keysUpdatedAt: null, keys: null, blob: null });
  });

  it('Anlegen, Konflikt (409) bei veralteter Version, bedingter Abruf (304)', async () => {
    expect((await put(anna, null, { keys: { account: slot() }, blob: blob() })).body.error).toBe('bad_request');
    const account = slot();
    const first = blob();
    const created = await put(anna, '"0"', { keys: { account }, blob: first });
    expect(created.status).toBe(200);
    expect(created.headers.etag).toBe('"1"');
    expect(VaultMetaSchema.parse(created.body)).toMatchObject({ version: 1, size: 4096 + 16 });

    // Zweites Gerät mit veraltetem Stand: 409 mit aktueller Version im ETag
    const stale = await put(anna, '"0"', { keys: { account }, blob: blob() });
    expect(stale.status).toBe(409);
    expect(stale.body.error).toBe('conflict');
    expect(stale.headers.etag).toBe('"1"');
    expect((await put(anna, '"5"', { keys: { account }, blob: blob() })).status).toBe(409);

    env.clock.advance(60_000);
    const second = blob(8192 + 16);
    const updated = await put(anna, '"1"', { keys: { account }, blob: second });
    expect(updated.body).toMatchObject({ version: 2, size: 8192 + 16 });
    expect(updated.body.updatedAt > updated.body.createdAt).toBe(true);
    // Schlüsselfach unverändert → Zeitpunkt der Schlüssel bleibt
    expect(updated.body.keysUpdatedAt).toBe(created.body.keysUpdatedAt);

    const got = await anna.get('/vault');
    expect(got.headers.etag).toBe('"2"');
    expect(got.body).toMatchObject({ version: 2, keys: { account, recovery: null }, blob: second });

    const same = await anna.raw('GET', '/vault', undefined, { 'if-none-match': '"2"' });
    expect(same.statusCode).toBe(304);
    expect(same.body).toBe('');
    expect((await anna.raw('GET', '/vault', undefined, { 'if-none-match': '"1"' })).statusCode).toBe(200);
  });

  it('jedes Konto sieht nur den eigenen Tresor', async () => {
    await put(anna, '"0"', { keys: { account: slot() }, blob: blob() });
    const ben = await user(env.app, 'Ben');
    expect((await ben.get('/vault')).body).toMatchObject({ version: 0, blob: null });
    expect((await put(ben, '"1"', { keys: { account: slot() }, blob: blob() })).status).toBe(409);
    expect((await put(ben, '"0"', { keys: { account: slot() }, blob: blob() })).body.version).toBe(1);
    expect((await anna.get('/vault')).body.version).toBe(1);
  });

  it('Größengrenze: über 5 MB → 413, ungültige Angaben → 400', async () => {
    const tooBig = await put(anna, '"0"', { keys: { account: slot() }, blob: blob(VAULT_LIMITS.maxBytes + 17) });
    expect(tooBig.status).toBe(413);
    expect(tooBig.body.error).toBe('payload_too_large');
    // Weit über der Body-Grenze: Fastify lehnt ab, bevor etwas geparst wird
    const huge = await put(anna, '"0"', { keys: { account: slot() }, blob: { v: 1, iv: b64(12), ct: 'A'.repeat(8 * 1024 * 1024) } });
    expect(huge.status).toBe(413);
    // Genau an der Grenze: erlaubt
    expect((await put(anna, '"0"', { keys: { account: slot() }, blob: blob(VAULT_LIMITS.maxBytes + 16) })).status).toBe(200);
    expect((await put(anna, '"1"', { keys: { account: slot() }, blob: { v: 1, iv: b64(8), ct: b64(64) } })).status).toBe(400);
    expect((await put(anna, '"1"', { keys: { account: { ...slot(), kid: 'x' } }, blob: blob() })).status).toBe(400);
    expect((await put(anna, '"1"', { blob: blob() })).status).toBe(400);
    expect((await put(anna, 'abc', { keys: { account: slot() }, blob: blob() })).status).toBe(400);
  });

  it('Ratenbegrenzung je Konto', async () => {
    await env.app.close();
    env = await makeApp({ rateLimits: { global: 1000, prelogin: 1000, login: 1000, register: 1000, reports: 1000, messages: 1000, posts: 1000, chat: 1000, verifications: 1000, vault: 2, recover: 100_000 } });
    anna = await user(env.app, 'Anna');
    expect((await put(anna, '"0"', { keys: { account: slot() }, blob: blob() })).status).toBe(200);
    expect((await put(anna, '"1"', { keys: { account: slot() }, blob: blob() })).status).toBe(200);
    expect((await put(anna, '"2"', { keys: { account: slot() }, blob: blob() })).status).toBe(429);
    const ben = await user(env.app, 'Ben');
    expect((await put(ben, '"0"', { keys: { account: slot() }, blob: blob() })).status).toBe(200);
  });

  it('Schlüsselfächer: Wiederherstellungsfach setzen, behalten, entfernen (Version des Inhalts bleibt)', async () => {
    const recovery = { iv: b64(12), ct: b64(48) };
    expect((await put(anna, '"0"', { recovery }, '/vault/keys')).status).toBe(404);
    const account = slot();
    await put(anna, '"0"', { keys: { account }, blob: blob() });
    expect((await put(anna, null, { recovery }, '/vault/keys')).status).toBe(400);
    expect((await put(anna, '"1"', {}, '/vault/keys')).status).toBe(400);
    expect((await put(anna, '"0"', { recovery }, '/vault/keys')).status).toBe(409);
    env.clock.advance(1000);
    const set = await put(anna, '"1"', { recovery }, '/vault/keys');
    expect(set.status).toBe(200);
    expect(set.body.version).toBe(1);
    expect(set.body.keysUpdatedAt > set.body.createdAt).toBe(true);
    expect((await anna.get('/vault')).body.keys).toEqual({ account, recovery });
    // Neuer Inhalt ohne Angabe von `recovery`: Fach bleibt
    await put(anna, '"1"', { keys: { account }, blob: blob() });
    expect((await anna.get('/vault')).body.keys.recovery).toEqual(recovery);
    // `null` entfernt es
    await put(anna, '"2"', { keys: { account, recovery: null }, blob: blob() });
    expect((await anna.get('/vault')).body.keys.recovery).toBeNull();
    // Kontofach austauschen (z. B. nach Schlüsselwechsel mit Wiederherstellung)
    const other = slot();
    expect((await put(anna, '"3"', { account: other }, '/vault/keys')).body.version).toBe(3);
    expect((await anna.get('/vault')).body.keys.account).toEqual(other);
  });

  it('gesperrte Konten lesen, schreiben aber nicht; ohne Altersbestätigung nutzbar (eigene Daten)', async () => {
    await put(anna, '"0"', { keys: { account: slot() }, blob: blob() });
    env.app.visu.db.run('UPDATE users SET suspended_until = ? WHERE id = ?', '2099-01-01T00:00:00.000Z', anna.id);
    expect((await anna.get('/vault')).status).toBe(200);
    expect((await put(anna, '"1"', { keys: { account: slot() }, blob: blob() })).body.error).toBe('suspended');

    await env.app.close();
    env = await makeApp({ ageVerification: 'mock' });
    const cara = await user(env.app, 'Cara');
    expect((await cara.get('/conversations')).body.error).toBe('age_verification_required');
    expect((await put(cara, '"0"', { keys: { account: slot() }, blob: blob() })).status).toBe(200);
    expect((await cara.get('/vault')).body.version).toBe(1);
  });

  it('Export enthält nur Chiffretext; Kontolöschung entfernt den Tresor', async () => {
    const account = slot();
    const data = blob();
    await put(anna, '"0"', { keys: { account }, blob: data });
    const exp = AccountExportSchema.parse((await anna.raw('GET', '/me/export')).json());
    expect(exp.vault).toMatchObject({ version: 1, keys: { account, recovery: null }, blob: data });

    const ben = await user(env.app, 'Ben');
    expect(AccountExportSchema.parse((await ben.raw('GET', '/me/export')).json()).vault).toBeNull();

    expect((await anna.del('/me', { authSecret: anna.authSecret })).status).toBe(200);
    expect(env.app.visu.db.get('SELECT 1 AS x FROM vaults WHERE user_id = ?', anna.id)).toBeUndefined();
  });

  it('Ende-zu-Ende: echter Schlüssel, Server speichert nur Chiffretext, nur der private Schlüssel öffnet', async () => {
    await env.app.close();
    env = await makeApp();
    const keys = await generateKeyPair();
    const dana = await new Client(env.app).register('Dana', { publicKey: keys.publicJwk });
    const marker = 'GEHEIMER-ALIAS-' + 'x'.repeat(5000);
    const { vaultKey, slot: account } = await createVaultKey(keys.publicJwk, dana.id);
    const sealed = await encryptSnapshot(vaultKey, JSON.stringify({ alias: marker }), { userId: dana.id, version: 1 });
    expect((await put(dana, '"0"', { keys: { account }, blob: sealed })).status).toBe(200);

    const row = env.app.visu.db.get<{ ct: Uint8Array; key_account: string }>('SELECT ct, key_account FROM vaults WHERE user_id = ?', dana.id)!;
    expect(Buffer.from(row.ct).toString('latin1')).not.toContain('GEHEIM');
    expect(row.ct.length % VAULT_LIMITS.padBlock).toBe(16); // aufgefüllt + GCM-Tag

    // Anderes Gerät: nur mit dem privaten Schlüssel
    const got = VaultSchema.parse((await dana.get('/vault')).body);
    const opened = await openAccountSlot(await importPrivateKey(keys.privateJwk), got.keys!.account, dana.id);
    expect(JSON.parse(await decryptSnapshot(opened, got.blob!, { userId: dana.id, version: got.version })).alias).toBe(marker);
    // Server verschiebt den Stand auf eine andere Version → AAD passt nicht
    await expect(decryptSnapshot(opened, got.blob!, { userId: dana.id, version: 2 })).rejects.toThrow('decrypt_failed');
  });

  it('CORS erlaubt PUT, If-Match/If-None-Match und gibt den ETag frei', async () => {
    const pre = await env.app.inject({
      method: 'OPTIONS',
      url: `${API_PREFIX}/vault`,
      headers: { origin: 'https://app.visu.test', 'access-control-request-method': 'PUT' },
    });
    expect(pre.statusCode).toBe(204);
    expect(pre.headers['access-control-allow-methods']).toContain('PUT');
    expect(pre.headers['access-control-allow-headers']).toContain('if-match');
    expect(pre.headers['access-control-allow-headers']).toContain('if-none-match');
    const got = await anna.req('GET', '/vault', undefined, { origin: 'https://app.visu.test' });
    expect(got.headers['access-control-expose-headers']).toContain('etag');
    expect(got.headers['cache-control']).toBe('no-store');
  });

  it('Moderationsrolle ändert nichts am Zugriff', async () => {
    await put(anna, '"0"', { keys: { account: slot() }, blob: blob() });
    const mod = await user(env.app, 'Moritz');
    setRole(env.app, mod, 'admin');
    expect((await mod.get('/vault')).body).toMatchObject({ version: 0, blob: null });
  });
});
