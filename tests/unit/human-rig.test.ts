import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fitHuman, humanSpecFromBody, parseHumanAsset, type FittedHuman, type HumanManifest } from '@/rendering/human/humanModel';
import {
  BONE_NAMES,
  groundPose,
  humanRig,
  posedBounds,
  posedJoint,
  posePoint,
  poseSkeleton,
  poseVertices,
  quatFromEuler,
  quatMul,
  quatRotate,
  renderSkin,
  rotX,
  rotY,
  rotZ,
  soleMinY,
  type BoneName,
  type HumanRig,
  type Pose,
} from '@/rendering/human/rig';
import { blendPoses, combinePoses, duck, duckFor, headTilt, headTopY, lookAt, reachHeight, reachUp, relaxed, turn, walkCycle, walkStride } from '@/rendering/human/poses';

const read = (p: string) => {
  const b = readFileSync(p);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};
const manifests = {
  male: JSON.parse(readFileSync('public/assets/human/hm08-male.json', 'utf8')) as HumanManifest,
  female: JSON.parse(readFileSync('public/assets/human/hm08-female.json', 'utf8')) as HumanManifest,
};
const assets = {
  male: parseHumanAsset(manifests.male, read('public/assets/human/hm08-male.bin')),
  female: parseHumanAsset(manifests.female, read('public/assets/human/hm08-female.bin')),
};
const male = fitHuman(assets.male, humanSpecFromBody({ heightMm: 1800 }));
const rig = humanRig(male)!;
const female = fitHuman(assets.female, humanSpecFromBody({ heightMm: 1671, legLengthMm: 780 }));
const frig = humanRig(female)!;
const DEG = Math.PI / 180;

const footBones = (s: 'L' | 'R'): BoneName[] => [`foot.${s}`, `toes.${s}`];
const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

function maxDiff(a: Float32Array, b: Float32Array): number {
  let m = 0;
  for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i]! - b[i]!));
  return m;
}

describe('Skelett-Asset (vereinfachte MakeHuman-Standard-Rig, CC0)', () => {
  it('beide Körper: 21 Knochen, Eltern vor Kindern, Gewichte je Vertex genau 255', () => {
    for (const a of [assets.male, assets.female]) {
      const r = a.rig!;
      expect(r.bones.map((b) => b.name)).toEqual([...BONE_NAMES]);
      r.bones.forEach((b, i) => expect(b.parent).toBeLessThan(i));
      expect(r.bones.filter((b) => b.parent < 0).map((b) => b.name)).toEqual(['root']);
      const n = a.manifest.vertexCount;
      expect(r.skinIndex.length).toBe(n * 4);
      for (let i = 0; i < n; i++) {
        let sum = 0;
        for (let j = 0; j < 4; j++) {
          sum += r.skinWeight[i * 4 + j]!;
          expect(r.skinIndex[i * 4 + j]!).toBeLessThan(r.bones.length);
        }
        expect(sum).toBe(255);
      }
    }
    expect(manifests.male.version).toBe(1);
    expect(manifests.male.rig!.source).toMatch(/CC0/);
    expect(readFileSync('public/assets/human/LICENSE.md', 'utf8')).toMatch(/vereinfachtes Skelett/);
  });

  it('ältere Manifeste ohne Skelett bleiben lesbar (kein Skelett, keine Pose)', () => {
    const { rig: _omit, ...old } = manifests.male;
    void _omit;
    const a = parseHumanAsset(old, read('public/assets/human/hm08-male.bin'));
    expect(a.rig).toBeNull();
    const f = fitHuman(a, humanSpecFromBody({ heightMm: 1800 }));
    expect(f.rig).toBeNull();
    expect(humanRig(f)).toBeNull();
    // Gerenderter Körper identisch zum Asset mit Skelett (nur die Gelenkpunkte des Skeletts fehlen)
    const n = f.renderVertexCount * 3;
    expect(maxDiff(f.positions.subarray(0, n), male.positions.subarray(0, n))).toBe(0);
  });
});

