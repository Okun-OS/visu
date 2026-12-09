import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { API_PREFIX, ConversationListSchema, DirectMessageSchema, MessagePageSchema, PeerKeySchema, SESSION_COOKIE, ServerEventSchema } from '@/domain/online/contract';
import { decryptMessage, deriveAuthSecret, deriveConversationKey, deriveKeyEncryptionKey, encryptMessage, generateKeyPair, randomSalt, sealPrivateKey, unsealPrivateKey } from '@/online/crypto';
import type { ServerEvent } from '@/server/src/events/bus';
import { Client, makeApp, registerBody, user, type TestEnv } from './helpers';

let env: TestEnv;
let anna: Client;
let ben: Client;
beforeEach(async () => {
  env = await makeApp();
  anna = await user(env.app, 'Anna');
  ben = await user(env.app, 'Ben');
});
afterEach(async () => {
  await env.app.close();
});

const sealed = { iv: 'AAAAAAAAAAAAAAAA', ct: 'Q2hpZmZyZXRleHQ=' };

describe('Direktnachrichten (Ende-zu-Ende)', () => {
  it('Ende-zu-Ende mit der Kryptografie der App: Server speichert nur IV und Chiffretext', async () => {
    // Registrierung wie in der App: Schlüsselpaar, versiegelter privater Schlüssel, authSecret aus dem Passwort.
    const it = 1000;
    async function register(pseudonym: string, password: string) {
      const authSalt = randomSalt();
      const encSalt = randomSalt();
      const id = await generateKeyPair();
      const c = new Client(env.app);
      const authSecret = await deriveAuthSecret(password, authSalt, it);
      const r = await c.post('/auth/register', {
        ...registerBody(pseudonym, authSecret),
        authSalt,
        encSalt,
        publicKey: id.publicJwk,
        encryptedPrivateKey: await sealPrivateKey(await deriveKeyEncryptionKey(password, encSalt, it), id.privateJwk),
      });
      expect(r.status).toBe(201);
      c.me = r.body;
      return { c, password };
    }
    const cara = await register('Cara', 'pferd-batterie-heft');
    const dora = await register('Dora', 'korrekt-klammer-87');
    // Dora meldet sich auf einem neuen Gerät an: prelogin → authSecret → login → privaten Schlüssel öffnen
    const device = new Client(env.app);
    const pre = (await device.post('/auth/prelogin', { pseudonym: 'Dora' })).body;
    const login = await device.post('/auth/login', { pseudonym: 'Dora', authSecret: await deriveAuthSecret(dora.password, pre.authSalt, it) });
    expect(login.status).toBe(200);
    const doraKey = await unsealPrivateKey(await deriveKeyEncryptionKey(dora.password, login.body.keys.encSalt, it), login.body.keys.encryptedPrivateKey);

    const caraMe = (await cara.c.get('/me')).body;
    const caraKey = await unsealPrivateKey(await deriveKeyEncryptionKey(cara.password, caraMe.keys.encSalt, it), caraMe.keys.encryptedPrivateKey);
    const doraPub = PeerKeySchema.parse((await cara.c.get(`/users/${dora.c.id}/key`)).body);
    const ctx = { from: cara.c.id, to: dora.c.id };
    const msg = await encryptMessage(await deriveConversationKey(caraKey, doraPub.publicKey, cara.c.id, dora.c.id), 'Hallo Dora, 14,2 cm', ctx);
    const sent = await cara.c.post('/messages', { to: dora.c.id, ...msg });
    expect(sent.status).toBe(201);
    DirectMessageSchema.parse(sent.body);

    const stored = env.app.visu.db.all<Record<string, unknown>>('SELECT * FROM direct_messages');
    expect(stored).toHaveLength(1);
    expect(Object.keys(stored[0]!).sort()).toEqual(['created_at', 'ct', 'id', 'iv', 'read_at', 'recipient_id', 'sender_id', 'seq']);
    expect(JSON.stringify(stored)).not.toContain('Hallo');

    const inbox = MessagePageSchema.parse((await device.get(`/conversations/${cara.c.id}/messages`)).body);
    const caraPub = (await device.get(`/users/${cara.c.id}/key`)).body.publicKey;
    expect(await decryptMessage(await deriveConversationKey(doraKey, caraPub, dora.c.id, cara.c.id), inbox.items[0]!, ctx)).toBe('Hallo Dora, 14,2 cm');
  });

  it('Gespräche mit ungelesenen Nachrichten, als gelesen markieren, SSE-Ereignis an Empfänger', async () => {
    const events: ServerEvent[] = [];
    const off = env.app.visu.bus.subscribe(ben.id, (e) => events.push(e));
    const m1 = (await anna.post('/messages', { to: ben.id, ...sealed })).body;
    await anna.post('/messages', { to: ben.id, ...sealed });
    off();
    expect(events).toHaveLength(2);
    expect(events[0]).toEqual({ type: 'message', from: anna.id, messageId: m1.id });
    ServerEventSchema.parse(events[0]);
    expect((await ben.get('/me')).body.unread.messages).toBe(2);
    const conv = ConversationListSchema.parse((await ben.get('/conversations')).body);
    expect(conv.items).toEqual([expect.objectContaining({ peer: expect.objectContaining({ pseudonym: 'Anna' }), unread: 2 })]);
    await ben.post(`/conversations/${anna.id}/read`);
    expect((await ben.get('/me')).body.unread.messages).toBe(0);
    expect((await anna.get('/conversations')).body.items[0].unread).toBe(0);
  });

  it('Dritte können fremde Gespräche nicht lesen', async () => {
    await anna.post('/messages', { to: ben.id, ...sealed });
    const cara = await user(env.app, 'Cara');
    const peek = await cara.get(`/conversations/${ben.id}/messages`);
    expect(peek.status).toBe(200);
    expect(peek.body.items).toEqual([]);
    expect((await cara.get('/conversations')).body.items).toEqual([]);
    expect((await new Client(env.app).get(`/conversations/${ben.id}/messages`)).status).toBe(401);
  });

  it('Größenlimits und Formatprüfung', async () => {
    expect((await anna.post('/messages', { to: ben.id, iv: sealed.iv, ct: 'A'.repeat(16_001) })).status).toBe(400);
    expect((await anna.post('/messages', { to: ben.id, iv: sealed.iv, ct: 'kein base64!' })).status).toBe(400);
    expect((await anna.post('/messages', { to: ben.id, iv: sealed.iv, ct: 'A'.repeat(70_000) })).status).toBe(413);
    expect((await anna.post('/messages', { to: anna.id, ...sealed })).status).toBe(400);
    expect((await anna.post('/messages', { to: 'unbekannt', ...sealed })).status).toBe(404);
    expect((await anna.post('/messages', { to: ben.id, iv: sealed.iv, ct: 'A'.repeat(16_000) })).status).toBe(201);
  });

  it('Blockieren verhindert Nachrichten in beide Richtungen', async () => {
    await ben.post(`/blocks/${anna.id}`);
    const a = await anna.post('/messages', { to: ben.id, ...sealed });
    expect(a.status).toBe(403);
    expect(a.body.error).toBe('blocked');
    expect((await ben.post('/messages', { to: anna.id, ...sealed })).body.error).toBe('blocked');
    // Schlüssel bleibt abrufbar (bisheriger Verlauf lesbar); nur Senden ist gesperrt
    expect((await anna.get(`/users/${ben.id}/key`)).status).toBe(200);
    await ben.del(`/blocks/${anna.id}`);
    expect((await anna.post('/messages', { to: ben.id, ...sealed })).status).toBe(201);
  });
});

