/**
 * Synchronisation Ende zu Ende im Prozess (ADR-0020): echte Fastify-Anwendung (In-Memory-SQLite, `inject`), echte
 * Web-Crypto-Schlüssel, fake-indexeddb je „Gerät“. Geprüft werden: Gerät A legt an → Gerät B sieht es, Änderungen und
 * Löschungen kommen zurück, Konflikte, Offline-Warteschlange über ein Neuladen, 409-Wiederholung, Sperre bis zum
 * Entsperren, gespeicherter Schlüssel, Konto-Wechsel auf einem Gerät, Abmelden mit Löschen, Einstellungen, das
 * Änderungsprotokoll und der Erhalt unbekannter Datensätze.
 */
import type { FastifyInstance } from 'fastify';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Competition, Entry } from '@/domain/competition/competition';
import { defaultContent, newProfile } from '@/domain/measurement/defaults';
import { MeSchema, SESSION_COOKIE, API_PREFIX, type Me } from '@/domain/online/contract';
import { buildSnapshot, parseSnapshot, recordKey, type VaultRecord } from '@/domain/sync/vault';
import { generateKeyPair, importPrivateKey } from '@/online/crypto';
import { useOnline } from '@/online/session';
import { createVaultApi } from '@/online/vaultApi';
import { createVaultKey, decryptSnapshot, encryptSnapshot, openAccountSlot } from '@/online/vaultCrypto';
import { buildApp } from '@/server/src/app';
import { deleteComparison, listComparisons, saveComparison } from '@/storage/comparisons';
import { deleteCompetition, listCompetitions, listEntries, putCompetition, putEntries } from '@/storage/competitions';
import { getDb, setDbForTesting, VisuDatabase } from '@/storage/db';
import { recordHistory } from '@/storage/history';
import { deleteProfile, getProfile, listProfiles, renameProfile, saveProfile, toggleFavorite } from '@/storage/profiles';
import {
  resetVault,
  resetVaultSyncForTesting,
  resolveAccountMismatch,
  signOutDevice,
  startVaultSync,
  syncIdle,
  syncNow,
  useSyncStore,
  type SyncSettingsAdapter,
} from '@/storage/sync';
import { Clock, registerBody, testConfig } from '../server/helpers';

const SERVER = 'http://visu.test';

