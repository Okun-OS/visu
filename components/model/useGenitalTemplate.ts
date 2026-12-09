'use client';
/**
 * Optionales, lizenziertes Vorlagenmodell (ADR-0013). Liegt nur vor, wenn es lokal mit
 * `node scripts/build-genital-template.mjs` gebaut wurde (nie im Repository). Fehlt es, bleibt das parametrische Modell.
 */
import { useEffect, useState } from 'react';
import { parseTemplateAsset } from '@/rendering/template/format';
import { parameterizeTemplate } from '@/rendering/template/parameterize';
import type { LoadedTemplate } from '@/rendering/parts/TemplateModel';

const BASE = '/assets/genital-template';
let cache: Promise<LoadedTemplate | null> | null = null;

export function loadGenitalTemplate(): Promise<LoadedTemplate | null> {
  if (!cache) {
    cache = (async () => {
      const mRes = await fetch(`${BASE}/template.json`);
      if (!mRes.ok) return null;
      const manifest: unknown = await mRes.json().catch(() => null);
      if (!manifest) return null;
      const bRes = await fetch(`${BASE}/template.bin`);
      if (!bRes.ok) return null;
      const asset = parseTemplateAsset(manifest, await bRes.arrayBuffer());
      // Einmalige Parametrisierung (je nach Auflösung einige hundert Millisekunden)
      await new Promise((r) => setTimeout(r, 0));
      const param = parameterizeTemplate({ positions: asset.positions, indices: asset.indices }, asset.manifest.hints, { glansMask: asset.glansMask });
      return { asset, param };
    })().catch(() => null);
  }
  return cache;
}

export function useGenitalTemplate(enabled = true): LoadedTemplate | null {
  const [tpl, setTpl] = useState<LoadedTemplate | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    loadGenitalTemplate().then((t) => alive && setTpl(t));
    return () => {
      alive = false;
    };
  }, [enabled]);
  return enabled ? tpl : null;
}
