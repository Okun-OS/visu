'use client';
/**
 * Ganzkörper-Vergleich: passt für jede Person den realistischen Körper an ihre eigenen Körperdaten an
 * (fitHuman), setzt das Modell am Penisansatz an und ordnet die Personen an (nebeneinander, Rücken an Rücken,
 * gegenüber). Liefert außerdem die Körper-Messpunkte je Person für die Angabe „reicht bis“.
 *
 * Nebeneinander gilt die gespeicherte Reihenfolge (Platz 1 steht in der Frontansicht links) und von Hand
 * verschobene Standorte; Paar-Anordnungen werden immer berechnet.
 *
 * Schuhe und Podest heben eine Person an (`placement.y` = `standMm`): Körper, Modell, Beschriftung und Hüllbox
 * folgen über `placePoint`. Sohlen und Podest stehen am Boden; Paar-Anordnungen berücksichtigen sie (kein Podest
 * im anderen Körper, „Rücken an Rücken“ berührt sich in Welthöhen).
 */
import { useMemo } from 'react';
import { DEFAULT_HEIGHT_MM } from '@/domain/body/proportions';
import { facing, placePoint, rearProfile, sideBySide, type PersonArrangement, type PersonFootprint, type Placement } from '@/domain/comparison/arrangement';
import { backToBackContact } from '@/domain/comparison/choreography';
import { footwearMm, groundSpanX, podiumBlock, podiumMm, sanitizeStand, standHalfWidthZ, standOffsetMm, type PersonStand } from '@/domain/comparison/stand';
import { applyOrder } from '@/domain/comparison/lineup';
import type { ProfileContent } from '@/domain/measurement/schema';
import { tipPosition } from '@/domain/model/centerline';
import type { Bounds } from '@/rendering/parts/Scenery';
import { bodyLevels, type BodyLevel } from '@/rendering/human/bodyLevels';
import { fitHuman, humanSpecFromBody, penisAnchor, type FittedHuman, type HumanAsset, type HumanSex, type HumanSpec } from '@/rendering/human/humanModel';
import { useHumanAsset } from '@/components/model/useHumanAsset';
import { useHairAsset } from '@/components/model/useHairAsset';
import { fitHair, type HairAsset } from '@/rendering/human/hair';
import type { ModelData } from '@/components/model/useModelData';

export interface SceneItem {
  id: string;
  alias: string;
  content: ProfileContent;
  /** Modell der Person; fehlt bei Referenzpersonen ohne Modell (nur Körper). */
  data: ModelData | null;
  elevationRad: number;
  /** Körpermodell (Standard männlich). */
  sex?: HumanSex;
  /** Lange Haare (Referenzfrauen) mit Farbfaktor. */
  hairTint?: string;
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
  hair?: FittedPerson['hair'];
  /** Schuhe und Podest (bereinigt). */
  stand: PersonStand;
  footwearMm: number;
  podiumMm: number;
  /** Anhebung über den Boden (mm) = Schuhe + Podest = `placement.y`. */
  standMm: number;
  /** Rückenprofil und Fußabdruck (für die Berührung „Rücken an Rücken“ in Animationen). */
  rear: Map<number, number>;
  foot: PersonFootprint;
  /** Hüllbox in Körperkoordinaten (Ruhe). */
  bb: FittedPerson['bb'];
}

export interface PeopleScene {
  persons: ScenePerson[];
  bounds: Bounds | null;
  /** Ausschnitt Becken aller Personen (Zoom). */
  pelvisBounds: Bounds | null;
  /** Gap zwischen den Personen bzw. Spitzen (mm). */
  gapMm: number;
  /**
   * Schlüssel für das automatische Einpassen der Kamera: aus der Standardaufstellung (ohne von Hand verschobene
   * Standorte), damit Verschieben die Ansicht nicht neu einpasst.
   */
  fitKey: string;
}

