/**
 * Synchronisation der lokalen Daten über den Ende-zu-Ende-verschlüsselten Datentresor (ADR-0020).
 *
 * Ablauf eines Abgleichs (nur angemeldet – ohne Anmeldung bleibt alles lokal wie bisher):
 *  1. Abrufen – ohne lokale Änderungen bedingt (`If-None-Match`; 304 = nichts zu tun).
 *  2. Tresorschlüssel: aus dem Speicher dieses Geräts, sonst Kontofach mit dem entsperrten privaten Schlüssel öffnen;
 *     gibt es noch keinen Tresor, wird ein Schlüssel erzeugt (dafür genügt der öffentliche Kontoschlüssel).
 *  3. Entschlüsseln, je Datensatz zusammenführen (`domain/sync/vault.ts`), Gewinner des Servers lokal übernehmen.
 *  4. Weicht der zusammengeführte Stand vom Server ab: verschlüsseln und mit `If-Match` hochladen; 409 → erneut ab 1.
 *  5. Stand merken: Version, Index `Schlüssel → mt` (Grundlage der Konflikterkennung) und Konto-Bindung.
 *
 * Auslöser: Anmeldung/Entsperren, lokale Änderungen (verzögert), „Jetzt synchronisieren“, Wieder-online, Rückkehr in
 * den Tab und alle 5 Minuten. Offline bleiben Änderungen im Änderungsprotokoll (`syncLog`) und gehen später hoch –
 * auch nach einem Neuladen.
 *
 * Schlüssel auf dem Gerät: Der Tresorschlüssel liegt nicht exportierbar in IndexedDB (`meta`), damit nach einem
 * Neuladen ohne Passworteingabe synchronisiert werden kann. Er schützt nur, was ohnehin unverschlüsselt in derselben
 * Datenbank liegt; beim Abmelden wird er gelöscht.
 *
 * Konto-Bindung: Nach dem ersten Abgleich gehören die lokalen Daten zu diesem Konto. Meldet sich auf dem Gerät ein
 * anderes Konto an, wird nicht automatisch zusammengeführt (Status `mismatch`, Auswahl über `resolveAccountMismatch`).
 */
import { create } from 'zustand';
import { ComparisonSchema } from '@/domain/comparison/comparison';
import { CompetitionSchema, EntrySchema } from '@/domain/competition/competition';
import type { Me, VaultAccountSlot } from '@/domain/online/contract';
import {
  buildSnapshot,
  hasLocalChanges,
  mergeVault,
  parseSnapshot,
  recordKey,
  SETTINGS_RECORD_ID,
  SnapshotError,
  snapshotIndex,
  type VaultRecord,
} from '@/domain/sync/vault';
import { logout, refreshSession } from '@/online/actions';
import { ApiError } from '@/online/api';
import { CryptoFailure } from '@/online/crypto';
import { useOnline, type OnlineState } from '@/online/session';
import { createVaultApi, getVaultApi, VaultConflictError, type VaultApi } from '@/online/vaultApi';
import { createVaultKey, decryptSnapshot, encryptSnapshot, openAccountSlot, VaultTooLargeError, type VaultKey } from '@/online/vaultCrypto';
import { deleteAllLocalData, migrateProfile } from './backup';
import { getDb } from './db';
import { isTrackedTable, observeTime, onTrackedChange, stamp, TRACKED_TABLES, type TrackedTable } from './syncTracking';

// ------------------------------------------------------------------------------------------------- Zustand --

/**
 * - `off`: nicht angemeldet bzw. Online-Funktionen aus (Daten nur auf diesem Gerät)
 * - `locked`: Tresor vorhanden, aber Schlüssel gesperrt (Passwort eingeben/„entsperren“)
 * - `syncing`, `synced`, `offline` (Änderungen warten), `error`, `mismatch` (lokale Daten eines anderen Kontos)
 */
export type SyncPhase = 'off' | 'locked' | 'syncing' | 'synced' | 'offline' | 'error' | 'mismatch';
export type SyncErrorCode = 'tooLarge' | 'decrypt' | 'tooNew' | 'suspended' | 'rateLimited' | 'busy' | 'server';

