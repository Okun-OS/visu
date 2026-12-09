'use client';
/**
 * Lädt die Körper-Hauttexturen (MakeHuman-Community, CC0; ADR-0015) einmalig und nur bei Bedarf.
 * Eigene App-Dateien (offline über den Service Worker), kein Drittanbieter-Abruf.
 */
import { useEffect, useState } from 'react';
import * as THREE from 'three';
import type { SkinTextureEntry, SkinTextureManifest } from './human/skinTextures';

const BASE = '/assets/human/skins/';

export interface BodySkinSet {
  entry: SkinTextureEntry;
  map: THREE.Texture;
  normalMap: THREE.Texture;
}

let manifestP: Promise<SkinTextureManifest> | null = null;
const setCache = new Map<string, Promise<BodySkinSet>>();

export function loadSkinManifest(): Promise<SkinTextureManifest> {
  if (!manifestP) {
    manifestP = fetch(BASE + 'skins.json').then((r) => {
      if (!r.ok) throw new Error('Hauttexturen nicht verfügbar');
      return r.json() as Promise<SkinTextureManifest>;
    });
    manifestP.catch(() => {
      manifestP = null;
    });
  }
  return manifestP;
}

function loadTexture(url: string, srgb: boolean): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    new THREE.TextureLoader().load(
      url,
      (t) => {
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.anisotropy = 8;
        // OBJ-Konvention (UV-Ursprung unten links) = three-Standard flipY
        t.flipY = true;
        t.needsUpdate = true;
        resolve(t);
      },
      undefined,
      () => reject(new Error('Hauttextur konnte nicht geladen werden')),
    );
  });
}

export function loadBodySkinSet(entry: SkinTextureEntry): Promise<BodySkinSet> {
  let p = setCache.get(entry.id);
  if (!p) {
    p = Promise.all([loadTexture(BASE + entry.albedo, true), loadTexture(BASE + entry.normal, false)]).then(([map, normalMap]) => ({ entry, map, normalMap }));
    p.catch(() => setCache.delete(entry.id));
    setCache.set(entry.id, p);
  }
  return p;
}

/** Hauttextur-Manifest (null, solange nicht geladen oder bei Fehler → prozedurale Haut). */
export function useSkinManifest(enabled: boolean): SkinTextureManifest | null {
  const [m, setM] = useState<SkinTextureManifest | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    loadSkinManifest()
      .then((x) => alive && setM(x))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [enabled]);
  return enabled ? m : null;
}

/** Texturen eines Eintrags (null bis geladen bzw. bei Fehler). */
export function useBodySkinSet(entry: SkinTextureEntry | null): BodySkinSet | null {
  const [s, setS] = useState<BodySkinSet | null>(null);
  useEffect(() => {
    if (!entry) return;
    let alive = true;
    loadBodySkinSet(entry)
      .then((x) => alive && setS(x))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [entry]);
  return entry && s?.entry.id === entry.id ? s : null;
}
