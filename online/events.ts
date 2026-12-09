/**
 * Ereignisstrom (Server-Sent Events, `GET /api/v1/events`, nur angemeldet).
 * Eine Verbindung je App-Instanz; Abonnenten erhalten geprüfte Ereignisse (`ServerEventSchema`).
 * Bei Abbruch: erneuter Aufbau mit exponentiellem Backoff (1 s … 60 s, mit Zufallsanteil).
 */
import { ServerEventSchema } from '@/domain/online/contract';
import type { z } from 'zod';

export type ServerEvent = z.infer<typeof ServerEventSchema>;
export type EventStatus = 'idle' | 'connecting' | 'open' | 'retrying';
type Listener = (e: ServerEvent) => void;

/** Minimale Schnittstelle von `EventSource` (für Tests ersetzbar). */
export interface EventSourceLike {
  onopen: ((ev: Event) => unknown) | null;
  onerror: ((ev: Event) => unknown) | null;
  onmessage: ((ev: MessageEvent) => unknown) | null;
  addEventListener(type: string, listener: (ev: MessageEvent) => void): void;
  close(): void;
}
export type EventSourceFactory = (url: string) => EventSourceLike;

export const BACKOFF_MIN_MS = 1000;
export const BACKOFF_MAX_MS = 60_000;

export function backoffDelay(attempt: number, random: () => number = Math.random): number {
  const base = Math.min(BACKOFF_MAX_MS, BACKOFF_MIN_MS * 2 ** Math.max(0, attempt));
  return Math.round(base * (0.75 + random() * 0.5));
}

/** Benannte Ereignistypen, falls der Server `event:` setzt (sonst kommt alles als „message“). */
const NAMED = ['chat', 'notification', 'ping'] as const;

export interface EventHub {
  /** Verbindung herstellen (idempotent für dieselbe Adresse). */
  start(url: string): void;
  stop(): void;
  subscribe(fn: Listener): () => void;
  onStatus(fn: (s: EventStatus) => void): () => void;
  readonly status: EventStatus;
}

export function createEventHub(factory?: EventSourceFactory, timers: { set: typeof setTimeout; clear: typeof clearTimeout } = { set: setTimeout, clear: clearTimeout }): EventHub {
  const listeners = new Set<Listener>();
  const statusListeners = new Set<(s: EventStatus) => void>();
  let source: EventSourceLike | null = null;
  let url: string | null = null;
  let attempt = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let status: EventStatus = 'idle';

  const make: EventSourceFactory =
    factory ?? ((u) => new EventSource(u, { withCredentials: true }) as unknown as EventSourceLike);

  const setStatus = (s: EventStatus) => {
    status = s;
    for (const fn of statusListeners) fn(s);
  };

  const dispatch = (raw: unknown) => {
    if (typeof raw !== 'string') return;
    let data: unknown;
    try {
      data = JSON.parse(raw);
    } catch {
      return;
    }
    const r = ServerEventSchema.safeParse(data);
    if (!r.success) return;
    for (const fn of listeners) {
      try {
        fn(r.data);
      } catch {
        /* Fehler eines Abonnenten stören die anderen nicht */
      }
    }
  };

  const connect = () => {
    if (!url) return;
    setStatus(attempt === 0 ? 'connecting' : 'retrying');
    let es: EventSourceLike;
    try {
      es = make(url);
    } catch {
      scheduleRetry();
      return;
    }
    source = es;
    es.onopen = () => {
      attempt = 0;
      setStatus('open');
    };
    es.onmessage = (ev) => dispatch(ev.data);
    for (const name of NAMED) es.addEventListener(name, (ev) => dispatch(ev.data));
    es.onerror = () => {
      if (source !== es) return;
      es.close();
      source = null;
      scheduleRetry();
    };
  };

  const scheduleRetry = () => {
    if (!url) return;
    setStatus('retrying');
    const delay = backoffDelay(attempt);
    attempt++;
    timer = timers.set(() => {
      timer = null;
      connect();
    }, delay);
  };

  const teardown = () => {
    if (timer) timers.clear(timer);
    timer = null;
    if (source) {
      source.onerror = null;
      source.onmessage = null;
      source.onopen = null;
      source.close();
    }
    source = null;
  };

  return {
    start(u) {
      if (url === u && (source || timer)) return;
      teardown();
      url = u;
      attempt = 0;
      connect();
    },
    stop() {
      teardown();
      url = null;
      attempt = 0;
      setStatus('idle');
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    onStatus(fn) {
      statusListeners.add(fn);
      return () => statusListeners.delete(fn);
    },
    get status() {
      return status;
    },
  };
}

/** Gemeinsame Instanz der App (Browser). */
export const eventHub: EventHub = createEventHub();