export interface SyncStatus {
  phase: SyncPhase;
  /** Letzter erfolgreicher Abgleich (ISO). */
  lastSyncAt: string | null;
  /** Lokale Änderungen, die noch nicht im Tresor sind. */
  pending: boolean;
  /** Automatisch aufgelöste Konflikte beim letzten Abgleich mit Konflikten (neuere Änderung übernommen). */
  conflicts: number;
  conflictsAt: string | null;
  error: SyncErrorCode | null;
  /** Version des Tresors beim letzten Abgleich (0 = noch keiner). */
  version: number;
}

const INITIAL: SyncStatus = { phase: 'off', lastSyncAt: null, pending: false, conflicts: 0, conflictsAt: null, error: null, version: 0 };

/** Status der Synchronisation (für `useSyncStatus`/`<SyncStatus/>`). */
export const useSyncStore = create<SyncStatus>(() => ({ ...INITIAL }));

const set = (patch: Partial<SyncStatus>) => useSyncStore.setState(patch);

// --------------------------------------------------------------------------------------------- Einstellungen --

/** Anbindung der synchronisierten Einstellungen (localStorage), siehe `state/syncedSettings.ts`. */
export interface SyncSettingsAdapter {
  read(): unknown;
  /** Übernimmt Einstellungen eines anderen Geräts; `false` bei ungültigen Daten. */
  apply(data: unknown): boolean;
  /** Meldet lokale Änderungen (nicht die durch `apply`). */
  subscribe(onChange: () => void): () => void;
}

// -------------------------------------------------------------------------------------- Gespeicherter Stand --

const STATE_KEY = 'sync.state';
const KEY_KEY = 'sync.key';
const SETTINGS_KEY = recordKey('settings', SETTINGS_RECORD_ID);

interface StoredState {
  /** Konto, an das die lokalen Daten gebunden sind. */
  userId: string;
  version: number;
  lastSyncAt: string;
  /** `mt` je Schlüssel im Tresor nach dem letzten Abgleich. */
  base: Record<string, number>;
}

interface StoredKey {
  userId: string;
  kid: string;
  key: CryptoKey;
}

async function readState(): Promise<StoredState | null> {
  const rec = await getDb().meta.get(STATE_KEY);
  const v = rec?.value as StoredState | undefined;
  return v && typeof v.userId === 'string' && typeof v.version === 'number' && v.base && typeof v.base === 'object' ? v : null;
}

async function writeState(s: StoredState): Promise<void> {
  await getDb().meta.put({ key: STATE_KEY, value: s });
}

async function loadPersistedKey(userId: string): Promise<VaultKey | null> {
  try {
    const v = (await getDb().meta.get(KEY_KEY))?.value as StoredKey | undefined;
    return v && v.userId === userId && typeof v.kid === 'string' && v.key ? { kid: v.kid, key: v.key } : null;
  } catch {
    return null;
  }
}

async function persistKey(userId: string, vk: VaultKey): Promise<void> {
  try {
    await getDb().meta.put({ key: KEY_KEY, value: { userId, kid: vk.kid, key: vk.key } satisfies StoredKey });
  } catch {
    /* z. B. Browser ohne CryptoKey in IndexedDB: Schlüssel bleibt nur im Arbeitsspeicher */
  }
}

// ------------------------------------------------------------------------------------------ Lokaler Stand --

function fallbackMt(row: Record<string, unknown>): number {
  for (const f of ['updatedAt', 'submittedAt', 'createdAt']) {
    const t = typeof row[f] === 'string' ? Date.parse(row[f]) : NaN;
    if (Number.isFinite(t) && t > 0) return t;
  }
  return 1;
}

interface LocalState {
  records: VaultRecord[];
  /** `mt` laut Änderungsprotokoll je Schlüssel (fehlt = nie protokolliert). */
  logMt: Map<string, number>;
}

