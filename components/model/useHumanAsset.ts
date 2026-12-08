'use client';
/**
 * Lädt das Körper-Asset (MakeHuman hm08, CC0) einmalig und nur bei Bedarf (eigene App-Datei,
 * kein Drittanbieter; offline über den Service Worker verfügbar).
 */
import { useEffect, useState } from 'react';
import { parseHumanAsset, type HumanAsset, type HumanManifest } from '@/rendering/human/humanModel';

let cache: Promise<HumanAsset> | null = null;

export function loadHumanAsset(): Promise<HumanAsset> {
  if (!cache) {
    cache = (async () => {
      const [mRes, bRes] = await Promise.all([fetch('/assets/human/hm08-male.json'), fetch('/assets/human/hm08-male.bin')]);
      if (!mRes.ok || !bRes.ok) throw new Error('Körpermodell konnte nicht geladen werden.');
      const manifest = (await mRes.json()) as HumanManifest;
      return parseHumanAsset(manifest, await bRes.arrayBuffer());
    })();
    cache.catch(() => {
      cache = null;
    });
  }
  return cache;
}

export function useHumanAsset(enabled = true): { asset: HumanAsset | null; error: string | null } {
  const [state, setState] = useState<{ asset: HumanAsset | null; error: string | null }>({ asset: null, error: null });
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    loadHumanAsset()
      .then((asset) => alive && setState({ asset, error: null }))
      .catch((e: unknown) => alive && setState({ asset: null, error: e instanceof Error ? e.message : 'Ladefehler' }));
    return () => {
      alive = false;
    };
  }, [enabled]);
  return state;
}
