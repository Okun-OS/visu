import { describe, expect, it } from 'vitest';
import { backToBackTouching, rearProfile } from '@/domain/comparison/arrangement';
import {
  angleDelta,
  backToBackContact,
  backToBackPlan,
  doorDuckShare,
  doorPlan,
  egoView,
  encounterPlan,
  gaze,
  growHeight,
  growStartMm,
  handState,
  headingYaw,
  makePath,
  measureDuration,
  measureSchedule,
  motionAt,
  movesEnd,
  pathAt,
  perspectiveDistance,
  relocationMoves,
  walkDistance,
  walkDuration,
  walkInPlan,
  walkTo,
  wrapAngle,
  type Move,
  type Spot,
} from '@/domain/comparison/choreography';
import { BAREFOOT, type Feet } from '@/domain/comparison/stand';

const DEG = Math.PI / 180;

/** Dichtes Abtasten: größter Abstand zweier Personen-Mittelpunkte unterschritten? */
function minDistance(a: Move[], b: Move[], until: number, fa: Spot, fb: Spot): number {
  let m = Infinity;
  for (let t = 0; t <= until; t += 0.02) {
    const p = motionAt(a, t, fa);
    const q = motionAt(b, t, fb);
    m = Math.min(m, Math.hypot(p.x - q.x, p.z - q.z));
  }
  return m;
}

describe('Choreografie: Winkel und Wege', () => {
  it('Blickrichtung passt zu placePoint (lokales +X → Welt (cos, −sin))', () => {
    expect(headingYaw(1, 0)).toBeCloseTo(0);
    expect(headingYaw(0, 1)).toBeCloseTo(-Math.PI / 2);
    expect(headingYaw(0, -1)).toBeCloseTo(Math.PI / 2);
    expect(Math.abs(headingYaw(-1, 0))).toBeCloseTo(Math.PI);
    expect(wrapAngle(3 * Math.PI)).toBeCloseTo(Math.PI);
    expect(angleDelta(0, Math.PI, -1)).toBeCloseTo(-Math.PI);
    expect(angleDelta(170 * DEG, -170 * DEG)).toBeCloseTo(20 * DEG);
  });

  it('Weg: Länge, Punkte, rückwärts entgegen der Bewegung, Gangstrecke rückwärts negativ', () => {
    const p = makePath(
      [
        { x: 0, z: 0 },
        { x: 1000, z: 0 },
        { x: 1000, z: 1000 },
        { x: 0, z: 1000 },
      ],
      [false, false, true],
    );
    expect(p.length).toBe(3000);
    const mid = pathAt(p, 500);
    expect(mid.x).toBe(500);
    expect(mid.z).toBeCloseTo(0);
    expect(mid.yaw).toBeCloseTo(0);
    const second = pathAt(p, 1500);
    expect(second.yaw).toBeCloseTo(-Math.PI / 2);
    // Dritter Abschnitt geht nach −X, rückwärts: Blick nach +X
    const third = pathAt(p, 2500);
    expect(third.x).toBeCloseTo(500);
    expect(wrapAngle(third.yaw)).toBeCloseTo(0);
    expect(third.gait).toBeCloseTo(2000 - 500);
    // An der Ecke weich überblendet (zwischen beiden Richtungen)
    const corner = pathAt(p, 1000);
    expect(corner.yaw).toBeLessThan(0);
    expect(corner.yaw).toBeGreaterThan(-Math.PI / 2);
  });

  it('Gehen mit Anfahren/Abbremsen endet exakt am Ziel, Strecke monoton', () => {
    for (const L of [80, 400, 5000]) {
      const T = walkDuration(L, 1350);
      let prev = -1;
      for (let t = 0; t <= T; t += T / 50) {
        const s = walkDistance(L, 1350, t);
        expect(s).toBeGreaterThanOrEqual(prev - 1e-9);
        prev = s;
      }
      expect(walkDistance(L, 1350, T)).toBe(L);
      expect(walkDistance(L, 1350, T + 1)).toBe(L);
    }
  });

  it('walkTo: drehen, gehen, am Ziel zur Kamera drehen; Endzustand exakt', () => {
    const moves = walkTo({ x: 0, z: -2000, yaw: -Math.PI / 2 }, [{ x: 0, z: 0 }], { start: 0.5, finalYaw: 0 });
    expect(moves.map((m) => m.kind)).toEqual(['walk', 'turn']);
    const end = motionAt(moves, movesEnd(moves) + 1);
    expect(end).toMatchObject({ x: 0, z: 0, moving: false, amp: 0 });
    expect(end.yaw).toBeCloseTo(0);
    const before = motionAt(moves, 0);
    expect(before).toMatchObject({ x: 0, z: -2000, moving: false });
    const walking = motionAt(moves, 1.5);
    expect(walking.moving).toBe(true);
    expect(walking.amp).toBeGreaterThan(0.3);
    expect(walking.z).toBeGreaterThan(-2000);
  });
});

