/**
 * Animationen im Ganzkörper-Vergleich mit echten angepassten Körpern: Posen und Modell-Lage, Szenenpläne
 * (Endzustände exakt), Berührung „Rücken an Rücken“, Ego-Perspektive, „Was wäre wenn“ und Sonnenrichtung.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { backToBackContact, motionAt, wrapAngle } from '@/domain/comparison/choreography';
import { BAREFOOT } from '@/domain/comparison/stand';
import { clampWhatIf, whatIfBody, WHAT_IF_MAX_MM, WHAT_IF_MIN_MM } from '@/domain/comparison/whatIf';
import { rearProfile } from '@/domain/comparison/arrangement';
import { fitHuman, humanSpecFromBody, parseHumanAsset, penisAnchor, type FittedHuman, type HumanManifest } from '@/rendering/human/humanModel';
import { bodyLevels } from '@/rendering/human/bodyLevels';
import { evaluatePose, modelTransform, NO_GESTURE, personKit, toLocal, toWorld } from '@/components/compare/stage/motion';
import { buildEgoPlan, buildScene, sceneTime, type BuildContext, type StagePerson } from '@/components/compare/stage/scenes';
import { personLineHeights, sunDirection } from '@/components/compare/stage/StageEffects';
import type { ScenePerson } from '@/components/compare/usePeopleScene';

const read = (p: string) => {
  const b = readFileSync(p);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};
const asset = parseHumanAsset(JSON.parse(readFileSync('public/assets/human/hm08-male.json', 'utf8')) as HumanManifest, read('public/assets/human/hm08-male.bin'));

function bounds(h: FittedHuman) {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < h.renderVertexCount; i++)
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k]!, h.positions[i * 3 + k]!);
      max[k] = Math.max(max[k]!, h.positions[i * 3 + k]!);
    }
  return { min, max };
}

function person(id: string, heightMm: number, x: number, z: number, yaw = 0): StagePerson {
  const human = fitHuman(asset, humanSpecFromBody({ heightMm }));
  const bb = bounds(human);
  const anchor = penisAnchor(human, 15);
  const p = {
    id,
    alias: id,
    human,
    placement: { x, z, yaw, y: 0 },
    anchor,
    levels: bodyLevels(human, anchor[1]),
    heightMm: human.achieved.heightMm,
    heightAssumed: false,
    stand: BAREFOOT,
    footwearMm: 0,
    podiumMm: 0,
    standMm: 0,
    rear: rearProfile(human.positions, human.renderVertexCount),
    foot: { backX: bb.min[0], halfWidthZ: Math.max(-bb.min[2], bb.max[2]), tipX: bb.max[0] + 120 },
    bb,
  } as ScenePerson;
  return { p, kit: personKit(human)!, color: '#888', slot: { x, z, yaw } };
}

const tall = person('tall', 2000, 0, 300);
const short = person('short', 1600, 0, -300);
const ctx: BuildContext = { persons: [tall, short], arrangement: 'sideBySide', door: { x: 0, z: -1800 }, aspect: 1.6 };

describe('Pose und Lage je Bild', () => {
  it('in Ruhe keine Pose; Modell exakt an der statischen Stelle (wie ohne Animation)', () => {
    const placed = { x: 120, z: -40, yaw: 0.3, lift: 80, scale: 1 };
    expect(evaluatePose(tall.kit, { gait: 0, stepPhase: 0, amp: 0 }, NO_GESTURE, placed)).toBeNull();
    const m = modelTransform(tall.kit, null, tall.p.anchor, placed, true);
    const c = Math.cos(0.3);
    const s = Math.sin(0.3);
    const a = tall.p.anchor;
    expect(m.position[0]).toBeCloseTo(120 + a[0] * c + a[2] * s, 6);
    expect(m.position[1]).toBeCloseTo(a[1] + 80, 6);
    expect(m.position[2]).toBeCloseTo(-40 - a[0] * s + a[2] * c, 6);
    expect(m.scale).toBe(1);
  });

  it('Welt ↔ Körper hin und zurück (mit Maßstab und Drehung)', () => {
    const placed = { x: 500, z: 200, yaw: -1.1, lift: 170, scale: 0.6 };
    const w = toWorld(placed, [100, 1500, -60]);
    const l = toLocal(placed, w);
    expect(l[0]).toBeCloseTo(100, 6);
    expect(l[1]).toBeCloseTo(1500, 6);
    expect(l[2]).toBeCloseTo(-60, 6);
  });

  it('Gehen: Pose auf dem Boden, Modell geht mit dem Becken mit', () => {
    const placed = { x: 0, z: 0, yaw: 0, lift: 0, scale: 1 };
    const pose = evaluatePose(tall.kit, { gait: 400, stepPhase: 0, amp: 1 }, NO_GESTURE, placed)!;
    expect(pose).not.toBeNull();
    const m = modelTransform(tall.kit, pose, tall.p.anchor, placed, true);
    // Becken bewegt sich beim Gehen (Auf und Ab, seitliches Pendeln) – das Modell folgt
    const rest = modelTransform(tall.kit, null, tall.p.anchor, placed, true);
    expect(Math.hypot(m.position[0] - rest.position[0], m.position[1] - rest.position[1], m.position[2] - rest.position[2])).toBeGreaterThan(1);
    expect(Math.hypot(m.position[0] - rest.position[0], m.position[1] - rest.position[1], m.position[2] - rest.position[2])).toBeLessThan(80);
  });
});

describe('Szenenpläne', () => {
  const end = (plan: NonNullable<ReturnType<typeof buildScene>>, id: string) => plan.frame(id, plan.duration);

  it('Einlaufen endet exakt an den Plätzen mit Blick nach vorne', () => {
    const plan = buildScene('walkIn', ctx, 1)!;
    for (const s of ctx.persons) {
      const f = end(plan, s.p.id)!;
      expect(f.motion.x).toBeCloseTo(s.slot.x, 6);
      expect(f.motion.z).toBeCloseTo(s.slot.z, 6);
      expect(wrapAngle(f.motion.yaw)).toBeCloseTo(0, 6);
      expect(f.motion.moving).toBe(false);
    }
  });

  it('Einlaufen als Paar (Seitenansicht): jede Person von ihrer Seite, Ende am Platz', () => {
    const a = person('a', 1800, 0, 0, 0);
    const b = person('b', 1700, -300, 0, Math.PI);
    const pctx: BuildContext = { persons: [a, b], arrangement: 'backToBack', door: null, aspect: 1.6 };
    const plan = buildScene('walkIn', pctx, 11)!;
    expect(plan.frame('a', 0)!.motion.x).toBeGreaterThan(2000);
    expect(plan.frame('b', 0)!.motion.x).toBeLessThan(-2000);
    expect(plan.frame('a', 0)!.motion.z).toBeCloseTo(0, 6);
    const ea = plan.frame('a', plan.duration)!.motion;
    const eb = plan.frame('b', plan.duration)!.motion;
    expect(ea.x).toBeCloseTo(0, 6);
    expect(eb.x).toBeCloseTo(-300, 6);
    expect(Math.cos(eb.yaw)).toBeCloseTo(-1, 6);
    // Messlatte „Rücken an Rücken“: Pfosten vor der Person (dahinter steht die andere)
    const m = buildScene('measure', pctx, 12)!;
    if (m.visuals.kind === 'measure') expect(m.visuals.items.map((i) => i.postSide)).toEqual(['front', 'front']);
    if (buildScene('measure', ctx, 13)!.visuals.kind === 'measure') expect((buildScene('measure', ctx, 13)!.visuals as { items: { postSide: string }[] }).items[0]!.postSide).toBe('back');
  });

  it('Messlatte: Scheitel = Körpergröße + Anhebung; Wachsen endet mit Maßstab 1', () => {
    const m = buildScene('measure', ctx, 2)!;
    expect(m.visuals.kind).toBe('measure');
    if (m.visuals.kind === 'measure') for (const it of m.visuals.items) expect(it.heightMm).toBe(ctx.persons.find((p) => p.p.id === it.id)!.p.heightMm);
    const g = buildScene('grow', ctx, 3)!;
    expect(end(g, 'tall')!.scale).toBe(1);
    expect(end(g, 'short')!.scale).toBe(1);
    // Beginn: beide gleich groß
    const s0 = g.frame('tall', 0)!.scale! * tall.p.heightMm;
    const s1 = g.frame('short', 0)!.scale! * short.p.heightMm;
    expect(s0).toBeCloseTo(s1, 6);
  });

  it('Reichhöhe: Arm am Ende ganz oben, Marke = Reichhöhe über dem Boden', () => {
    const r = buildScene('reach', ctx, 4)!;
    expect(end(r, 'tall')!.reach).toBe(1);
    if (r.visuals.kind === 'reach') {
      const it = r.visuals.items.find((i) => i.id === 'tall')!;
      expect(it.reachMm).toBeCloseTo(tall.kit.reachMm(), 6);
      expect(it.reachMm / tall.p.heightMm).toBeGreaterThan(1.2);
      expect(it.reachMm / tall.p.heightMm).toBeLessThan(1.32);
    }
  });

  it('Rücken an Rücken (Bühne vor der Reihe): Endstellung = berechnete Berührung, Unterschied exakt', () => {
    const plan = buildScene('backToBack', ctx, 5, ['tall', 'short'])!;
    const fa = end(plan, 'tall')!.motion;
    const fb = end(plan, 'short')!.motion;
    const contact = backToBackContact(
      { rear: tall.p.rear, foot: tall.p.foot, feet: tall.p.human.landmarks.feet, stand: BAREFOOT },
      { rear: short.p.rear, foot: short.p.foot, feet: short.p.human.landmarks.feet, stand: BAREFOOT },
    );
    expect(fb.x - fa.x).toBeCloseTo(contact[1].x - contact[0].x, 6);
    expect(Math.cos(fa.yaw)).toBeCloseTo(1, 6);
    expect(Math.cos(fb.yaw)).toBeCloseTo(-1, 6);
    expect(plan.visuals.kind).toBe('hand');
    if (plan.visuals.kind === 'hand') {
      expect(plan.visuals.hand.diffMm).toBeCloseTo(tall.p.heightMm - short.p.heightMm, 6);
      expect(plan.visuals.hand.tallId).toBe('tall');
    }
    // Start: beide an ihren Plätzen in der Reihe
    expect(plan.frame('tall', 0)!.motion.z).toBeCloseTo(300, 6);
    expect(plan.shot?.kind).toBe('ortho');
  });

  it('Begegnung: Blick des Kleineren nach oben, des Größeren nach unten (gleicher Winkel)', () => {
    const plan = buildScene('encounter', ctx, 6, ['tall', 'short'])!;
    expect(plan.visuals.kind).toBe('gaze');
    if (plan.visuals.kind === 'gaze') {
      const [a, b] = plan.visuals.items;
      expect(a!.angleRad).toBeLessThan(0);
      expect(b!.angleRad).toBeGreaterThan(0);
      expect(a!.angleRad).toBeCloseTo(-b!.angleRad, 9);
    }
    expect(end(plan, 'short')!.lookW).toBe(1);
  });

  it('Tür: der Große duckt sich im Durchgang, der Kleine nicht; alle enden am Platz', () => {
    const plan = buildScene('door', ctx, 7)!;
    let maxTall = 0;
    let maxShort = 0;
    for (let t = 0; t < plan.duration; t += 0.05) {
      maxTall = Math.max(maxTall, plan.frame('tall', t)!.duck ?? 0);
      maxShort = Math.max(maxShort, plan.frame('short', t)!.duck ?? 0);
    }
    expect(maxTall).toBeGreaterThan(0.1);
    expect(maxShort).toBe(0);
    const f = end(plan, 'tall')!.motion;
    expect(f.x).toBeCloseTo(0, 6);
    expect(f.z).toBeCloseTo(300, 6);
    // Ohne Tür keine Szene
    expect(buildScene('door', { ...ctx, door: null }, 8)).toBeNull();
  });

  it('Ego-Perspektive: Kamera auf Augenhöhe, eigene Person ausgeblendet, Blickwinkel zu den anderen', () => {
    const plan = buildEgoPlan(ctx, 'short', 9)!;
    expect(plan.shot?.kind).toBe('eye');
    if (plan.shot?.kind === 'eye') expect(plan.shot.eye[1]).toBeCloseTo(short.kit.eye[1], 6);
    expect(plan.frame('short', 1)!.hidden).toBe(true);
    if (plan.visuals.kind === 'ego') {
      expect(plan.visuals.items).toHaveLength(1);
      expect(plan.visuals.items[0]!.angleRad).toBeGreaterThan(0);
      expect(plan.visuals.items[0]!.riseMm).toBeCloseTo(tall.kit.eye[1] - short.kit.eye[1], 6);
    }
  });

  it('Szenenzeit: begrenzt auf die Dauer, übersprungen sofort am Ende', () => {
    expect(sceneTime(1000, false, 5, 3000)).toBe(2);
    expect(sceneTime(1000, false, 5, 99000)).toBe(5);
    expect(sceneTime(1000, true, 5, 1000)).toBe(5);
    expect(motionAt([], 1, { x: 1, z: 2, yaw: 0 })).toMatchObject({ x: 1, z: 2, moving: false });
  });
});

describe('Bühne und „Was wäre wenn“', () => {
  it('Höhenlinien: Augen > Schultern > Hüfte > Schritt, mit Anhebung', () => {
    const hs = personLineHeights(tall);
    expect(hs.map((h) => h.id)).toEqual(['eyes', 'shoulder', 'hip', 'crotch']);
    for (let i = 1; i < hs.length; i++) expect(hs[i]!.y).toBeLessThan(hs[i - 1]!.y);
  });

  it('Sonne kommt von der Kameraseite und steht über dem Horizont', () => {
    const d = sunDirection(false, 0, Math.PI / 4);
    expect(d[0]).toBeCloseTo(Math.SQRT1_2);
    expect(d[1]).toBeCloseTo(Math.SQRT1_2);
    expect(Math.hypot(...d)).toBeCloseTo(1);
    const side = sunDirection(true, 0.3, 0.5);
    expect(side[2]).toBeGreaterThan(0);
  });

  it('Was wäre wenn: Größe gesetzt, Innenbeinlänge und Hüfthöhe anteilig, Rest unverändert; Regler begrenzt', () => {
    const b = whatIfBody({ heightMm: 1800, legLengthMm: 850, hipHeightMm: 950, weightKg: 80, shoulderWidthMm: 420 }, 1900, 1780);
    expect(b.heightMm).toBe(1900);
    expect(b.legLengthMm).toBeCloseTo((850 * 1900) / 1800, 1);
    expect(b.hipHeightMm).toBeCloseTo((950 * 1900) / 1800, 1);
    expect(b.weightKg).toBe(80);
    expect(b.shoulderWidthMm).toBe(420);
    // Ohne Größenangabe gilt die Standardgröße als Ausgang
    expect(whatIfBody({ legLengthMm: 800 }, 1958, 1780).legLengthMm).toBeCloseTo(880, 1);
    expect(clampWhatIf(99999)).toBe(WHAT_IF_MAX_MM);
    expect(clampWhatIf(-5)).toBe(WHAT_IF_MIN_MM);
    expect(clampWhatIf(1783)).toBe(1785);
  });
});