describe('Gelenke aus den angepassten Vertices', () => {
  it('Kniegelenk = Landmarke `knee` (gleiche Gelenkpunkte der Standard-Rig)', () => {
    const l = rig.byName['lowerleg.L'].head;
    const r = rig.byName['lowerleg.R'].head;
    const knee = male.landmarks.knee!;
    expect(dist([(l[0] + r[0]) / 2, (l[1] + r[1]) / 2, (l[2] + r[2]) / 2], knee)).toBeLessThan(1e-3);
    // Ende Oberschenkel = Kopf Unterschenkel
    expect(dist(rig.byName['upperleg.L'].tail, l)).toBeLessThan(1e-9);
  });

  it('Gelenkkette plausibel: Hüfte über Knie über Knöchel, links −Z, Kopf oben; Arme hängen entspannt', () => {
    const b = rig.byName;
    expect(b['upperleg.L'].head[1]).toBeGreaterThan(b['lowerleg.L'].head[1] + 350);
    expect(b['lowerleg.L'].head[1]).toBeGreaterThan(b['foot.L'].head[1] + 350);
    expect(b['foot.L'].head[1]).toBeLessThan(0.06 * 1800);
    expect(b['upperleg.L'].head[2]).toBeLessThan(0);
    expect(b['upperleg.R'].head[2]).toBeCloseTo(-b['upperleg.L'].head[2], 3);
    expect(b.head.tail[1]).toBeGreaterThan(1700);
    // Ruhepose = entspannte Arme (nach relaxArms): Handgelenk tief unter der Schulter, Fingerspitze ≈ tiefster Handpunkt
    expect(b['hand.L'].head[1]).toBeLessThan(b['upperarm.L'].head[1] - 400);
    const hand = posedBounds(rig, null, ['hand.L']);
    expect(Math.abs(b['hand.L'].tail[1] - hand.min[1])).toBeLessThan(25);
    // Ellbogen liegt im Arm (nahe an Arm-Vertices)
    let near = Infinity;
    for (let i = 0; i < male.renderVertexCount; i++) {
      if (rig.dominant[i] !== b['upperarm.L'].index && rig.dominant[i] !== b['lowerarm.L'].index) continue;
      near = Math.min(near, dist([male.positions[i * 3]!, male.positions[i * 3 + 1]!, male.positions[i * 3 + 2]!], b['upperarm.L'].tail));
    }
    expect(near).toBeLessThan(45);
  });

  it('Augen, Sohlen: Augen am Kopf, Sohlenpunkte am Boden', () => {
    expect(rig.eyes).toHaveLength(2);
    expect(rig.sole.L.length).toBeGreaterThan(30);
    expect(soleMinY(rig, null)).toBeCloseTo(0, 6);
  });
});

