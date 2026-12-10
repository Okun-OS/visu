'use client';
/**
 * Stand der eigenen Verifizierung (ADR-0019) für die Hinweise „Werte verifizieren lassen“ (`VerificationPromo.tsx`).
 *
 * Quellen: Serverangaben (`GET /health` → `verification: true`), Sitzung (angemeldet?), eigene Einreichungen und
 * bestätigte Werte (`GET /verification/mine`) und die Foto-Messungen dieser Sitzung (nur im Arbeitsspeicher).
 *
 * `GET /verification/mine` wird **einmal je Konto und Server** geladen und von allen Hinweisen geteilt: gleichzeitige
 * Aufrufe teilen sich die Anfrage, ein Ergebnis gilt eine Minute (danach höchstens beim Einblenden eines Hinweises oder
 * wenn das Fenster wieder in den Vordergrund kommt erneut). Gespeichert wird nichts – alles nur im Arbeitsspeicher.
 */
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { z } from 'zod';
import { create } from 'zustand';
import type { MyVerificationsSchema } from '@/domain/online/contract';
import type { MeasurementKind, PhotoMeasurement } from '@/domain/verification/types';
import { useServerInfo } from '@/components/community/useServerInfo';
import { useHydrated } from '@/components/shell/useHydrated';
import type { Api } from '@/online/api';
import { useApi } from '@/online/hooks';
import { useOnline } from '@/online/session';
import { usePhotoMeasurements } from '@/state/photoMeasurements';

export type MyVerifications = z.infer<typeof MyVerificationsSchema>;

export const VERIFY_KINDS: readonly MeasurementKind[] = ['bodyHeight', 'penisLength', 'penisGirth'];

/**
 * Gesamtstand (Reihenfolge = Vorrang):
 * - `disabled`: offline, Verifizierung auf dem Server aus oder Stand nicht abrufbar → keine Hinweise
 * - `loggedOut`: nicht angemeldet → keine Hinweise (die Teaser vor der Registrierung übernehmen das)
 * - `loading`: Stand wird noch geladen → noch nichts zeigen (kein Aufblitzen)
 * - `measured`: Foto-Messung dieser Sitzung noch nicht eingereicht (der nächste Schritt liegt bei dir)
 * - `pending`: Einreichung in Prüfung
 * - `verified`: mindestens ein Wert bestätigt
 * - `none`: noch nichts gemessen, eingereicht oder bestätigt
 */
export type VerifyStage = 'disabled' | 'loggedOut' | 'loading' | 'none' | 'measured' | 'pending' | 'verified';
/** Stand je Art: bestätigt > in Prüfung > per Foto gemessen (nicht eingereicht) > nichts. */
export type KindState = 'none' | 'measured' | 'pending' | 'verified';

export interface VerificationStatus {
  stage: VerifyStage;
  kinds: Record<MeasurementKind, KindState>;
  /** Foto-Messungen dieser Sitzung, die noch nicht eingereicht sind. */
  unsubmitted: number;
  verified: MeasurementKind[];
  pending: MeasurementKind[];
  allVerified: boolean;
}

export interface VerificationStatusInput {
  /** Online, Server erreichbar und Verifizierung eingeschaltet (`GET /health` → `verification: true`). */
  enabled: boolean;
  loggedIn: boolean;
  /** Antwort von `GET /verification/mine` (`null`/`undefined` = noch nicht geladen). */
  mine: MyVerifications | null | undefined;
  /** Laden fehlgeschlagen (dann keine Hinweise). */
  failed?: boolean;
  /** Foto-Messungen dieser Sitzung. */
  session: readonly { measurement: Pick<PhotoMeasurement, 'kind' | 'valueMm' | 'capturedAt'> }[];
}

const NO_KINDS: Record<MeasurementKind, KindState> = { bodyHeight: 'none', penisLength: 'none', penisGirth: 'none' };
/** Abweichung, bis zu der eine Einreichung als „diese Foto-Messung“ gilt (mm; Werte werden unverändert übertragen). */
const SAME_VALUE_MM = 0.5;
/** Toleranz für abweichende Uhren von Gerät und Server. */
const CLOCK_SKEW_MS = 10 * 60_000;