async function readLocal(): Promise<LocalState> {
  const db = getDb();
  const settings = options.settings;
  const state = await db.transaction('r', [db.profiles, db.comparisons, db.competitions, db.entries, db.syncLog], async () => {
    const log = new Map((await db.syncLog.toArray()).map((e) => [e.key, e]));
    const records: VaultRecord[] = [];
    const seen = new Set<string>();
    for (const table of TRACKED_TABLES) {
      const rows = (await db.table(table).toArray()) as Record<string, unknown>[];
      for (const row of rows) {
        const id = String(row.id);
        const key = recordKey(table, id);
        seen.add(key);
        records.push({ table, id, mt: log.get(key)?.mt ?? fallbackMt(row), data: row });
      }
    }
    for (const e of log.values()) {
      if (!seen.has(e.key) && e.deleted) records.push({ table: e.table, id: e.id, mt: e.mt, deleted: true });
    }
    return { records, logMt: new Map([...log].map(([k, e]) => [k, e.mt])) };
  });
  // Einstellungen erst, wenn sie auf diesem Gerät geändert (oder von einem anderen übernommen) wurden – unberührte
  // Standardwerte (z. B. die erkannte Browsersprache) sollen andere Geräte nicht überschreiben.
  const settingsMt = state.logMt.get(SETTINGS_KEY);
  if (settings && settingsMt !== undefined && settingsMt > 0) state.records.push({ table: 'settings', id: SETTINGS_RECORD_ID, mt: settingsMt, data: settings.read() });
  return state;
}

function validated(table: TrackedTable, data: unknown): { id: string } | null {
  switch (table) {
    case 'profiles':
      try {
        return migrateProfile(data);
      } catch {
        return null;
      }
    case 'comparisons':
      return ComparisonSchema.safeParse(data).data ?? null;
    case 'competitions':
      return CompetitionSchema.safeParse(data).data ?? null;
    case 'entries':
      return EntrySchema.safeParse(data).data ?? null;
  }
}

/**
 * Übernimmt Gewinner des Servers lokal. Datensätze, die sich seit dem Lesen lokal geändert haben, bleiben unberührt
 * (sie gehen beim nächsten Abgleich hoch). Ungültige Datensätze (z. B. aus einer neueren App-Version) werden nicht
 * geschrieben, bleiben aber im Tresor erhalten.
 */
async function applyLocal(records: readonly VaultRecord[], pruned: readonly string[], observed: Map<string, number>): Promise<{ skipped: number }> {
  const db = getDb();
  let skipped = 0;
  const settingsRecords: VaultRecord[] = [];
  applying = true;
  try {
    await db.transaction('rw', [db.profiles, db.comparisons, db.competitions, db.entries, db.history, db.syncLog], async () => {
      for (const r of records) {
        const key = recordKey(r.table, r.id);
        if ((await db.syncLog.get(key))?.mt !== observed.get(key)) {
          skipped++;
          continue;
        }
        if (r.table === 'settings') {
          settingsRecords.push(r);
          continue;
        }
        if (!isTrackedTable(r.table)) continue;
        const table = db.table(r.table);
        if (r.deleted) {
          await table.delete(r.id);
          if (r.table === 'profiles') await db.history.where('refId').equals(r.id).delete();
        } else {
          const value = validated(r.table, r.data);
          if (!value || value.id !== r.id) continue;
          await table.put(value);
        }
        // Änderungszeit des Servers übernehmen (die Middleware hat „jetzt“ vermerkt)
        await db.syncLog.put({ key, table: r.table, id: r.id, mt: r.mt, deleted: !!r.deleted });
      }
      for (const key of pruned) await db.syncLog.delete(key);
    });
  } finally {
    applying = false;
  }
  const settings = options.settings;
  for (const r of settingsRecords) {
    if (settings && !r.deleted && settings.apply(r.data)) {
      await db.syncLog.put({ key: SETTINGS_KEY, table: 'settings', id: SETTINGS_RECORD_ID, mt: r.mt, deleted: false });
    }
  }
  return { skipped };
}

// ------------------------------------------------------------------------------------------------ Abgleich --

export interface VaultSyncOptions {
  settings?: SyncSettingsAdapter;
  /** Nur Tests: eigener HTTP-Client. */
  fetch?: typeof fetch;
  /** Verzögerung nach lokalen Änderungen (ms). */
  debounceMs?: number;
  /** Regelmäßiges Nachsehen (ms). */
  pollMs?: number;
}