describe('CPU-Skinning (Pose → Vertices)', () => {
  it('leere Pose: posierte Vertices = angepasste Vertices (exakt)', () => {
    for (const [f, r] of [
      [male, rig],
      [female, frig],
    ] as [FittedHuman, HumanRig][]) {
      expect(maxDiff(poseVertices(f, r, null), f.positions)).toBe(0);
      expect(maxDiff(poseVertices(f, r, relaxed()), f.positions)).toBe(0);
      const ids: Pose = { rotations: Object.fromEntries(BONE_NAMES.map((n) => [n, [0, 0, 0, 1]])) };
      expect(maxDiff(poseVertices(f, r, ids), f.positions)).toBe(0);
    }
  });

  it('Drehung/Verschiebung des ganzen Körpers ist starr; Yaw positiv = nach links', () => {
    const p = poseVertices(male, rig, { yaw: Math.PI / 2, offset: [100, 0, -50] });
    // vorne (+X) → links (−Z)
    const i = 0;
    const [x, y, z] = [male.positions[i * 3]!, male.positions[i * 3 + 1]!, male.positions[i * 3 + 2]!];
    expect(p[i * 3]!).toBeCloseTo(z + 100, 3);
    expect(p[i * 3 + 1]!).toBeCloseTo(y, 3);
    expect(p[i * 3 + 2]!).toBeCloseTo(-x - 50, 3);
    const eye = posePoint(rig, poseSkeleton(rig, turn(Math.PI / 2)), 'head', rig.eyes[0]!);
    expect(eye[2]).toBeLessThan(-50);
  });

  it('Konventionen: +Z schwingt hängende Gliedmaßen nach vorne, +X den linken Arm nach außen, Kniebeugung negativ', () => {
    const tip = (pose: Pose, bone: BoneName) => posedJoint(rig, poseSkeleton(rig, pose), bone).tail;
    const rest = tip({}, 'hand.L');
    const fwd = tip({ rotations: { 'upperarm.L': rotZ(40 * DEG) } }, 'hand.L');
    expect(fwd[0] - rest[0]).toBeGreaterThan(200);
    const out = tip({ rotations: { 'upperarm.L': rotX(40 * DEG) } }, 'hand.L');
    expect(out[2] - rest[2]).toBeLessThan(-200);
    const footRest = tip({}, 'lowerleg.L');
    const kneeBent = tip({ rotations: { 'lowerleg.L': rotZ(-60 * DEG) } }, 'lowerleg.L');
    expect(kneeBent[0] - footRest[0]).toBeLessThan(-250);
    expect(kneeBent[1] - footRest[1]).toBeGreaterThan(150);
    const lean = tip({ rotations: { spine: rotZ(-20 * DEG) } }, 'head');
    expect(lean[0] - tip({}, 'head')[0]).toBeGreaterThan(150);
  });

  it('Kniebeugung bewegt nur Unterschenkel/Fuß dieser Seite; Kopfdrehung lässt die Füße stehen', () => {
    const p = poseVertices(male, rig, { rotations: { 'lowerleg.L': rotZ(-70 * DEG), head: quatFromEuler(0.3, 0.5, 0.2) } });
    const idx = (b: BoneName) => rig.byName[b].index;
    let movedOther = 0;
    for (let i = 0; i < male.renderVertexCount; i++) {
      const d = Math.hypot(p[i * 3]! - male.positions[i * 3]!, p[i * 3 + 1]! - male.positions[i * 3 + 1]!, p[i * 3 + 2]! - male.positions[i * 3 + 2]!);
      let touches = false;
      for (let j = 0; j < 4; j++) {
        const b = rig.skinIndex[i * 4 + j]!;
        if (rig.skinWeight[i * 4 + j]! > 0 && [idx('lowerleg.L'), idx('foot.L'), idx('toes.L'), idx('head')].includes(b)) touches = true;
      }
      if (!touches) movedOther = Math.max(movedOther, d);
    }
    expect(movedOther).toBe(0);
  });

  it('Render-Skinning folgt der UV-Aufteilung (gleiche Gewichte wie der Körper-Vertex)', () => {
    const s = renderSkin(male, rig);
    const base = male.uv!.base;
    expect(s.skinIndex.length).toBe(base.length * 4);
    for (const r of [0, 17, base.length - 1]) {
      for (let j = 0; j < 4; j++) {
        expect(s.skinIndex[r * 4 + j]).toBe(rig.skinIndex[base[r]! * 4 + j]);
        expect(s.skinWeight[r * 4 + j]).toBe(rig.skinWeight[base[r]! * 4 + j]);
      }
    }
  });
});