function empty(stage: VerifyStage): VerificationStatus {
  return { stage, kinds: { ...NO_KINDS }, unsubmitted: 0, verified: [], pending: [], allVerified: false };
}

/**
 * Wurde diese Foto-Messung schon eingereicht? Die App merkt sich Einreichungen nicht; eine Einreichung gleicher Art und
 * gleichen Werts, die nach der Aufnahme angelegt wurde, gilt als diese Messung (zurückgezogene/abgelaufene nicht).
 */
export function isSubmitted(m: Pick<PhotoMeasurement, 'kind' | 'valueMm' | 'capturedAt'>, mine: MyVerifications): boolean {
  const captured = Date.parse(m.capturedAt);
  const after = (iso: string) => !Number.isFinite(captured) || Date.parse(iso) >= captured - CLOCK_SKEW_MS;
  const same = (kind: MeasurementKind, valueMm: number) => kind === m.kind && Math.abs(valueMm - m.valueMm) <= SAME_VALUE_MM;
  return (
    mine.submissions.some((s) => s.status !== 'withdrawn' && s.status !== 'expired' && same(s.kind, s.valueMm) && after(s.createdAt)) ||
    mine.verified.some((v) => same(v.kind, v.valueMm) && after(v.at))
  );
}

/** Reine Ableitung des Stands (für Hinweise, Kontomenü und Tests). */
export function deriveVerificationStatus(i: VerificationStatusInput): VerificationStatus {
  if (!i.enabled) return empty('disabled');
  if (!i.loggedIn) return empty('loggedOut');
  if (!i.mine) return empty(i.failed ? 'disabled' : 'loading');
  const mine = i.mine;
  if (!mine.enabled) return empty('disabled');
  const open = i.session.filter((s) => !isSubmitted(s.measurement, mine));
  const verified = VERIFY_KINDS.filter((k) => mine.verified.some((v) => v.kind === k));
  const pending = VERIFY_KINDS.filter((k) => !verified.includes(k) && mine.submissions.some((s) => s.kind === k && s.status === 'pending'));
  const kinds = { ...NO_KINDS };
  for (const k of VERIFY_KINDS) {
    kinds[k] = verified.includes(k) ? 'verified' : pending.includes(k) ? 'pending' : open.some((s) => s.measurement.kind === k) ? 'measured' : 'none';
  }
  const stage: VerifyStage = open.length > 0 ? 'measured' : pending.length > 0 ? 'pending' : verified.length > 0 ? 'verified' : 'none';
  return { stage, kinds, unsubmitted: open.length, verified, pending, allVerified: verified.length === VERIFY_KINDS.length };
}

// ------------------------------------------------------------ Gemeinsamer Abruf von `GET /verification/mine` --

/** Ein Ergebnis gilt so lange, bevor es beim nächsten Anlass erneut geladen wird. */
export const MINE_MAX_AGE_MS = 60_000;

interface MineCache {
  /** Server-Adresse + Konto, zu dem `data` gehört. */
  key: string | null;
  data: MyVerifications | null;
  status: 'idle' | 'loading' | 'ok' | 'failed';
  /** Zeitpunkt des letzten abgeschlossenen Versuchs (ms). */
  at: number;
}

export const useVerificationMine = create<MineCache>(() => ({ key: null, data: null, status: 'idle', at: 0 }));

const inflight = new Map<string, Promise<void>>();

/** Lädt den eigenen Stand, sofern nicht frisch genug (Fehlversuche ebenso: kein Dauerfeuer auf den Server). */
export function loadVerificationMine(api: Api, userId: string, opts: { maxAgeMs?: number; now?: () => number } = {}): Promise<void> {
  const now = opts.now ?? Date.now;
  const key = `${api.serverUrl}|${userId}`;
  const cur = useVerificationMine.getState();
  if (cur.key === key && cur.status !== 'idle' && cur.status !== 'loading' && now() - cur.at < (opts.maxAgeMs ?? MINE_MAX_AGE_MS)) return Promise.resolve();
  const running = inflight.get(key);
  if (running) return running;
  if (cur.key !== key) useVerificationMine.setState({ key, data: null, status: 'loading', at: 0 });
  else useVerificationMine.setState({ status: cur.data ? 'ok' : 'loading' });
  const p = api.verificationMine().then(
    (data) => {
      if (useVerificationMine.getState().key === key) useVerificationMine.setState({ data, status: 'ok', at: now() });
    },
    () => {
      // Bekannter Stand bleibt; ohne Stand keine Hinweise
      const s = useVerificationMine.getState();
      if (s.key === key) useVerificationMine.setState({ status: s.data ? 'ok' : 'failed', at: now() });
    },
  );
  const tracked = p.finally(() => inflight.delete(key));
  inflight.set(key, tracked);
  return tracked;
}