describe('Choreografie: Einlaufen und Umstellen', () => {
  const slots: Spot[] = [600, 0, -600].map((z) => ({ x: 0, z, yaw: 0 }));

  it('Einlaufen: von rechts (kleineres z), der weiteste zuerst, alle enden exakt am Platz mit Blick nach vorne', () => {
    const plan = walkInPlan(slots);
    expect(plan.moves).toHaveLength(3);
    const starts = plan.moves.map((m) => m[0]!.start);
    expect(starts[0]).toBeLessThan(starts[1]!);
    expect(starts[1]).toBeLessThan(starts[2]!);
    plan.moves.forEach((m, i) => {
      const s0 = motionAt(m, 0, slots[i]);
      expect(s0.z).toBeLessThan(-600 - 1500);
      const end = motionAt(m, plan.duration, slots[i]);
      expect(end.x).toBeCloseTo(0);
      expect(end.z).toBeCloseTo(slots[i]!.z);
      expect(end.yaw).toBeCloseTo(0);
    });
    expect(plan.duration).toBeGreaterThan(2);
    // Niemand läuft in einen anderen hinein (Abstand der Mittelpunkte ≥ 450 mm, sobald beide unterwegs sind)
    expect(minDistance(plan.moves[0]!, plan.moves[1]!, plan.duration, slots[0]!, slots[1]!)).toBeGreaterThan(450);
    expect(minDistance(plan.moves[1]!, plan.moves[2]!, plan.duration, slots[1]!, slots[2]!)).toBeGreaterThan(450);
  });

  it('Umstellen: kurze Strecken gleiten, Platztausch über getrennte Bahnen vor der Reihe, Ankunft mit Blick nach vorne', () => {
    expect(relocationMoves({ x: 0, z: 0, yaw: 0 }, { x: 0, z: 0, yaw: 0 })).toEqual([]);
    const glide = relocationMoves({ x: 0, z: 0, yaw: 0 }, { x: 0, z: 120, yaw: 0 });
    expect(glide.map((m) => m.kind)).toEqual(['glide']);
    const a = relocationMoves({ x: 0, z: 600, yaw: 0 }, { x: 0, z: -600, yaw: 0 });
    const b = relocationMoves({ x: 0, z: -600, yaw: 0 }, { x: 0, z: 600, yaw: 0 });
    expect(a.some((m) => m.kind === 'walk')).toBe(true);
    for (const [m, to] of [
      [a, -600],
      [b, 600],
    ] as const) {
      const end = motionAt(m, movesEnd(m) + 0.1);
      expect(end.z).toBeCloseTo(to);
      expect(end.x).toBeCloseTo(0);
      expect(wrapAngle(end.yaw)).toBeCloseTo(0);
    }
    // Getrennte Bahnen: die Tauschenden kommen sich nicht zu nahe
    const until = Math.max(movesEnd(a), movesEnd(b));
    expect(minDistance(a, b, until, { x: 0, z: 600, yaw: 0 }, { x: 0, z: -600, yaw: 0 })).toBeGreaterThan(350);
    // Wer tauscht, tritt nach vorne heraus (sichtbar)
    let maxX = 0;
    for (let t = 0; t < until; t += 0.05) maxX = Math.max(maxX, motionAt(a, t).x);
    expect(maxX).toBeGreaterThan(300);
  });
});