class MemoryStorage {
  private m = new Map<string, string>();
  get length() {
    return this.m.size;
  }
  clear() {
    this.m.clear();
  }
  getItem(k: string) {
    return this.m.has(k) ? this.m.get(k)! : null;
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null;
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
  setItem(k: string, v: string) {
    this.m.set(k, String(v));
  }
}

let app: FastifyInstance;
let n = 0;

interface Account {
  me: Me;
  authSecret: string;
  privateKey: CryptoKey;
  privateJwk: JsonWebKey;
}

interface Device {
  db: VisuDatabase;
  cookie: string | null;
  online: boolean;
  /** Wird vor dem Weiterleiten eines PUT aufgerufen (zum Simulieren gleichzeitiger Schreibvorgänge). */
  beforePut?: () => Promise<void>;
  settings?: FakeSettings;
  /** Protokoll „METHODE pfad status“ aller Anfragen dieses Geräts. */
  log: string[];
}

let current: Device | null = null;

async function inject(dev: Device, input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  if (!dev.online) throw new TypeError('fetch failed (offline)');
  const url = new URL(String(input));
  const headers: Record<string, string> = {};
  new Headers(init.headers).forEach((v, k) => (headers[k] = v));
  if (dev.cookie) headers.cookie = `${SESSION_COOKIE}=${dev.cookie}`;
  const method = (init.method ?? 'GET') as 'GET';
  if (method === ('PUT' as 'GET') && dev.beforePut) {
    const hook = dev.beforePut;
    dev.beforePut = undefined;
    await hook();
  }
  const res = await app.inject({ method, url: url.pathname, headers, ...(init.body !== undefined ? { payload: String(init.body) } : {}) });
  dev.log.push(`${method} ${url.pathname.replace(API_PREFIX, '')} ${res.statusCode}`);
  const set = res.cookies.find((c) => c.name === SESSION_COOKIE);
  if (set) dev.cookie = set.value || null;
  const h = new Headers();
  for (const [k, v] of Object.entries(res.headers)) if (v !== undefined && k !== 'set-cookie') h.set(k, String(v));
  return new Response(res.statusCode === 304 || res.statusCode === 204 ? null : res.body, { status: res.statusCode, headers: h });
}

/** Globales fetch → aktuelles Gerät (auch für `logout()`/`refreshSession()` über den allgemeinen API-Client). */
const routedFetch: typeof fetch = (input, init) => {
  if (!current) return Promise.reject(new TypeError('kein Gerät'));
  return inject(current, input, init);
};

class FakeSettings implements SyncSettingsAdapter {
  data: Record<string, unknown> = { app: { unitSystem: 'metric' } };
  applied: unknown[] = [];
  private listeners = new Set<() => void>();
  read() {
    return structuredClone(this.data);
  }
  apply(data: unknown) {
    this.applied.push(data);
    this.data = structuredClone(data) as Record<string, unknown>;
    return true;
  }
  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  change(patch: Record<string, unknown>) {
    this.data = { app: { ...(this.data.app as object), ...patch } };
    for (const l of this.listeners) l();
  }
}

async function registerAccount(pseudonym: string): Promise<Account & { cookie: string }> {
  const pair = await generateKeyPair();
  const body = { ...registerBody(pseudonym), publicKey: pair.publicJwk };
  const res = await app.inject({ method: 'POST', url: `${API_PREFIX}/auth/register`, headers: { 'x-visu-client': '1' }, payload: body });
  expect(res.statusCode).toBe(201);
  const cookie = res.cookies.find((c) => c.name === SESSION_COOKIE)!.value;
  return { me: MeSchema.parse(res.json()), authSecret: body.authSecret, privateKey: await importPrivateKey(pair.privateJwk), privateJwk: pair.privateJwk, cookie };
}

/** Anmeldung auf einem weiteren Gerät (eigene Sitzung). */
async function loginCookie(acc: Account): Promise<string> {
  const res = await app.inject({ method: 'POST', url: `${API_PREFIX}/auth/login`, headers: { 'x-visu-client': '1' }, payload: { pseudonym: acc.me.user.pseudonym, authSecret: acc.authSecret } });
  expect(res.statusCode).toBe(200);
  return res.cookies.find((c) => c.name === SESSION_COOKIE)!.value;
}

function newDevice(cookie: string | null, name = `visu-sync-${n++}`): Device {
  return { db: new VisuDatabase(name), cookie, online: true, log: [] };
}

/** Wechselt auf ein Gerät: Synchronisation neu starten, angemeldet mit `acc` (privater Schlüssel nur falls entsperrt). */
async function use(dev: Device, acc: Account | null, unlocked: boolean): Promise<void> {
  await syncIdle();
  resetVaultSyncForTesting();
  current = dev;
  setDbForTesting(dev.db);
  await dev.db.open();
  useOnline.setState({
    enabled: true,
    serverUrl: SERVER,
    consentAt: '2027-01-01T00:00:00.000Z',
    status: acc ? 'loggedIn' : 'loggedOut',
    me: acc?.me ?? null,
    privateKey: acc && unlocked ? acc.privateKey : null,
  });
  startVaultSync({ debounceMs: 5, ...(dev.settings ? { settings: dev.settings } : {}) });
  await syncIdle();
}

const status = () => useSyncStore.getState();
const content = () => defaultContent();

/** Tresor direkt lesen (wie ein drittes Gerät mit entsperrtem Schlüssel). */
async function readVault(dev: Device, acc: Account) {
  const api = createVaultApi({ serverUrl: SERVER, fetch: (i, init) => inject(dev, i, init) });
  const got = await api.get();
  if (got.notModified || !got.vault.blob || !got.vault.keys) throw new Error('kein Tresor');
  const vk = await openAccountSlot(acc.privateKey, got.vault.keys.account, acc.me.user.id);
  const snap = parseSnapshot(await decryptSnapshot(vk, got.vault.blob, { userId: acc.me.user.id, version: got.vault.version }));
  return { api, vk, vault: got.vault, records: snap.records };
}

/** Tresor direkt schreiben (gleichzeitiges drittes Gerät). */
async function writeVault(dev: Device, acc: Account, change: (records: VaultRecord[]) => VaultRecord[]): Promise<void> {
  const { api, vk, vault, records } = await readVault(dev, acc);
  const blob = await encryptSnapshot(vk, JSON.stringify(buildSnapshot(change(records), new Date())), { userId: acc.me.user.id, version: vault.version + 1 });
  await api.put(vault.version, { keys: { account: vault.keys!.account }, blob });
}

beforeAll(() => {
  vi.stubGlobal('localStorage', new MemoryStorage());
  vi.stubGlobal('fetch', routedFetch);
});
afterAll(() => {
  vi.unstubAllGlobals();
});

let anna: Account & { cookie: string };
beforeEach(async () => {
  app = await buildApp(testConfig(new Clock(Date.now())));
  anna = await registerAccount('Anna');
});
afterEach(async () => {
  await syncIdle();
  resetVaultSyncForTesting();
  setDbForTesting(null);
  current = null;
  await app.close();
});

describe('Synchronisation zwischen Geräten', () => {
  it('Gerät A legt an, Gerät B sieht es; Änderungen und Löschungen kommen zurück', async () => {
    const a = newDevice(anna.cookie);
    await use(a, anna, true);
    expect(status().phase).toBe('synced');
    const p1 = await saveProfile({ alias: 'Erste Person', content: content() });
    const p2 = await saveProfile({ alias: 'Zweite Person', content: content() });
    const cmp = await saveComparison({ name: 'Vergleich', profileIds: [p1.id, p2.id], cameraMode: 'side', displayMode: 'sideBySide', referenceObjectIds: [] });
    await syncIdle();
    expect(status()).toMatchObject({ phase: 'synced', pending: false });
    expect(status().version).toBeGreaterThanOrEqual(2);

    // Server: nur Chiffretext
    const row = app.visu.db.get<{ ct: Uint8Array }>('SELECT ct FROM vaults WHERE user_id = ?', anna.me.user.id)!;
    expect(Buffer.from(row.ct).toString('latin1')).not.toContain('Person');

    // Gerät B: Anmeldung (privater Schlüssel entsperrt) → Daten erscheinen
    const b = newDevice(await loginCookie(anna));
    await use(b, anna, true);
    expect(status()).toMatchObject({ phase: 'synced', pending: false });
    expect((await listProfiles()).map((p) => p.alias).sort()).toEqual(['Erste Person', 'Zweite Person']);
    expect((await listComparisons()).map((c) => c.id)).toEqual([cmp.id]);
    expect((await getProfile(p1.id))!.measurements.lengthMm).toBe(p1.measurements.lengthMm);

    // B ändert und löscht (Löschen passt den Vergleich an)
    await renameProfile(p1.id, 'Umbenannt');
    await deleteProfile(p2.id);
    await syncIdle();
    expect(status().pending).toBe(false);

    // Zurück auf A (gespeicherter Schlüssel, ohne Passwort)
    await use(a, anna, false);
    expect(status().phase).toBe('synced');
    expect((await listProfiles()).map((p) => p.alias)).toEqual(['Umbenannt']);
    expect((await listComparisons())[0]!.profileIds).toEqual([p1.id]);
    expect(await getDb().syncLog.get(recordKey('profiles', p2.id))).toMatchObject({ deleted: true });
  });

  it('Konflikt: beide Geräte ändern dieselbe Person – die spätere Änderung gewinnt, „Konflikt gelöst“', async () => {
    const a = newDevice(anna.cookie);
    await use(a, anna, true);
    const p = await saveProfile({ alias: 'Start', content: content() });
    await syncIdle();
    const b = newDevice(await loginCookie(anna));
    await use(b, anna, true);
    expect(await getProfile(p.id)).toBeDefined();

    // A ist offline und ändert zuerst
    await use(a, anna, false);
    a.online = false;
    await renameProfile(p.id, 'Von A');
    await syncIdle();
    expect(status()).toMatchObject({ phase: 'offline', pending: true });

    // B ändert später und synchronisiert
    await use(b, anna, false);
    await renameProfile(p.id, 'Von B');
    await syncIdle();
    expect(status().pending).toBe(false);

    // A wieder online: spätere Änderung (B) gewinnt, Konflikt gemeldet
    a.online = true;
    await use(a, anna, false);
    expect((await getProfile(p.id))!.alias).toBe('Von B');
    expect(status()).toMatchObject({ phase: 'synced', conflicts: 1, pending: false });
    expect(status().conflictsAt).not.toBeNull();
  });

  it('Nachsehen ohne Änderungen kostet nur ein 304; gesperrt lädt nichts herunter', async () => {
    const a = newDevice(anna.cookie);
    await use(a, anna, true);
    await saveProfile({ alias: 'P', content: content() });
    await syncIdle();
    a.log.length = 0;
    await syncNow();
    expect(a.log).toEqual(['GET /vault 304']);
    expect(status()).toMatchObject({ phase: 'synced', pending: false });

    // Neues Gerät ohne Schlüssel: einmal abrufen (Tresor gibt es), danach gesperrt; lokale Änderungen warten
    const c = newDevice(await loginCookie(anna));
    await use(c, anna, false);
    expect(status().phase).toBe('locked');
    await saveProfile({ alias: 'Wartet', content: content() });
    await syncIdle();
    expect(status()).toMatchObject({ phase: 'locked', pending: true });
    c.log.length = 0;
    await syncNow();
    // Zustand unbekannt (noch nie abgeglichen) → ein Abruf; der Inhalt bleibt verschlossen
    expect(c.log).toEqual(['GET /vault 200']);
    expect(status().phase).toBe('locked');
  });

  it('offline: Änderungen warten – auch über ein Neuladen – und gehen danach hoch', async () => {
    const name = `visu-sync-reload-${n++}`;
    const a = newDevice(anna.cookie, name);
    await use(a, anna, true);
    a.online = false;
    await saveProfile({ alias: 'Unterwegs angelegt', content: content() });
    await syncIdle();
    expect(status()).toMatchObject({ phase: 'offline', pending: true });

    // Neuladen: neue Datenbankinstanz, Schlüssel nur noch in IndexedDB, wieder online
    resetVaultSyncForTesting();
    a.db.close();
    a.db = new VisuDatabase(name);
    a.online = true;
    await use(a, anna, false);
    expect(status()).toMatchObject({ phase: 'synced', pending: false });

    const b = newDevice(await loginCookie(anna));
    await use(b, anna, true);
    expect((await listProfiles()).map((p) => p.alias)).toEqual(['Unterwegs angelegt']);
  });

  it('409: Ein gleichzeitiger Schreibvorgang wird neu geladen und zusammengeführt', async () => {
    const a = newDevice(anna.cookie);
    await use(a, anna, true);
    await saveProfile({ alias: 'Von A', content: content() });
    await syncIdle();

    const other = newProfile('fremd-1', 'Von C', new Date(), content());
    a.beforePut = () => writeVault(a, anna, (rs) => [...rs, { table: 'profiles', id: other.id, mt: Date.now(), data: other }]);
    await saveProfile({ alias: 'Noch eine von A', content: content() });
    await syncIdle();
    expect(status()).toMatchObject({ phase: 'synced', pending: false });
    expect((await listProfiles()).map((p) => p.alias).sort()).toEqual(['Noch eine von A', 'Von A', 'Von C']);
    const { records } = await readVault(a, anna);
    expect(records.filter((r) => r.table === 'profiles')).toHaveLength(3);
  });

  it('ohne entsperrten Schlüssel gesperrt; nach dem Entsperren und nach einem Neuladen synchronisiert', async () => {
    const a = newDevice(anna.cookie);
    await use(a, anna, true);
    await saveProfile({ alias: 'Vorhanden', content: content() });
    await syncIdle();

    const c = newDevice(await loginCookie(anna));
    await use(c, anna, false);
    expect(status().phase).toBe('locked');
    expect(await listProfiles()).toEqual([]);

    useOnline.getState().setPrivateKey(anna.privateKey);
    await new Promise((r) => setTimeout(r, 10));
    await syncIdle();
    expect(status().phase).toBe('synced');
    expect((await listProfiles()).map((p) => p.alias)).toEqual(['Vorhanden']);
    expect((await getDb().meta.get('sync.key'))?.value).toMatchObject({ userId: anna.me.user.id });

    // Neuladen ohne Passwort: gespeicherter, nicht exportierbarer Schlüssel genügt
    await use(c, anna, false);
    expect(status().phase).toBe('synced');

    // Abmelden: Schlüssel wird vergessen, lokale Daten bleiben
    useOnline.getState().clearSession('loggedOut');
    await new Promise((r) => setTimeout(r, 10));
    expect(await getDb().meta.get('sync.key')).toBeUndefined();
    expect(status().phase).toBe('off');
    expect(await listProfiles()).toHaveLength(1);
  });

  it('anderes Konto auf demselben Gerät: kein automatisches Zusammenführen; ersetzen oder übernehmen', async () => {
    const a = newDevice(anna.cookie);
    await use(a, anna, true);
    await saveProfile({ alias: 'Annas Person', content: content() });
    await syncIdle();

    const ben = await registerAccount('Ben');
    a.cookie = ben.cookie;
    await use(a, ben, true);
    expect(status().phase).toBe('mismatch');
    expect(await readVaultOrNull(a, ben)).toBeNull();

    await resolveAccountMismatch('replace');
    await syncIdle();
    expect(status().phase).toBe('synced');
    expect(await listProfiles()).toEqual([]);
    expect((await readVault(a, ben)).records).toEqual([]);

    // Übernehmen: Bens lokale Daten wandern in Caras Konto
    await saveProfile({ alias: 'Bens Person', content: content() });
    await syncIdle();
    const cara = await registerAccount('Cara');
    a.cookie = cara.cookie;
    await use(a, cara, true);
    expect(status().phase).toBe('mismatch');
    await resolveAccountMismatch('merge');
    await syncIdle();
    expect(status().phase).toBe('synced');
    expect((await readVault(a, cara)).records.map((r) => (r.data as { alias?: string }).alias)).toEqual(['Bens Person']);
  });

  it('Abmelden mit „lokale Daten löschen“: Gerät leer, Server-Adresse bleibt, Kontodaten bleiben im Tresor', async () => {
    const a = newDevice(anna.cookie);
    await use(a, anna, true);
    localStorage.setItem('visu-editor-draft', '{"entwurf":true}');
    await saveProfile({ alias: 'Bleibt im Konto', content: content() });
    await syncIdle();
    // Online-Einstellungen wie im Browser (der Store wurde hier vor dem localStorage-Stub erzeugt)
    localStorage.setItem('visu-online', JSON.stringify({ state: { enabled: true, serverUrl: SERVER }, version: 1 }));

    const result = await signOutDevice({ wipeLocal: true });
    expect(result.unsynced).toBe(false);
    expect(await listProfiles()).toEqual([]);
    expect(localStorage.getItem('visu-editor-draft')).toBeNull();
    expect(localStorage.getItem('visu-online')).not.toBeNull();
    expect(useOnline.getState().status).toBe('loggedOut');
    expect(status().phase).toBe('off');
    // Sitzung auf dem Server beendet
    expect((await app.inject({ method: 'GET', url: `${API_PREFIX}/vault`, headers: { cookie: `${SESSION_COOKIE}=${anna.cookie}` } })).statusCode).toBe(401);

    const b = newDevice(await loginCookie(anna));
    await use(b, anna, true);
    expect((await listProfiles()).map((p) => p.alias)).toEqual(['Bleibt im Konto']);
  });

  it('Einstellungen: nur auf einem Gerät geänderte Einstellungen wandern mit', async () => {
    const a = newDevice(anna.cookie);
    a.settings = new FakeSettings();
    await use(a, anna, true);
    const b = newDevice(await loginCookie(anna));
    b.settings = new FakeSettings();
    b.settings.data = { app: { unitSystem: 'imperial' } };
    await use(b, anna, true);
    // Unberührte Einstellungen von B überschreiben nichts und werden nicht hochgeladen
    expect((await readVault(b, anna)).records.filter((r) => r.table === 'settings')).toEqual([]);

    await use(a, anna, false);
    a.settings.change({ unitSystem: 'metric', theme: 'light' });
    await new Promise((r) => setTimeout(r, 10));
    await syncIdle();
    expect((await readVault(a, anna)).records.find((r) => r.table === 'settings')?.data).toEqual({ app: { unitSystem: 'metric', theme: 'light' } });

    await use(b, anna, false);
    expect(b.settings.applied).toEqual([{ app: { unitSystem: 'metric', theme: 'light' } }]);
    expect(b.settings.data).toEqual({ app: { unitSystem: 'metric', theme: 'light' } });
  });

  it('nicht lesbarer Tresor (neues Schlüsselpaar ohne Wiederherstellung): Fehler, dann mit lokalen Daten neu anlegen', async () => {
    const a = newDevice(anna.cookie);
    await use(a, anna, true);
    await saveProfile({ alias: 'Lokal', content: content() });
    await syncIdle();
    // Kontofach für einen fremden Schlüssel (wie nach einem Schlüsselwechsel ohne Neuverpackung)
    const stranger = await generateKeyPair();
    const foreign = await createVaultKey(stranger.publicJwk, anna.me.user.id);
    const api = createVaultApi({ serverUrl: SERVER, fetch: (i, init) => inject(a, i, init) });
    const got = await api.get();
    if (got.notModified) throw new Error('unerwartet');
    await api.put(got.vault.version, {
      keys: { account: foreign.slot },
      blob: await encryptSnapshot(foreign.vaultKey, JSON.stringify(buildSnapshot([], new Date())), { userId: anna.me.user.id, version: got.vault.version + 1 }),
    });

    const b = newDevice(await loginCookie(anna));
    await use(b, anna, true);
    expect(status()).toMatchObject({ phase: 'error', error: 'decrypt' });

    // Gerät A setzt mit seinen Daten neu auf; B kann danach wieder lesen
    await use(a, anna, true);
    await resetVault();
    await syncIdle();
    expect(status().phase).toBe('synced');
    await use(b, anna, true);
    expect(status().phase).toBe('synced');
    expect((await listProfiles()).map((p) => p.alias)).toEqual(['Lokal']);
  });

  it('unbekannte und ungültige Datensätze bleiben im Tresor, werden aber nicht lokal geschrieben', async () => {
    const a = newDevice(anna.cookie);
    await use(a, anna, true);
    await saveProfile({ alias: 'Gültig', content: content() });
    await syncIdle();
    await writeVault(a, anna, (rs) => [
      ...rs,
      { table: 'zukunft', id: 'z1', mt: Date.now(), data: { neu: true } },
      { table: 'profiles', id: 'kaputt', mt: Date.now(), data: { id: 'kaputt', alias: '' } },
    ]);
    await syncNow();
    await saveProfile({ alias: 'Neu lokal', content: content() });
    await syncIdle();
    expect((await listProfiles()).map((p) => p.alias).sort()).toEqual(['Gültig', 'Neu lokal']);
    const ids = (await readVault(a, anna)).records.map((r) => recordKey(r.table, r.id));
    expect(ids).toContain('zukunft:z1');
    expect(ids).toContain('profiles:kaputt');
    expect(ids.filter((k) => k.startsWith('profiles:'))).toHaveLength(3);
  });
});

async function readVaultOrNull(dev: Device, acc: Account) {
  try {
    return await readVault(dev, acc);
  } catch {
    return null;
  }
}

describe('Änderungsprotokoll (Dexie-Middleware)', () => {
  let db: VisuDatabase;
  beforeEach(async () => {
    db = new VisuDatabase(`visu-log-${n++}`);
    setDbForTesting(db);
    await db.open();
  });

  const comp: Competition = {
    id: 'c1',
    schemaVersion: 1,
    ownerId: 'o',
    title: 'T',
    metric: { kind: 'length' },
    direction: 'desc',
    protocol: { state: 'erect', lengthReference: 'bonePressed', lengthPath: 'straight', primaryCircumference: 'mid', measuredBy: 'self' },
    visibility: 'private',
    participantLimit: 5,
    startAt: '2026-12-01T00:00:00.000Z',
    endAt: '2026-12-31T00:00:00.000Z',
    tiePolicy: 'shared',
    inviteCodes: [],
    status: 'active',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
  const entry = (id: string): Entry => ({
    id,
    competitionId: 'c1',
    pseudonym: id,
    consentAt: '2026-12-02T00:00:00.000Z',
    submittedValue: 130,
    provenance: 'selfReported',
    protocol: comp.protocol,
    submittedAt: '2026-12-02T00:00:00.000Z',
  });

  it('erfasst jeden Schreibweg atomar mit streng steigender Änderungszeit', async () => {
    const p = await saveProfile({ alias: 'P', content: content() });
    const first = (await db.syncLog.get(recordKey('profiles', p.id)))!;
    expect(first).toMatchObject({ table: 'profiles', id: p.id, deleted: false });

    // Favorit ändert `updatedAt` nicht – das Protokoll erfasst es trotzdem
    await toggleFavorite(p.id);
    const fav = (await db.syncLog.get(recordKey('profiles', p.id)))!;
    expect(fav.mt).toBeGreaterThan(first.mt);

    await putCompetition(comp);
    await putEntries([entry('e1'), entry('e2')]);
    expect(await db.syncLog.where('key').startsWith('entries:').count()).toBe(2);
    await deleteCompetition('c1'); // Einträge per where().delete()
    expect(await listCompetitions()).toEqual([]);
    expect(await listEntries('c1')).toEqual([]);
    expect((await db.syncLog.get('entries:e1'))!.deleted).toBe(true);
    expect((await db.syncLog.get('competitions:c1'))!.deleted).toBe(true);

    const c = await saveComparison({ name: 'V', profileIds: [p.id], cameraMode: 'side', displayMode: 'sideBySide', referenceObjectIds: [] });
    await deleteComparison(c.id);
    expect((await db.syncLog.get(recordKey('comparisons', c.id)))!.deleted).toBe(true);

    // clear() = Bereichslöschung
    await saveProfile({ alias: 'Q', content: content() });
    await db.profiles.clear();
    const logs = await db.syncLog.where('key').startsWith('profiles:').toArray();
    expect(logs).toHaveLength(2);
    expect(logs.every((l) => l.deleted)).toBe(true);

    // Verlauf und Kalibrierung werden nicht synchronisiert
    await recordHistory({ kind: 'profile-opened', refId: 'x', label: 'x' });
    expect(await db.syncLog.where('key').startsWith('history:').count()).toBe(0);
  });

  it('eine abgebrochene Transaktion hinterlässt keinen Protokolleintrag', async () => {
    const p = newProfile('abbruch', 'A', new Date(), content());
    await expect(
      db.transaction('rw', db.profiles, async () => {
        await db.profiles.put(p);
        throw new Error('Abbruch');
      }),
    ).rejects.toThrow('Abbruch');
    expect(await db.profiles.get('abbruch')).toBeUndefined();
    expect(await db.syncLog.get('profiles:abbruch')).toBeUndefined();
  });
});