describe('Server-Sent Events', () => {
  it('nur angemeldet; Stream liefert Ereignisse an die richtige Person', async () => {
    expect((await new Client(env.app).get('/events')).status).toBe(401);
    const ac = new AbortController();
    const res = await env.app.inject({
      method: 'GET',
      url: `${API_PREFIX}/events`,
      headers: { cookie: `${SESSION_COOKIE}=${ben.cookie}` },
      payloadAsStream: true,
      signal: ac.signal,
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/event-stream');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(env.app.visu.bus.count(ben.id)).toBe(1);
    const stream = res.stream();
    let text = '';
    stream.on('data', (chunk: Buffer) => (text += chunk.toString('utf8')));
    stream.on('error', () => {});
    const sent = (await anna.post('/messages', { to: ben.id, ...sealed })).body;
    await new Promise((r) => setTimeout(r, 20));
    expect(text).toContain('event: message');
    const first = text.split('\n').find((l) => l.startsWith('data: '))!;
    expect(ServerEventSchema.parse(JSON.parse(first.slice(6)))).toEqual({ type: 'message', from: anna.id, messageId: sent.id });
    ac.abort();
  });

  it('sendet Pings im eingestellten Abstand und begrenzt offene Verbindungen', async () => {
    await env.app.close();
    env = await makeApp({ pingIntervalMs: 10, maxStreamsPerUser: 1 });
    const c = await user(env.app, 'Cara');
    const res = await env.app.inject({ method: 'GET', url: `${API_PREFIX}/events`, headers: { cookie: `${SESSION_COOKIE}=${c.cookie}` }, payloadAsStream: true });
    let text = '';
    res.stream().on('data', (chunk: Buffer) => (text += chunk.toString('utf8')));
    await new Promise((r) => setTimeout(r, 40));
    expect(text).toContain('event: ping');
    expect(text).toContain('data: {"type":"ping"}');
    const second = await c.get('/events');
    expect(second.status).toBe(429);
  });
});
