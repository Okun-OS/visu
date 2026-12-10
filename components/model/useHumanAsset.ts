'use client';
/**
 * Lädt das Körper-Asset (MakeHuman hm08, CC0) einmalig und nur bei Bedarf (eigene App-Datei,
 * kein Drittanbieter; offline über den Service Worker verfügbar).
 */
import { useEffect, useState } from 'react';
import { parseHumanAsset, type HumanAsset, type HumanManifest, type HumanSex } from '@/rendering/human/humanModel';

const cache: Partial<Record<HumanSex, Promise<HumanAsset>>> = {};

/** Männlich: Personen mit Modell; weiblich: nur Referenzpersonen im Größenvergleich (wird erst dann geladen). */
export function loadHumanAsset(sex: HumanSex = 'male'): Promise<HumanAsset> {
  let p = cache[sex];
  if (!p) {
    p = (async () => {
      const [mRes, bRes] = await Promise.all([fetch(`/assets/human/hm08-${sex}.json`), fetch(`/assets/human/hm08-${sex}.bin`)]);
      if (!mRes.ok || !bRes.ok) throw new Error('Körpermodell konnte nicht geladen werden.');
      const manifest = (await mRes.json()) as HumanManifest;
      return parseHumanAsset(manifest, await bRes.arrayBuffer());
    })();
    cache[sex] = p;
    p.catch(() => {
      delete cache[sex];
    });
  }
  return p;
}

export function useHumanAsset(enabled = true, sex: HumanSex = 'male'): { asset: HumanAsset | null; error: string | null } {
  const [state, setState] = useState<{ asset: HumanAsset | null; error: string | null }>({ asset: null, error: null });
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    loadHumanAsset(sex)
      .then((asset) => alive && setState({ asset, error: null }))
      .catch((e: unknown) => alive && setState({ asset: null, error: e instanceof Error ? e.message : 'Ladefehler' }));
    return () => {
      alive = false;
    };
  }, [enabled, sex]);
  return state;
}