/** Angepasster Körper einer Person (unabhängig von der Anordnung; auch für den Fußvergleich). */
export interface FittedPerson {
  id: string;
  alias: string;
  content: ProfileContent;
  human: FittedHuman;
  anchor: [number, number, number];
  bb: { min: [number, number, number]; max: [number, number, number] };
  foot: PersonFootprint;
  heightMm: number;
  heightAssumed: boolean;
  levels: BodyLevel[];
  /** Rückenprofil (für Rücken an Rücken mit echter Berührung). */
  rear: Map<number, number>;
  /** Referenzperson ohne Modell (nur Körper). */
  bodyOnly: boolean;
  /** Frisur (angepasste Positionen) und Farbfaktor, falls vorhanden. */
  hair?: { asset: HairAsset; positions: Float32Array; tint: string };
}

/** Aufstellung nebeneinander: Reihenfolge (Kennungen) und von Hand gesetzte Standorte [x, z] (mm). */
export interface PeopleLayout {
  order: readonly string[];
  positions: Readonly<Record<string, readonly [number, number]>>;
}

const NO_STANDS: Readonly<Record<string, PersonStand>> = {};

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

/**
 * Angepasste Körper zwischenspeichern (je Asset und Körperdaten): Ändert sich nur eine Person (z. B. „Was wäre
 * wenn“), behalten alle anderen ihren Körper (kein erneutes Anpassen, keine neue Geometrie).
 */
const fitCache = new WeakMap<HumanAsset, Map<string, FittedHuman>>();
const FIT_CACHE_MAX = 48;

function fitCached(asset: HumanAsset, spec: HumanSpec): FittedHuman {
  let m = fitCache.get(asset);
  if (!m) {
    m = new Map();
    fitCache.set(asset, m);
  }
  const key = JSON.stringify(spec);
  const hit = m.get(key);
  if (hit) {
    m.delete(key);
    m.set(key, hit);
    return hit;
  }
  const h = fitHuman(asset, spec);
  m.set(key, h);
  if (m.size > FIT_CACHE_MAX) m.delete(m.keys().next().value!);
  return h;
}

/** Körper aller Personen anpassen (nur wenn aktiv und das Körper-Asset geladen ist). */
export function useFittedPeople(items: SceneItem[], enabled: boolean): FittedPerson[] {
  const { asset } = useHumanAsset(enabled);
  // Weiblicher Körper nur laden, wenn eine Referenzfrau ausgewählt ist
  const anyFemale = enabled && items.some((it) => it.sex === 'female');
  const { asset: female } = useHumanAsset(anyFemale, 'female');
  const hairAsset = useHairAsset(anyFemale && items.some((it) => it.hairTint));
  return useMemo(() => {
    if (!asset || !enabled) return [];
    return items.flatMap((it): FittedPerson[] => {
      const a = it.sex === 'female' ? female : asset;
      if (!a) return [];
      const b = it.content.bodyParameters;
      const heightMm = b.heightMm ?? DEFAULT_HEIGHT_MM;
      const human = fitCached(a, humanSpecFromBody(b, heightMm));
      const baseR = it.data?.metrics ? it.data.metrics.crossSections[0]!.heightMm / 2 : 18;
      const anchor = penisAnchor(human, baseR);
      const bb = localBounds(human);
      const tip = it.data?.meshes ? tipPosition(it.data.meshes.profile.spec) : ([0, 0, 0] as const);
      const c = Math.cos(it.elevationRad);
      const s = Math.sin(it.elevationRad);
      const tipX = it.data ? anchor[0] + tip[0] * c - tip[1] * s : bb.max[0];
      const foot: PersonFootprint = { backX: bb.min[0], halfWidthZ: Math.max(-bb.min[2], bb.max[2]), tipX: Math.max(tipX, bb.max[0]) };
      // Ohne Modell kein Penisansatz als Körperpunkt
      const levels = bodyLevels(human, anchor[1]).filter((l) => it.data || l.id !== 'penisBase');
      return [
        {
          id: it.id,
          alias: it.alias,
          content: it.content,
          human,
          anchor,
          bb,
          foot,
          heightMm,
          heightAssumed: b.heightMm === undefined,
          levels,
          rear: rearProfile(human.positions, human.renderVertexCount),
          bodyOnly: !it.data,
          ...(it.hairTint && hairAsset && it.sex === 'female' ? { hair: { asset: hairAsset, positions: fitHair(hairAsset, human.positions), tint: it.hairTint } } : {}),
        },
      ];
    });
  }, [asset, female, hairAsset, enabled, items]);
}

