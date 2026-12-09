'use client';
/**
 * Körper der aktuellen Person im Studio: an die Körperdaten angepasstes MakeHuman-Modell (fitHuman), Ansatzpunkt
 * des Penismodells und Szenengrenzen. Eine Anpassung je Änderung – genutzt von Ganzkörperansicht, Körperkontext
 * (Detailansicht) und den Annahmen im Panel.
 */
import { useMemo } from 'react';
import { DEFAULT_HEIGHT_MM } from '@/domain/body/proportions';
import type { ProfileContent } from '@/domain/measurement/schema';
import { fitHuman, humanSpecFromBody, penisAnchor, type FittedHuman } from '@/rendering/human/humanModel';
import type { Bounds } from '@/rendering/parts/Scenery';
import { useHumanAsset } from '@/components/model/useHumanAsset';

export interface StudioBody {
  human: FittedHuman | null;
  anchor: [number, number, number] | null;
  bounds: Bounds | null;
  error: string | null;
}

export function useStudioBody(content: ProfileContent, baseRadiusMm: number, enabled: boolean): StudioBody {
  const { asset, error } = useHumanAsset(enabled);
  const b = content.bodyParameters;
  const human = useMemo(() => (asset && enabled ? fitHuman(asset, humanSpecFromBody(b, DEFAULT_HEIGHT_MM)) : null), [asset, enabled, b]);
  const anchor = useMemo(() => (human ? penisAnchor(human, baseRadiusMm) : null), [human, baseRadiusMm]);
  const bounds = useMemo((): Bounds | null => {
    if (!human) return null;
    const min: [number, number, number] = [Infinity, Infinity, Infinity];
    const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < human.renderVertexCount; i++) {
      for (let k = 0; k < 3; k++) {
        const v = human.positions[i * 3 + k]!;
        if (v < min[k]!) min[k] = v;
        if (v > max[k]!) max[k] = v;
      }
    }
    return { min, max };
  }, [human]);
  return { human, anchor, bounds, error: error ?? null };
}
