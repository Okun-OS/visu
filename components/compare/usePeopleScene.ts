'use client';
/**
 * Ganzkörper-Vergleich: passt für jede Person den realistischen Körper an ihre eigenen Körperdaten an
 * (fitHuman), setzt das Modell am Penisansatz an und ordnet die Personen an (nebeneinander, Rücken an Rücken,
 * gegenüber). Liefert außerdem die Körper-Messpunkte je Person für die Angabe „reicht bis“.
 */
import { useMemo } from 'react';
import { DEFAULT_HEIGHT_MM } from '@/domain/body/proportions';
import { backToBack, facing, placePoint, sideBySide, type PersonArrangement, type PersonFootprint, type Placement } from '@/domain/comparison/arrangement';
import type { ProfileContent } from '@/domain/measurement/schema';
import { tipPosition } from '@/domain/model/centerline';
import type { Bounds } from '@/rendering/parts/Scenery';
import { bodyLevels, type BodyLevel } from '@/rendering/human/bodyLevels';
import { fitHuman, macroFromBody, penisAnchor, type FittedHuman } from '@/rendering/human/humanModel';
import { useHumanAsset } from '@/components/model/useHumanAsset';
import type { ModelData } from '@/components/model/useModelData';

export interface SceneItem {
  id: string;
  alias: string;
  content: ProfileContent;
  data: ModelData;
  elevationRad: number;
}

export interface ScenePerson {
  id: string;
  alias: string;
  human: FittedHuman;
  placement: Placement;
  /** Ansatzpunkt des Modells (lokal). */
  anchor: [number, number, number];
  levels: BodyLevel[];
  heightMm: number;
  /** Körpergröße nicht angegeben → Standardwert angenommen. */
  heightAssumed: boolean;
}

export interface PeopleScene {
  persons: ScenePerson[];
  bounds: Bounds | null;
  /** Gap zwischen den Personen bzw. Spitzen (mm). */
  gapMm: number;
}

/** Seitlicher Abstand nebeneinander und Spitzenabstand „gegenüber“ (mm). */
export const SIDE_GAP_MM = 90;
export const TIP_GAP_MM = 15;

function localBounds(h: FittedHuman): { min: [number, number, number]; max: [number, number, number] } {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < h.renderVertexCount; i++) {
    for (let k = 0; k < 3; k++) {
      const v = h.positions[i * 3 + k]!;
      if (v < min[k]!) min[k] = v;
      if (v > max[k]!) max[k] = v;
    }
  }
  return { min, max };
}

export function usePeopleScene(items: SceneItem[], enabled: boolean, arrangement: PersonArrangement, pair: [string, string] | null): PeopleScene {
  const { asset } = useHumanAsset(enabled);
  const fitted = useMemo(() => {
    if (!asset || !enabled) return [];
    return items.map((it) => {
      const b = it.content.bodyParameters;
      const heightMm = b.heightMm ?? DEFAULT_HEIGHT_MM;
      const human = fitHuman(asset, {
        heightMm,
        ...(b.legLengthMm !== undefined ? { legLengthMm: b.legLengthMm } : {}),
        ...(b.shoulderWidthMm !== undefined ? { shoulderWidthMm: b.shoulderWidthMm } : {}),
        ...(b.hipWidthMm !== undefined ? { hipWidthMm: b.hipWidthMm } : {}),
        macro: macroFromBody(b),
      });
      const baseR = it.data.metrics ? it.data.metrics.crossSections[0]!.heightMm / 2 : 18;
      const anchor = penisAnchor(human, baseR);
      const bb = localBounds(human);
      const tip = it.data.meshes ? tipPosition(it.data.meshes.profile.spec) : ([0, 0, 0] as const);
      const c = Math.cos(it.elevationRad);
      const s = Math.sin(it.elevationRad);
      const tipX = anchor[0] + tip[0] * c - tip[1] * s;
      const foot: PersonFootprint = { backX: bb.min[0], halfWidthZ: Math.max(-bb.min[2], bb.max[2]), tipX: Math.max(tipX, bb.max[0]) };
      return { it, human, anchor, bb, foot, heightMm, heightAssumed: b.heightMm === undefined, levels: bodyLevels(human, anchor[1]) };
    });
  }, [asset, enabled, items]);

  return useMemo((): PeopleScene => {
    if (!fitted.length) return { persons: [], bounds: null, gapMm: 0 };
    let chosen = fitted;
    let placements: Placement[];
    let gapMm = SIDE_GAP_MM;
    if (arrangement === 'sideBySide' || !pair) {
      placements = sideBySide(
        chosen.map((f) => f.foot),
        SIDE_GAP_MM,
      );
    } else {
      const a = fitted.find((f) => f.it.id === pair[0]);
      const b = fitted.find((f) => f.it.id === pair[1]);
      if (!a || !b || a === b) {
        chosen = fitted.slice(0, 1);
        placements = [{ x: 0, z: 0, yaw: 0 }];
      } else {
        chosen = [a, b];
        if (arrangement === 'backToBack') {
          gapMm = 0;
          placements = backToBack(a.foot, b.foot, 0);
        } else {
          gapMm = TIP_GAP_MM;
          placements = facing(a.foot, b.foot, TIP_GAP_MM);
        }
      }
    }
    const min: [number, number, number] = [Infinity, Infinity, Infinity];
    const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    const persons: ScenePerson[] = chosen.map((f, i) => {
      const pl = placements[i]!;
      for (const x of [f.bb.min[0], Math.max(f.bb.max[0], f.foot.tipX)])
        for (const y of [0, f.bb.max[1] + 240])
          for (const z of [f.bb.min[2], f.bb.max[2]]) {
            const w = placePoint(pl, [x, y, z]);
            for (let k = 0; k < 3; k++) {
              min[k] = Math.min(min[k]!, w[k]!);
              max[k] = Math.max(max[k]!, w[k]!);
            }
          }
      return {
        id: f.it.id,
        alias: f.it.alias,
        human: f.human,
        placement: pl,
        anchor: f.anchor,
        levels: f.levels,
        heightMm: f.human.achieved.heightMm,
        heightAssumed: f.heightAssumed,
      };
    });
    return { persons, bounds: { min, max }, gapMm };
  }, [fitted, arrangement, pair]);
}