describe('Choreografie: Paar-Szenen', () => {
  it('Rücken an Rücken: Endstellung exakt die Berührung, vorher zugewandt mit Abstand, dann rückwärts', () => {
    const A: Spot = { x: 3000, z: 0, yaw: 0 };
    const B: Spot = { x: 3000 - 290, z: 0, yaw: Math.PI };
    const plan = backToBackPlan(A, B);
    const [ma, mb] = plan.moves;
    const ea = motionAt(ma, plan.contact + 0.01);
    const eb = motionAt(mb, plan.contact + 0.01);
    expect(ea.x).toBeCloseTo(A.x, 6);
    expect(eb.x).toBeCloseTo(B.x, 6);
    expect(wrapAngle(ea.yaw)).toBeCloseTo(0);
    expect(Math.abs(wrapAngle(eb.yaw))).toBeCloseTo(Math.PI);
    // Vor dem Umdrehen: eine Zeit lang einander zugewandt (A blickt zu B, also nach −X) mit Abstand
    let faced = 0;
    for (let t = 0; t < plan.contact; t += 0.05) {
      const s = motionAt(ma, t);
      const q = motionAt(mb, t);
      if (!s.moving && Math.cos(s.yaw) < -0.99 && Math.cos(q.yaw) > 0.99 && s.x - q.x > 290 + 2 * 300) faced += 0.05;
    }
    expect(faced).toBeGreaterThan(0.2);
    // Hand gleitet nach der Berührung, Beschriftung zuletzt
    expect(handState(0).visible).toBe(0);
    expect(handState(10)).toEqual({ visible: 1, along: 1, label: 1 });
    expect(plan.duration).toBeGreaterThan(plan.contact);
  });

  it('Begegnung im Gesprächsabstand; Blickwinkel aus den Augenpositionen', () => {
    const plan = encounterPlan({ x: 3000, z: 0 }, { x: 1, z: 0 });
    const ea = motionAt(plan.moves[0], plan.duration);
    const eb = motionAt(plan.moves[1], plan.duration);
    expect(ea.x - eb.x).toBeCloseTo(1050);
    expect(Math.cos(ea.yaw)).toBeCloseTo(-1);
    expect(Math.cos(eb.yaw)).toBeCloseTo(1);
    const g = gaze([0, 1500, 0], [1000, 1600, 0]);
    expect(g.angle / DEG).toBeCloseTo(5.71, 2);
    expect(g.riseMm).toBe(100);
  });

  it('Berührung „Rücken an Rücken“ wie die statische Anordnung (gleiche Rechnung)', () => {
    const block = (x0: number) => {
      const pos: number[] = [];
      for (let y = 0; y < 1800; y += 20) for (let z = -150; z <= 150; z += 15) pos.push(x0 + Math.sin(y / 300) * 20, y, z);
      return new Float32Array(pos);
    };
    const pa = block(-120);
    const pb = block(-140);
    const ra = rearProfile(pa, pa.length / 3);
    const rb = rearProfile(pb, pb.length / 3);
    const feet: Feet = { L: { heel: [-100, 0, -80], toe: [150, 0, -80], minZ: -120, maxZ: -40 }, R: { heel: [-100, 0, 80], toe: [150, 0, 80], minZ: 40, maxZ: 120 } };
    const foot = { backX: -160, halfWidthZ: 150, tipX: 200 };
    const c = backToBackContact({ rear: ra, foot, feet, stand: BAREFOOT }, { rear: rb, foot, feet, stand: BAREFOOT });
    const ref = backToBackTouching(ra, rb, [foot, foot]);
    expect(c[0]).toEqual(ref[0]);
    expect(c[1].x).toBeLessThanOrEqual(ref[1].x);
    expect(c[1].yaw).toBe(Math.PI);
  });
});