/** Zwischenspeicher leeren (Tests, Abmelden). */
export function clearVerificationMine(): void {
  inflight.clear();
  useVerificationMine.setState({ key: null, data: null, status: 'idle', at: 0 });
}

/**
 * Stand der eigenen Verifizierung für Hinweise. Lädt `GET /verification/mine` nur, wenn online, angemeldet und die
 * Verifizierung auf dem Server eingeschaltet ist – und dann geteilt und höchstens einmal pro Minute.
 */
export function useVerificationStatus(): VerificationStatus {
  const hydrated = useHydrated();
  const api = useApi();
  const health = useServerInfo();
  const userId = useOnline((s) => s.me?.user.id ?? null);
  const items = usePhotoMeasurements((s) => s.items);
  const cache = useVerificationMine();
  const enabled = hydrated && api !== null && health?.verification === true;
  const key = enabled && api && userId ? `${api.serverUrl}|${userId}` : null;

  useEffect(() => {
    if (!key || !api || !userId) return;
    void loadVerificationMine(api, userId);
    // Zurück im Fenster (z. B. nach dem Einreichen in einem anderen Tab): veralteten Stand nachladen
    const refresh = () => {
      if (document.visibilityState === 'visible') void loadVerificationMine(api, userId);
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [key, api, userId]);

  const mine = cache.key === key ? cache.data : null;
  const failed = cache.key === key && cache.status === 'failed';
  return useMemo(() => deriveVerificationStatus({ enabled, loggedIn: userId !== null, mine, failed, session: items }), [enabled, userId, mine, failed, items]);
}

// ------------------------------------------------------------------------------------- Später erinnern --

/** Orte, an denen für die Verifizierung geworben wird. Kontomenü und „Meine Karten“ zeigen immer den Stand. */
export type PromoPlace = 'studio' | 'compare' | 'statistics' | 'overview' | 'rankings' | 'mycards' | 'account' | 'library';

/** „Später“ blendet einen Hinweis so lange aus. */
export const SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;
/** Beginnt mit `visu-` → „Alle lokalen Daten löschen“ entfernt es mit. Inhalt: Zeitpunkt (ms), bis zu dem ausgeblendet. */
export const snoozeKey = (place: PromoPlace) => `visu-promo-verify-${place}`;

const snoozeListeners = new Set<() => void>();
/** Ohne localStorage (z. B. gesperrt): nur bis zum Neuladen ausgeblendet. */
const memorySnoozed = new Set<PromoPlace>();

export function snoozedUntil(place: PromoPlace): number {
  try {
    const v = Number(localStorage.getItem(snoozeKey(place)));
    return Number.isFinite(v) ? v : 0;
  } catch {
    return 0;
  }
}

export function isSnoozed(place: PromoPlace, now = Date.now()): boolean {
  return snoozedUntil(place) > now;
}

/** Hinweis an diesem Ort für 14 Tage ausblenden. */
export function snoozePromo(place: PromoPlace, now = Date.now()): void {
  try {
    localStorage.setItem(snoozeKey(place), String(now + SNOOZE_MS));
  } catch {
    memorySnoozed.add(place);
  }
  for (const fn of snoozeListeners) fn();
}

function subscribeSnooze(fn: () => void): () => void {
  snoozeListeners.add(fn);
  window.addEventListener('storage', fn);
  return () => {
    snoozeListeners.delete(fn);
    window.removeEventListener('storage', fn);
  };
}

/** Ist der Hinweis an diesem Ort gerade ausgeblendet? (beim statischen Rendern: nein) */
export function usePromoSnoozed(place: PromoPlace): boolean {
  return useSyncExternalStore(
    subscribeSnooze,
    () => memorySnoozed.has(place) || isSnoozed(place),
    () => false,
  );
}