const MAX_ATTEMPTS = 4;
const RETRY_MIN_MS = 15_000;
const RETRY_MAX_MS = 5 * 60_000;

let options: VaultSyncOptions = {};
let started = false;
let memoryKey: { userId: string; vk: VaultKey } | null = null;
let running: Promise<void> | null = null;
let rerun = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let timerDue = 0;
let retryDelay = 0;
let applying = false;
/** Lokale Änderungen beim letzten Durchgang (für die Anzeige bei Fehlern). */
let lastDirty = false;
/** `resetVault()`: beim nächsten Durchgang neuen Tresorschlüssel erzeugen und mit den lokalen Daten neu anlegen. */
let resetRequested = false;
let cleanups: (() => void)[] = [];

class LockedError extends Error {}

function api(): VaultApi | null {
  const s = useOnline.getState();
  if (options.fetch && s.enabled) return createVaultApi({ serverUrl: s.serverUrl, fetch: options.fetch });
  return getVaultApi();
}

async function obtainKey(slot: VaultAccountSlot, userId: string): Promise<VaultKey> {
  if (memoryKey?.userId === userId && memoryKey.vk.kid === slot.kid) return memoryKey.vk;
  const persisted = await loadPersistedKey(userId);
  if (persisted?.kid === slot.kid) {
    memoryKey = { userId, vk: persisted };
    return persisted;
  }
  const privateKey = useOnline.getState().privateKey;
  if (!privateKey) throw new LockedError();
  const vk = await openAccountSlot(privateKey, slot, userId);
  memoryKey = { userId, vk };
  await persistKey(userId, vk);
  return vk;
}

/** Ein Durchgang; `false` = Versionskonflikt beim Hochladen (erneut versuchen). */
async function attempt(vaultApi: VaultApi, me: Me): Promise<boolean> {
  const userId = me.user.id;
  const stored = await readState();
  const own = stored?.userId === userId ? stored : null;
  const local = await readLocal();
  const dirty = hasLocalChanges(local.records, own?.base);
  lastDirty = dirty;
  // Tresor bekannt, aber kein Schlüssel verfügbar: nicht erst alles herunterladen
  if (!resetRequested && own && own.version > 0 && memoryKey?.userId !== userId && !useOnline.getState().privateKey && !(await loadPersistedKey(userId))) {
    throw new LockedError();
  }
  // Regelmäßiges Nachsehen ohne eigene Änderungen zeigt kein „Synchronisiere …“
  if (dirty || useSyncStore.getState().phase !== 'synced') set({ phase: 'syncing' });

  const fetched = await vaultApi.get(!dirty && own ? own.version : undefined);
  if (fetched.notModified) {
    const lastSyncAt = new Date().toISOString();
    await writeState({ ...own!, lastSyncAt });
    set({ phase: 'synced', lastSyncAt, pending: false, error: null, version: own!.version });
    return true;
  }
  const vault = fetched.vault;

  // Schlüssel: vorhandenes Kontofach öffnen oder (noch kein Tresor bzw. Neuanlage) neu erzeugen
  let vk: VaultKey;
  let slot = resetRequested ? undefined : vault.keys?.account;
  let created = false;
  if (!slot) {
    const fresh = await createVaultKey(me.keys.publicKey, userId);
    vk = fresh.vaultKey;
    slot = fresh.slot;
    created = true;
  } else {
    vk = await obtainKey(slot, userId);
  }

  // Bei Neuanlage bleibt der alte (nicht lesbare) Inhalt unberücksichtigt
  const remote = vault.blob && !created ? parseSnapshot(await decryptSnapshot(vk, vault.blob, { userId, version: vault.version })).records : [];
  const result = mergeVault({ local: local.records, remote, base: created ? undefined : own?.base, now: Date.now() });
  observeTime(result.maxMt);
  const { skipped } = await applyLocal(result.apply, result.pruned, local.logMt);
  if (skipped > 0) rerun = true;

  let version = vault.version;
  if (result.push || created) {
    const blob = await encryptSnapshot(vk, JSON.stringify(buildSnapshot(result.merged, new Date())), { userId, version: version + 1 });
    try {
      // Neuer Tresorschlüssel: ein altes Wiederherstellungsfach passt nicht mehr → entfernen
      version = (await vaultApi.put(version, { keys: created ? { account: slot, recovery: null } : { account: slot }, blob })).version;
    } catch (e) {
      if (e instanceof VaultConflictError) return false;
      throw e;
    }
    if (created) {
      memoryKey = { userId, vk };
      await persistKey(userId, vk);
      resetRequested = false;
    }
  }

  const lastSyncAt = new Date().toISOString();
  await writeState({ userId, version, lastSyncAt, base: snapshotIndex(result.merged) });
  const after = await readLocal();
  set({
    phase: 'synced',
    lastSyncAt,
    pending: hasLocalChanges(after.records, snapshotIndex(result.merged)),
    error: null,
    version,
    ...(result.conflicts.length > 0 ? { conflicts: result.conflicts.length, conflictsAt: lastSyncAt } : {}),
  });
  return true;
}