function expand(min: [number, number, number], max: [number, number, number], w: readonly [number, number, number]): void {
  for (let k = 0; k < 3; k++) {
    min[k] = Math.min(min[k]!, w[k]!);
    max[k] = Math.max(max[k]!, w[k]!);
  }
}

/** Platz über dem Kopf für die Beschriftung (mm); angehobene Personen stehen mit ihrer Beschriftung oft auf Höhe der
 * Nachbarn – die Beschriftungen weichen dann übereinander aus und brauchen mehr Platz. */
const LABEL_HEADROOM_MM = 380;
const STAND_LABEL_HEADROOM_MM = 320;

function bodyBounds(chosen: readonly FittedPerson[], placements: readonly Placement[], stands: readonly PersonStand[]): Bounds {
  const headroom = LABEL_HEADROOM_MM + (chosen.length > 1 && stands.some((s) => standOffsetMm(s) > 0) ? STAND_LABEL_HEADROOM_MM : 0);
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  chosen.forEach((f, i) => {
    const pl = placements[i]!;
    const lift = pl.y ?? 0;
    // Podest (am Boden) mit einschließen; lokale Höhe −lift ist der Boden
    const pod = podiumBlock(f.human.landmarks.feet, podiumMm(stands[i]));
    for (const x of [Math.min(f.bb.min[0], pod?.min[0] ?? Infinity), Math.max(f.bb.max[0], f.foot.tipX, pod?.max[0] ?? -Infinity)])
      for (const y of [-lift, f.bb.max[1] + headroom])
        for (const z of [Math.min(f.bb.min[2], pod?.min[2] ?? Infinity), Math.max(f.bb.max[2], pod?.max[2] ?? -Infinity)]) expand(min, max, placePoint(pl, [x, y, z]));
  });
  return { min, max };
}

/** Anhebung in die Platzierung übernehmen (Schuhe + Podest). */
const lifted = (p: Placement, stand: PersonStand): Placement => ({ ...p, y: standOffsetMm(stand) });