describe('Posen', () => {
  it('Reichhöhe ≈ 1,25–1,35 × Körpergröße (Arm senkrecht, gestreckt, Füße flach)', () => {
    const h = reachHeight(male, rig)!;
    expect(h / 1800).toBeGreaterThan(1.25);
    expect(h / 1800).toBeLessThan(1.35);
    expect(reachHeight(male, rig, 'L')).toBeCloseTo(h, 0);
    // Frauen: etwas kürzere Arme
    const hf = reachHeight(female)!;
    expect(hf / 1671).toBeGreaterThan(1.2);
    expect(hf / 1671).toBeLessThan(1.35);
    // Arm wirklich senkrecht und gestreckt: Fingerspitze über der Schulter, Arm ≈ volle Länge
    const posed = poseSkeleton(rig, reachUp('R', 1, rig));
    const sh = posedJoint(rig, posed, 'upperarm.R').head;
    const tip = posedJoint(rig, posed, 'hand.R').tail;
    const len = (['upperarm.R', 'lowerarm.R', 'hand.R'] as const).reduce((s, b) => s + dist(rig.byName[b].head, rig.byName[b].tail), 0);
    expect(Math.hypot(tip[0] - sh[0], tip[2] - sh[2])).toBeLessThan(0.1 * len);
    expect(tip[1] - sh[1]).toBeGreaterThan(0.97 * len);
    // Füße bleiben am Boden
    expect(Math.abs(posedBounds(rig, reachUp('R', 1, rig), [...footBones('L'), ...footBones('R')]).min[1])).toBeLessThan(3);
    // t = 0 → Ruhe
    expect(maxDiff(poseVertices(male, rig, reachUp('R', 0, rig)), male.positions)).toBeLessThan(1e-3);
  });

  it('Gehzyklus: Füße bleiben am Boden, Becken schwingt leicht auf und ab, Schwungbein hebt ab', () => {
    for (const [f, r] of [
      [male, rig],
      [female, frig],
    ] as [FittedHuman, HumanRig][]) {
      let minOff = Infinity;
      let maxOff = -Infinity;
      for (let k = 0; k < 40; k++) {
        const pose = walkCycle(k / 40, { rig: r });
        const l = posedBounds(r, pose, footBones('L')).min[1];
        const rr = posedBounds(r, pose, footBones('R')).min[1];
        // tiefster Fußpunkt auf dem Boden (± wenige mm), kein Fuß im Boden
        expect(Math.min(l, rr)).toBeGreaterThan(-5);
        expect(Math.min(l, rr)).toBeLessThan(5);
        minOff = Math.min(minOff, pose.offset![1]);
        maxOff = Math.max(maxOff, pose.offset![1]);
      }
      // leichtes Auf und Ab (Becken), unter Standhöhe
      expect(maxOff - minOff).toBeGreaterThan(10);
      expect(maxOff - minOff).toBeLessThan(60);
      expect(maxOff).toBeLessThan(5);
      // Fersenaufsatz bei Phase 0: beide Füße am Boden (Doppelstand); Schwungbein in der Mitte der Schwungphase frei
      const hs = walkCycle(0, { rig: r });
      expect(posedBounds(r, hs, footBones('L')).min[1]).toBeLessThan(5);
      expect(posedBounds(r, hs, footBones('R')).min[1]).toBeLessThan(5);
      const swing = walkCycle(0.72, { rig: r });
      expect(posedBounds(r, swing, footBones('L')).min[1]).toBeGreaterThan(15);
      // Schrittlänge plausibel (Periode = zwei Schritte)
      const stride = walkStride(r);
      expect(stride / f.achieved.heightMm).toBeGreaterThan(0.5);
      expect(stride / f.achieved.heightMm).toBeLessThan(0.85);
    }
    // periodisch
    const a = walkCycle(0.3, { rig });
    const b = walkCycle(1.3, { rig });
    for (const n of BONE_NAMES) for (let k = 0; k < 4; k++) expect(a.rotations![n]?.[k] ?? 0).toBeCloseTo(b.rotations![n]?.[k] ?? 0, 9);
    for (let k = 0; k < 3; k++) expect(a.offset![k]).toBeCloseTo(b.offset![k]!, 6);
  });

  it('Ducken: großer Mensch passt unter eine Tür von 2010 mm, Füße bleiben am Boden', () => {
    const tall = fitHuman(assets.male, humanSpecFromBody({ heightMm: 2100 }));
    const trig = humanRig(tall)!;
    const clearance = 2010 - 30;
    const t = duckFor(trig, clearance)!;
    expect(t).toBeGreaterThan(0.2);
    expect(t).toBeLessThan(1);
    const pose = duck(t, trig);
    expect(headTopY(trig, pose)).toBeLessThanOrEqual(clearance + 0.5);
    expect(headTopY(trig, duck(Math.max(0, t - 0.05), trig))).toBeGreaterThan(clearance);
    expect(Math.abs(posedBounds(trig, pose, [...footBones('L'), ...footBones('R')]).min[1])).toBeLessThan(3);
    // Wer kleiner ist, muss nicht ducken
    expect(duckFor(rig, clearance)).toBe(0);
    expect(headTopY(rig, duck(0, rig))).toBeCloseTo(1800, 0);
  });

  it('Kopfneigung und Blickkontakt: Blick zeigt auf das Ziel', () => {
    const gaze = (pose: Pose, r: HumanRig) => {
      const posed = poseSkeleton(r, pose);
      const h = r.byName.head.index * 4;
      return quatRotate([posed.rotation[h]!, posed.rotation[h + 1]!, posed.rotation[h + 2]!, posed.rotation[h + 3]!], [1, 0, 0]);
    };
    const up = gaze(headTilt(0.3, 0), rig);
    expect(up[1]).toBeCloseTo(Math.sin(0.3), 2);
    const left = gaze(headTilt(0, 0.4), rig);
    expect(left[2]).toBeCloseTo(-Math.sin(0.4), 2);
    // Blickkontakt beim Gehen: Augenmitte → Ziel
    const target = [900, 1400, 400];
    const pose = lookAt(rig, walkCycle(0.3, { rig }), target);
    const posed = poseSkeleton(rig, pose);
    const mid = [0, 1, 2].map((k) => (rig.eyes[0]![k]! + rig.eyes[1]![k]!) / 2);
    const eye = posePoint(rig, posed, 'head', mid);
    const g = gaze(pose, rig);
    const d = [target[0]! - eye[0], target[1]! - eye[1], target[2]! - eye[2]];
    const cos = (g[0] * d[0]! + g[1] * d[1]! + g[2] * d[2]!) / Math.hypot(...d);
    expect(Math.acos(Math.min(1, cos)) / DEG).toBeLessThan(1.5);
  });

  it('Überblenden und Schichten', () => {
    const a = walkCycle(0.2);
    const b = duck(0.6);
    const q = (p: Pose, n: BoneName) => p.rotations?.[n] ?? [0, 0, 0, 1];
    for (const n of ['upperleg.L', 'spine'] as const) {
      const b0 = q(blendPoses(a, b, 0), n);
      const b1 = q(blendPoses(a, b, 1), n);
      for (let k = 0; k < 4; k++) {
        expect(b0[k]).toBeCloseTo(q(a, n)[k]!, 9);
        expect(b1[k]).toBeCloseTo(q(b, n)[k]!, 9);
      }
    }
    expect(blendPoses(turn(0), turn(1), 0.25).yaw).toBeCloseTo(0.25, 12);
    const c = combinePoses(a, headTilt(0.2, 0));
    const expected = quatMul(q(a, 'head'), q(headTilt(0.2, 0), 'head'));
    for (let k = 0; k < 4; k++) expect(q(c, 'head')[k]).toBeCloseTo(expected[k]!, 12);
    // Bodenkontakt nach dem Schichten neu herstellen
    const grounded = groundPose(rig, combinePoses(duck(0.5), turn(1)));
    expect(soleMinY(rig, grounded)).toBeCloseTo(0, 6);
    expect(rotY(0)).toEqual([0, 0, 0, 1]);
  });
});