function retryLater(): void {
  retryDelay = Math.min(Math.max(retryDelay * 2, RETRY_MIN_MS), RETRY_MAX_MS);
  schedule(retryDelay);
}

function fail(error: SyncErrorCode, retry: boolean): void {
  set({ phase: 'error', error, pending: lastDirty });
  if (retry) retryLater();
}

async function syncOnce(): Promise<void> {
  const s = useOnline.getState();
  const vaultApi = api();
  if (!vaultApi || !s.enabled || s.status !== 'loggedIn' || !s.me) {
    set({ phase: s.enabled && s.status === 'unreachable' ? 'offline' : 'off' });
    return;
  }
  const me = s.me;
  const stored = await readState();
  if (stored && stored.userId !== me.user.id) {
    set({ phase: 'mismatch', error: null });
    return;
  }
  try {
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      if (await attempt(vaultApi, me)) {
        retryDelay = 0;
        return;
      }
    }
    fail('busy', true);
  } catch (e) {
    if (e instanceof LockedError) set({ phase: 'locked', error: null, pending: lastDirty });
    else if (e instanceof VaultTooLargeError) fail('tooLarge', false);
    else if (e instanceof SnapshotError) fail(e.code === 'tooNew' ? 'tooNew' : 'decrypt', false);
    else if (e instanceof CryptoFailure) fail('decrypt', false);
    else if (e instanceof ApiError) {
      if (e.code === 'network') {
        set({ phase: 'offline', pending: lastDirty });
        retryLater();
      } else if (e.code === 'unauthorized') {
        // Sitzung abgelaufen: Sitzung prüfen (setzt ggf. „abgemeldet“)
        set({ phase: 'off' });
        void refreshSession();
      } else if (e.code === 'suspended') fail('suspended', false);
      else if (e.code === 'rate_limited') fail('rateLimited', true);
      else if (e.code === 'payload_too_large') fail('tooLarge', false);
      else fail('server', true);
    } else fail('server', true);
  }
}

function runSync(): Promise<void> {
  if (running) {
    rerun = true;
    return running;
  }
  const p = syncOnce()
    .catch(() => fail('server', true))
    .finally(() => {
      running = null;
      if (rerun) {
        rerun = false;
        schedule(0);
      }
    });
  running = p;
  return p;
}

function schedule(delay: number): void {
  if (timer) clearTimeout(timer);
  timerDue = Date.now() + delay;
  timer = setTimeout(() => {
    timer = null;
    void runSync();
  }, delay);
}

function loggedIn(s: OnlineState = useOnline.getState()): boolean {
  return s.enabled && s.status === 'loggedIn' && !!s.me;
}

function onLocalChange(): void {
  if (applying || !loggedIn()) return;
  const phase = useSyncStore.getState().phase;
  if (phase === 'mismatch') return;
  lastDirty = true;
  set({ pending: true });
  // Gesperrt: erst nach dem Entsperren hochladen (siehe onSession)
  if (phase !== 'locked') schedule(options.debounceMs ?? 2000);
}