export function usePeopleScene(
  fitted: FittedPerson[],
  arrangement: PersonArrangement,
  pair: [string, string] | null,
  layout: PeopleLayout,
  stands: Readonly<Record<string, PersonStand>> = NO_STANDS,
): PeopleScene {
  return useMemo((): PeopleScene => {
    if (!fitted.length) return { persons: [], bounds: null, pelvisBounds: null, gapMm: 0, fitKey: '' };
    const standOf = (f: FittedPerson) => sanitizeStand(stands[f.id]);
    let chosen = fitted;
    let placements: Placement[];
    let defaults: Placement[];
    let gapMm = SIDE_GAP_MM;
    if (arrangement === 'sideBySide' || !pair) {
      const byId = new Map(fitted.map((f) => [f.id, f]));
      chosen = applyOrder(
        fitted.map((f) => f.id),
        layout.order,
      ).map((id) => byId.get(id)!);
      // Platz 1 links in der Frontansicht (Kamera vorne, Bild-rechts = −Z): Reihe gespiegelt
      // Sohlen/Podest dürfen breiter sein als der Körper (selten): dann mehr Platz
      defaults = sideBySide(
        chosen.map((f) => ({ ...f.foot, halfWidthZ: Math.max(f.foot.halfWidthZ, standHalfWidthZ(f.human.landmarks.feet, standOf(f))) })),
        SIDE_GAP_MM,
      ).map((p, i) => lifted({ ...p, z: p.z === 0 ? 0 : -p.z }, standOf(chosen[i]!)));
      placements = defaults.map((p, i) => {
        const m = layout.positions[chosen[i]!.id];
        return m ? { x: m[0], z: m[1], yaw: 0, y: p.y ?? 0 } : p;
      });
    } else {
      const a = fitted.find((f) => f.id === pair[0]);
      const b = fitted.find((f) => f.id === pair[1]);
      if (!a || !b || a === b) {
        chosen = fitted.slice(0, 1);
        placements = [lifted({ x: 0, z: 0, yaw: 0 }, standOf(chosen[0]!))];
      } else {
        chosen = [a, b];
        const sa = standOf(a);
        const sb = standOf(b);
        const fa = a.human.landmarks.feet;
        const fb = b.human.landmarks.feet;
        if (arrangement === 'backToBack') {
          gapMm = 0;
          // Berührung in Welthöhen (Podest und Sohlen als Teil des Rückenprofils), am Boden nie ineinander
          placements = backToBackContact({ rear: a.rear, foot: a.foot, feet: fa, stand: sa }, { rear: b.rear, foot: b.foot, feet: fb, stand: sb });
        } else {
          gapMm = TIP_GAP_MM;
          const pl = facing(a.foot, b.foot, TIP_GAP_MM);
          // Zehen, Sohlen und Podeste stoßen höchstens aneinander
          placements = [pl[0], { ...pl[1], x: Math.max(pl[1].x, groundSpanX(fa, sa).maxX + groundSpanX(fb, sb).maxX) }];
        }
        placements = [lifted(placements[0]!, sa), lifted(placements[1]!, sb)];
      }
      defaults = placements;
    }
    const chosenStands = chosen.map(standOf);
    const bounds = bodyBounds(chosen, placements, chosenStands);
    const fitBounds = defaults === placements ? bounds : bodyBounds(chosen, defaults, chosenStands);
    if (arrangement === 'sideBySide' || !pair) {
      // Seitlich Platz für die Beschriftungen der äußeren Personen (breiter als der Körper)
      for (const b of fitBounds === bounds ? [bounds] : [bounds, fitBounds]) {
        const pad = (b.max[2] - b.min[2]) * 0.04 + 80;
        b.min[2] -= pad;
        b.max[2] += pad;
      }
    }
    const persons: ScenePerson[] = chosen.map((f, i) => ({
      id: f.id,
      alias: f.alias,
      human: f.human,
      placement: placements[i]!,
      anchor: f.anchor,
      levels: f.levels,
      heightMm: f.human.achieved.heightMm,
      heightAssumed: f.heightAssumed,
      ...(f.hair ? { hair: f.hair } : {}),
      stand: chosenStands[i]!,
      footwearMm: footwearMm(chosenStands[i]),
      podiumMm: podiumMm(chosenStands[i]),
      standMm: placements[i]!.y ?? 0,
      rear: f.rear,
      foot: f.foot,
      bb: f.bb,
    }));
    // Becken-Ausschnitt: um den Penisansatz jeder Person (vorne/unten großzügig für Penis und Hodensack)
    const pmin: [number, number, number] = [Infinity, Infinity, Infinity];
    const pmax: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    for (const p of persons) {
      for (const x of [-170, 260])
        for (const y of [-230, 150])
          for (const z of [-190, 190]) expand(pmin, pmax, placePoint(p.placement, [p.anchor[0] + x, p.anchor[1] + y, z]));
    }
    const r = (v: number[]) => v.map((x) => Math.round(x)).join(',');
    const fitKey = `${arrangement}|${chosen.map((f) => f.id).join(',')}|${r(fitBounds.min)}|${r(fitBounds.max)}`;
    return { persons, bounds, pelvisBounds: { min: pmin, max: pmax }, gapMm, fitKey };
  }, [fitted, arrangement, pair, layout, stands]);
}