describe('Choreografie: Tür, Wachsen, Messlatte', () => {
  it('Tür: nächste Person zuerst, durch die Türebene, zurück mit Blick nach vorne', () => {
    const slots: Spot[] = [900, 300, -300].map((z) => ({ x: 0, z, yaw: 0 }));
    const doorZ = -1500;
    const plan = doorPlan(slots, doorZ);
    expect(plan.order).toEqual([2, 1, 0]);
    for (let i = 0; i < 3; i++) {
      let crossed = false;
      for (let t = 0; t < plan.duration; t += 0.03) {
        const s = motionAt(plan.moves[i]!, t, slots[i]);
        if (Math.abs(s.z - doorZ) < 1 && Math.abs(s.x) < 50) crossed = true;
      }
      expect(crossed).toBe(true);
      const end = motionAt(plan.moves[i]!, plan.duration + 1, slots[i]);
      expect(end.z).toBeCloseTo(slots[i]!.z);
      expect(wrapAngle(end.yaw)).toBeCloseTo(0);
    }
    expect(doorDuckShare({ x: 0, z: doorZ }, doorZ)).toBe(1);
    expect(doorDuckShare({ x: 900, z: doorZ }, doorZ)).toBe(0);
    expect(doorDuckShare({ x: 0, z: 0 }, doorZ)).toBe(0);
  });

  it('Wachsen: gleiche Startgröße für alle, Ende exakt die wahre Größe (Maßstab 1)', () => {
    const hs = [1600, 1800, 2000];
    const h0 = growStartMm(hs);
    expect(h0).toBe(720);
    for (const H of hs) {
      expect(growHeight(H, h0, 0).heightMm).toBe(h0);
      expect(growHeight(H, h0, 0).scale).toBeCloseTo(h0 / H);
      expect(growHeight(H, h0, 1)).toEqual({ heightMm: H, scale: 1 });
    }
    // Gleichzeitig: bei gleichem k gleicher Anteil des Weges
    expect(growHeight(2000, h0, 0.5).heightMm - h0).toBeCloseTo((2000 - h0) / 2);
  });

  it('Messlatte: nacheinander, jede Latte landet vor dem Hochzählen', () => {
    const s = measureSchedule(3);
    expect(s[0]!.drop).toBeLessThan(s[1]!.drop);
    for (const x of s) {
      expect(x.land).toBeGreaterThan(x.drop);
      expect(x.counted).toBeGreaterThan(x.land);
    }
    expect(measureDuration(3)).toBeGreaterThan(s[2]!.counted);
    expect(measureDuration(0)).toBe(0);
  });
});

describe('Choreografie: Ego-Perspektive', () => {
  it('Kamera mittig vor der Reihe auf Augenhöhe, Abstand so, dass die Reihe ins Bild passt', () => {
    const v = egoView({ minZ: -2000, maxZ: 2000, frontX: 200 }, 1650, { aspect: 16 / 9, fovDeg: 50 });
    expect(v.eye[1]).toBe(1650);
    expect(v.target[1]).toBe(1650);
    expect(v.eye[2]).toBe(0);
    const hfov = 2 * Math.atan(Math.tan(25 * DEG) * (16 / 9));
    expect(Math.atan((2000 + 350) / v.distanceMm)).toBeCloseTo(hfov / 2, 6);
    const near = egoView({ minZ: -100, maxZ: 100, frontX: 0 }, 1500, { aspect: 1.5, fovDeg: 50 });
    expect(near.distanceMm).toBe(1800);
  });

  it('Perspektive passend zur orthografischen Ansicht (gleiche Bildhöhe im Zielpunkt)', () => {
    const d = perspectiveDistance(2000, 50);
    expect(2 * d * Math.tan(25 * DEG)).toBeCloseTo(2000, 6);
  });
});