function onSession(s: OnlineState, prev: OnlineState | null): void {
  if (!s.enabled) {
    if (prev?.enabled !== false) {
      memoryKey = null;
      set({ ...INITIAL });
    }
    return;
  }
  if (s.status === 'loggedOut' && prev?.status !== 'loggedOut') {
    // Abgemeldet bzw. Sitzung abgelaufen: Schlüssel vergessen (lokale Daten bleiben, siehe signOutDevice)
    void forgetVaultKey();
    set({ ...INITIAL });
    return;
  }
  if (s.status === 'unreachable' && prev?.status !== 'unreachable') {
    set({ phase: 'offline' });
    return;
  }
  if (!loggedIn(s)) return;
  const userChanged = prev?.me?.user.id !== s.me!.user.id;
  const becameLoggedIn = !prev || prev.status !== 'loggedIn';
  const unlocked = !!s.privateKey && !prev?.privateKey;
  if (userChanged && memoryKey && memoryKey.userId !== s.me!.user.id) memoryKey = null;
  if (becameLoggedIn || userChanged || (unlocked && ['locked', 'error', 'off'].includes(useSyncStore.getState().phase))) schedule(0);
}

// ------------------------------------------------------------------------------------------ Öffentliche API --

/**
 * Startet die Synchronisation (idempotent; einmal app-weit, z. B. über `useVaultSync()`). Beobachtet Anmeldung,
 * lokale Änderungen, Netz und Sichtbarkeit. Rückgabe: Beenden (für Tests).
 */
export function startVaultSync(opts: VaultSyncOptions = {}): () => void {
  if (started) {
    if (opts.settings && !options.settings) attachSettings(opts.settings);
    return stopVaultSync;
  }
  started = true;
  options = { ...opts };
  if (opts.settings) attachSettings(opts.settings);
  cleanups.push(onTrackedChange(() => onLocalChange()));
  cleanups.push(useOnline.subscribe((s, prev) => onSession(s, prev)));
  if (typeof window !== 'undefined') {
    // Gesperrt bzw. fremde Daten: warten auf Entsperren bzw. Entscheidung statt erneut abzurufen
    const waiting = () => ['locked', 'mismatch'].includes(useSyncStore.getState().phase);
    const onOnline = () => {
      if (useOnline.getState().status === 'unreachable') void refreshSession();
      else if (loggedIn() && !waiting()) schedule(0);
    };
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || !loggedIn() || waiting()) return;
      const last = useSyncStore.getState().lastSyncAt;
      if (!last || Date.now() - Date.parse(last) > 30_000) schedule(0);
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    const poll = setInterval(() => {
      if (document.visibilityState === 'visible' && loggedIn() && !running && !waiting()) schedule(0);
    }, options.pollMs ?? 5 * 60_000);
    cleanups.push(() => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(poll);
    });
  }
  onSession(useOnline.getState(), null);
  return stopVaultSync;
}

function attachSettings(adapter: SyncSettingsAdapter): void {
  options.settings = adapter;
  cleanups.push(
    adapter.subscribe(() => {
      void getDb()
        .syncLog.put({ key: SETTINGS_KEY, table: 'settings', id: SETTINGS_RECORD_ID, mt: stamp(), deleted: false })
        .then(onLocalChange, () => undefined);
    }),
  );
}

/** Beendet die Beobachtung (Tests); der Tresorschlüssel im Arbeitsspeicher wird verworfen. */
export function stopVaultSync(): void {
  for (const c of cleanups) c();
  cleanups = [];
  if (timer) clearTimeout(timer);
  timer = null;
  started = false;
  memoryKey = null;
  rerun = false;
  retryDelay = 0;
}

/** „Jetzt synchronisieren“. */
export function syncNow(): Promise<void> {
  if (timer) clearTimeout(timer);
  timer = null;
  return runSync();
}

/** Tresorschlüssel auf diesem Gerät vergessen (Arbeitsspeicher und IndexedDB). */
export async function forgetVaultKey(): Promise<void> {
  memoryKey = null;
  try {
    await getDb().meta.delete(KEY_KEY);
  } catch {
    /* Datenbank evtl. gerade gelöscht */
  }
}

