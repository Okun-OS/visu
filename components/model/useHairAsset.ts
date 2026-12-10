'use client';
/** Lädt die Frisur der Referenzfrauen (MakeHuman-Proxy, CC0) einmalig und nur bei Bedarf. */
import { useEffect, useState } from 'react';
import { parseHairAsset, type HairAsset, type HairManifest } from '@/rendering/human/hair';

let cache: Promise<HairAsset> | null = null;

export function loadHairAsset(): Promise<HairAsset> {
  if (!cache) {
    cache = (async () => {
      const [mRes, bRes] = await Promise.all([fetch('/assets/human/hair-long01.json'), fetch('/assets/human/hair-long01.bin')]);
      if (!mRes.ok || !bRes.ok) throw new Error('Frisur konnte nicht geladen werden.');
      return parseHairAsset((await mRes.json()) as HairManifest, await bRes.arrayBuffer());
    })();
    cache.catch(() => {
      cache = null;
    });
  }
  return cache;
}

export function useHairAsset(enabled: boolean): HairAsset | null {
  const [asset, setAsset] = useState<HairAsset | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    loadHairAsset()
      .then((a) => alive && setAsset(a))
      .catch(() => alive && setAsset(null));
    return () => {
      alive = false;
    };
  }, [enabled]);
  return asset;
}
