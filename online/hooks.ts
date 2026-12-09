'use client';
/**
 * React-Hooks der Online-Funktionen (Sitzung, API, Ereignisse, asynchrone Daten).
 */
import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react';
import { refreshSession } from './actions';
import type { Api } from './api';
import { eventHub, type EventStatus, type ServerEvent } from './events';
import { getApi, useOnline } from './session';

/** API-Client (oder `null`, wenn die Online-Funktionen aus sind). */
export function useApi(): Api | null {
  const enabled = useOnline((s) => s.enabled);
  const serverUrl = useOnline((s) => s.serverUrl);
  return enabled && serverUrl ? getApi() : null;
}

/** Prüft einmalig die Sitzung, sobald die Online-Funktionen eingeschaltet sind. */
export function useSessionBootstrap(): void {
  const enabled = useOnline((s) => s.enabled);
  const status = useOnline((s) => s.status);
  useEffect(() => {
    if (enabled && status === 'idle') void refreshSession();
  }, [enabled, status]);
}

/** Hält den Ereignisstrom offen, solange die nutzende Ansicht sichtbar und jemand angemeldet ist. */
export function useEventConnection(): EventStatus {
  const loggedIn = useOnline((s) => s.status === 'loggedIn');
  const api = useApi();
  const [status, setStatus] = useState<EventStatus>(eventHub.status);
  useEffect(() => eventHub.onStatus(setStatus), []);
  useEffect(() => {
    if (!loggedIn || !api || typeof EventSource === 'undefined') {
      eventHub.stop();
      return;
    }
    eventHub.start(api.eventsUrl());
    return () => eventHub.stop();
  }, [loggedIn, api]);
  return status;
}

/** Abonniert Server-Ereignisse (Handler darf sich ändern, ohne neu zu abonnieren). */
export function useServerEvents(handler: (e: ServerEvent) => void): void {
  const ref = useRef(handler);
  useEffect(() => {
    ref.current = handler;
  });
  useEffect(() => eventHub.subscribe((e) => ref.current(e)), []);
}

export interface AsyncState<T> {
  data: T | undefined;
  error: unknown;
  loading: boolean;
  reload: () => void;
  setData: (fn: (prev: T | undefined) => T | undefined) => void;
}

/** Lädt Daten asynchron; ältere Antworten werden verworfen, wenn sich die Abhängigkeiten ändern. */
export function useAsync<T>(fn: (() => Promise<T>) | null, deps: DependencyList): AsyncState<T> {
  const [data, setDataState] = useState<T | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);
  const [tick, setTick] = useState(0);
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });
  useEffect(() => {
    const f = fnRef.current;
    if (!f) {
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    setError(null);
    f().then(
      (d) => {
        if (!alive) return;
        setDataState(d);
        setLoading(false);
      },
      (e: unknown) => {
        if (!alive) return;
        setError(e);
        setLoading(false);
      },
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick, fn === null]);
  const reload = useCallback(() => setTick((x) => x + 1), []);
  const setData = useCallback((f: (prev: T | undefined) => T | undefined) => setDataState(f), []);
  return { data, error, loading, reload, setData };
}