/**
 * Lokale Daten gehören zu einem anderen Konto: `merge` übernimmt sie in das angemeldete Konto, `replace` löscht sie
 * auf diesem Gerät und lädt die Daten des angemeldeten Kontos.
 */
export async function resolveAccountMismatch(choice: 'merge' | 'replace'): Promise<void> {
  const db = getDb();
  if (choice === 'replace') {
    await db.transaction('rw', [db.profiles, db.comparisons, db.competitions, db.entries, db.history, db.syncLog, db.meta], async () => {
      for (const t of TRACKED_TABLES) await db.table(t).clear();
      await db.history.clear();
      // nach dem Leeren: auch die dabei protokollierten Grabsteine verwerfen (sie gehören zum anderen Konto)
      await db.syncLog.clear();
      await db.meta.bulkDelete([STATE_KEY, KEY_KEY]);
    });
  } else {
    await db.transaction('rw', [db.syncLog, db.meta], async () => {
      // Grabsteine des anderen Kontos nicht übertragen; vorhandene Datensätze gelten als neu
      await db.syncLog.filter((e) => e.deleted).delete();
      await db.meta.bulkDelete([STATE_KEY, KEY_KEY]);
    });
  }
  memoryKey = null;
  set({ phase: 'syncing', error: null });
  await syncNow();
}

/**
 * Der Tresor lässt sich mit dem Kontoschlüssel nicht öffnen (Fehler `decrypt`, z. B. nach einem Wechsel des
 * Schlüsselpaars ohne Wiederherstellungsfach): mit neuem Tresorschlüssel und den Daten dieses Geräts neu anlegen. Der
 * alte, nicht lesbare Inhalt wird ersetzt; andere Geräte führen ihre lokalen Daten beim nächsten Abgleich wieder zu.
 */
export async function resetVault(): Promise<void> {
  resetRequested = true;
  memoryKey = null;
  await syncNow();
}

/** localStorage-Schlüssel, die „Abmelden und lokale Daten löschen“ behält (keine personenbezogenen Daten). */
export const KEEP_ON_WIPE = ['visu-online', 'visu-settings', 'visu-commentary'] as const;

/**
 * Auf diesem Gerät abmelden. Vorher wird versucht, ausstehende Änderungen hochzuladen. Mit `wipeLocal` werden danach
 * alle lokalen Daten gelöscht (Personen, Vergleiche, Wettbewerbe, Verlauf, Kalibrierung, Entwürfe); Server-Adresse und
 * Anzeigeeinstellungen bleiben. Danach sollte die Seite neu geladen werden (Arbeitsspeicher leeren).
 * Rückgabe: `true`, wenn noch nicht hochgeladene Änderungen bestanden (bei `wipeLocal` verloren).
 */
export async function signOutDevice(opts: { wipeLocal: boolean }): Promise<{ unsynced: boolean }> {
  if (loggedIn() && useSyncStore.getState().pending) await syncNow();
  const unsynced = useSyncStore.getState().pending;
  await forgetVaultKey();
  await logout();
  if (opts.wipeLocal) await deleteAllLocalData({ keepLocalStorage: KEEP_ON_WIPE });
  set({ ...INITIAL });
  return { unsynced };
}

/** Wartet, bis kein Abgleich läuft und keiner unmittelbar ansteht (Tests). */
export async function syncIdle(maxWaitMs = 2000): Promise<void> {
  const until = Date.now() + maxWaitMs;
  while (Date.now() < until) {
    if (running) await running;
    // Nur Abgleiche abwarten, die innerhalb der Frist anstehen (nicht z. B. einen Wiederholungsversuch in 15 s)
    else if (timer && timerDue <= until) await new Promise((r) => setTimeout(r, 5));
    else return;
  }
}

/** Nur Tests: alles zurücksetzen. */
export function resetVaultSyncForTesting(): void {
  stopVaultSync();
  options = {};
  running = null;
  applying = false;
  lastDirty = false;
  resetRequested = false;
  useSyncStore.setState({ ...INITIAL });
}
