'use client';
/**
 * Realistischer Körperausschnitt (Becken/Oberschenkel) als Kontext für das Modell im Studio.
 * Der Körper wird so verschoben, dass die dorsale Basis des Modells auf der Hautoberfläche liegt.
 */
import { useMemo } from 'react';
import type { ProfileContent } from '@/domain/measurement/schema';
import { HumanBody } from '@/rendering/HumanBody';
import { fitHuman, macroFromBody, penisAnchor } from '@/rendering/human/humanModel';
import { skinTone } from '@/rendering/skin';
import { DEFAULT_HEIGHT_MM } from '@/domain/body/proportions';
import { useHumanAsset } from './useHumanAsset';

export function BodyContext({ content, baseRadiusMm, enabled }: { content: ProfileContent; baseRadiusMm: number; enabled: boolean }) {
  const { asset } = useHumanAsset(enabled);
  const b = content.bodyParameters;
  const human = useMemo(() => {
    if (!asset || !enabled) return null;
    return fitHuman(asset, {
      heightMm: b.heightMm ?? DEFAULT_HEIGHT_MM,
      ...(b.legLengthMm !== undefined ? { legLengthMm: b.legLengthMm } : {}),
      ...(b.shoulderWidthMm !== undefined ? { shoulderWidthMm: b.shoulderWidthMm } : {}),
      ...(b.hipWidthMm !== undefined ? { hipWidthMm: b.hipWidthMm } : {}),
      macro: macroFromBody(b),
    });
  }, [asset, enabled, b]);
  const anchor = useMemo(() => (human ? penisAnchor(human, baseRadiusMm) : null), [human, baseRadiusMm]);
  const crop = useMemo(
    () =>
      anchor
        ? { min: [anchor[0] - 280, anchor[1] - 290, -230] as [number, number, number], max: [anchor[0] + 200, anchor[1] + 190, 230] as [number, number, number], fade: 70 }
        : undefined,
    [anchor],
  );
  if (!human || !anchor || !crop) return null;
  const tone = skinTone(content.appearance.skinTone);
  const hairDensity = { none: 0, light: 0.35, medium: 0.65, dense: 1 }[content.appearance.bodyHair];
  return (
    <group position={[-anchor[0], -anchor[1], 0]}>
      <HumanBody human={human} skinColor={tone.body} areolaColor={tone.glans} hairDensity={hairDensity} headHair={false} medical={false} crop={crop} showEyes={false} />
    </group>
  );
}

export function useBodyContextReady(enabled: boolean): boolean {
  return !!useHumanAsset(enabled).asset;
}
