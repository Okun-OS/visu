'use client';
import { useSyncExternalStore } from 'react';

const subscribe = () => () => {};
/** `false` beim statischen Rendern und beim ersten Client-Render, danach `true`. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
