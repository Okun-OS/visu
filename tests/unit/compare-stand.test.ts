/**
 * Schuhe und Podest im Ganzkörper-Vergleich: wirksame Höhe, „Auf Augenhöhe bringen“, Sohlen-/Podest-Umriss,
 * Anhebung in der Platzierung und „Rücken an Rücken“ mit unterschiedlich hoch stehenden Personen.
 */
import { describe, expect, it } from 'vitest';
import { backToBackTouching, liftedRearProfile, placePoint, REAR_BIN_Y_MM, REAR_BIN_Z_MM } from '@/domain/comparison/arrangement';
import {
  BAREFOOT,
  effectiveHeightMm,
  eyeLevelPodiums,
  feetBox,
  footwearMm,
  formatStandAdd,
  groundSpanX,
  MAX_FOOTWEAR_MM,
  MAX_PODIUM_MM,
  PODIUM_MARGIN_MM,
  podiumBlock,
  podiumMm,
  sanitizeStand,
  soleBlocks,
  standBlocks,
  standHalfWidthZ,
  standOffsetMm,
  standParts,
  STEP_MM,
  walkingHeightMm,
  type Feet,
  type PersonStand,
} from '@/domain/comparison/stand';

const FEET: Feet = {
  L: { heel: [-60, 5, -110], toe: [200, 8, -130], minZ: -170, maxZ: -60 },
  R: { heel: [-62, 5, 110], toe: [198, 8, 130], minZ: 60, maxZ: 172 },
};

describe('Schuhe und Podest: Höhen', () => {
  it('Voreinstellungen: barfuß 0, Sneaker +30 mm, Absatz +80 mm, Stufe 170 mm', () => {
    expect(footwearMm(BAREFOOT)).toBe(0);
    expect(footwearMm({ footwear: 'sneaker', podium: 'none' })).toBe(30);
    expect(footwearMm({ footwear: 'heels', podium: 'none' })).toBe(80);
    expect(podiumMm({ footwear: 'barefoot', podium: 'step' })).toBe(STEP_MM);
    expect(STEP_MM).toBe(170);
    expect(podiumMm(BAREFOOT)).toBe(0);
    expect(standOffsetMm(undefined)).toBe(0);
  });

  it('Eigene Höhen gelten nur bei „eigene Höhe“ und werden begrenzt', () => {
    expect(footwearMm({ footwear: 'custom', footwearCustomMm: 55, podium: 'none' })).toBe(55);
    expect(footwearMm({ footwear: 'sneaker', footwearCustomMm: 55, podium: 'none' })).toBe(30);
    expect(footwearMm({ footwear: 'custom', footwearCustomMm: 9999, podium: 'none' })).toBe(MAX_FOOTWEAR_MM);
    expect(footwearMm({ footwear: 'custom', podium: 'none' })).toBe(0);
    expect(podiumMm({ footwear: 'barefoot', podium: 'custom', podiumCustomMm: 123.44 })).toBe(123.4);
    expect(podiumMm({ footwear: 'barefoot', podium: 'custom', podiumCustomMm: -5 })).toBe(0);
    expect(podiumMm({ footwear: 'barefoot', podium: 'custom', podiumCustomMm: 1e6 })).toBe(MAX_PODIUM_MM);
  });

  it('Wirksame Höhe = Körpergröße + Schuhe + Podest; beim Gehen ohne Podest', () => {
    const heelsOnStep: PersonStand = { footwear: 'heels', podium: 'step' };
    expect(effectiveHeightMm(1780, { footwear: 'heels', podium: 'none' })).toBe(1860);
    expect(effectiveHeightMm(1780, heelsOnStep)).toBe(1780 + 80 + 170);
    expect(walkingHeightMm(1780, heelsOnStep)).toBe(1860);
    expect(effectiveHeightMm(1650, undefined)).toBe(1650);
  });

  it('Gespeicherte Werte werden bereinigt', () => {
    expect(sanitizeStand(null)).toEqual(BAREFOOT);
    expect(sanitizeStand('heels')).toEqual(BAREFOOT);
    expect(sanitizeStand({ footwear: 'stilts', podium: 'tower' })).toEqual({ footwear: 'barefoot', podium: 'none' });
    expect(sanitizeStand({ footwear: 'custom', footwearCustomMm: Number.NaN, podium: 'custom', podiumCustomMm: 2e4 })).toEqual({
      footwear: 'custom',
      footwearCustomMm: 0,
      podium: 'custom',
      podiumCustomMm: MAX_PODIUM_MM,
    });
  });

  it('Bestandteile und Kurzform der Zuschläge', () => {
    expect(standParts(BAREFOOT)).toEqual([]);
    expect(standParts({ footwear: 'heels', podium: 'step' })).toEqual([
      { kind: 'footwear', footwear: 'heels', mm: 80 },
      { kind: 'podium', mm: 170 },
    ]);
    // Eigene Höhe 0 zählt nicht
    expect(standParts({ footwear: 'custom', footwearCustomMm: 0, podium: 'none' })).toEqual([]);
    expect(formatStandAdd(80, 'cm')).toBe('8 cm');
    expect(formatStandAdd(25, 'cm')).toBe('2,5 cm');
    expect(formatStandAdd(80, 'mm')).toBe('80 mm');
    expect(formatStandAdd(80, 'in')).toBe('3,1 in');
  });
});

describe('Auf Augenhöhe bringen', () => {
  it('Die Person mit den tieferen Augen bekommt ein Podest um genau die Differenz', () => {
    const r = eyeLevelPodiums({ id: 'a', eyeMm: 1662.4, stand: BAREFOOT }, { id: 'b', eyeMm: 1541.1, stand: BAREFOOT });
    expect(r.lowerId).toBe('b');
    expect(r.podiumMm).toBe(121.3);
    expect(r.stands[0]).toEqual({ footwear: 'barefoot', podium: 'none' });
    expect(r.stands[1]).toEqual({ footwear: 'barefoot', podium: 'custom', podiumCustomMm: 121.3 });
    expect(r.eyeMm).toBeCloseTo(1662.4, 6);
    expect(r.matched).toBe(true);
    // Danach gleiche Augenhöhe ab Boden (auf 0,1 mm)
    expect(Math.abs(1662.4 + standOffsetMm(r.stands[0]) - (1541.1 + standOffsetMm(r.stands[1])))).toBeLessThan(0.051);
  });

  it('Schuhe zählen mit; ein vorhandenes Podest der höheren Person entfällt; wiederholbar', () => {
    const a = { id: 'a', eyeMm: 1660, stand: { footwear: 'barefoot', podium: 'step' } as PersonStand };
    const b = { id: 'b', eyeMm: 1540, stand: { footwear: 'heels', podium: 'none' } as PersonStand };
    const r = eyeLevelPodiums(a, b);
    expect(r.lowerId).toBe('b');
    expect(r.podiumMm).toBe(40);
    expect(r.stands[0].podium).toBe('none');
    expect(r.stands[1]).toEqual({ footwear: 'heels', podium: 'custom', podiumCustomMm: 40 });
    const again = eyeLevelPodiums({ ...a, stand: r.stands[0] }, { ...b, stand: r.stands[1] });
    expect(again.stands).toEqual(r.stands);
    // Absatz bei der größeren Person vergrößert das Podest der kleineren
    const r2 = eyeLevelPodiums({ id: 'a', eyeMm: 1660, stand: { footwear: 'heels', podium: 'none' } }, { id: 'b', eyeMm: 1540, stand: BAREFOOT });
    expect(r2.podiumMm).toBe(200);
  });

  it('Gleiche Augenhöhe: kein Podest; Obergrenze wird gemeldet', () => {
    const r = eyeLevelPodiums({ id: 'a', eyeMm: 1600.2, stand: BAREFOOT }, { id: 'b', eyeMm: 1600, stand: { footwear: 'barefoot', podium: 'step' } });
    expect(r.lowerId).toBeNull();
    expect(r.stands.map((s) => s.podium)).toEqual(['none', 'none']);
    const far = eyeLevelPodiums({ id: 'a', eyeMm: 4000, stand: BAREFOOT }, { id: 'b', eyeMm: 1000, stand: BAREFOOT });
    expect(far.podiumMm).toBe(MAX_PODIUM_MM);
    expect(far.matched).toBe(false);
  });
});

describe('Sohlen und Podest: Umriss', () => {
  it('Podest umfasst beide Füße mit Rand und steht am Boden', () => {
    const f = feetBox(FEET);
    expect(f).toEqual({ minX: -62, maxX: 200, minZ: -170, maxZ: 172 });
    expect(podiumBlock(FEET, 0)).toBeNull();
    const p = podiumBlock(FEET, 170)!;
    expect(p.min).toEqual([-62 - PODIUM_MARGIN_MM.back, 0, -170 - PODIUM_MARGIN_MM.side]);
    expect(p.max).toEqual([200 + PODIUM_MARGIN_MM.front, 170, 172 + PODIUM_MARGIN_MM.side]);
  });

  it('Sneaker: ein Sohlenblock je Fuß unter dem ganzen Fuß, auf dem Podest', () => {
    const soles = soleBlocks(FEET, { footwear: 'sneaker', podium: 'step' });
    expect(soles).toHaveLength(2);
    for (const s of soles) {
      expect(s.part).toBe('sole');
      expect(s.min[1]).toBe(170);
      expect(s.max[1]).toBe(200);
    }
    // Linker Fuß: Ferse bis Zehenspitze mit Überstand
    expect(soles[0]!.min[0]).toBeLessThan(-60);
    expect(soles[0]!.max[0]).toBeGreaterThan(200);
    expect(soleBlocks(FEET, BAREFOOT)).toEqual([]);
  });

  it('Absatzschuhe: dünne Sohle direkt unter dem Fuß, hoher Absatz unter der Ferse', () => {
    const blocks = soleBlocks(FEET, { footwear: 'heels', podium: 'none' });
    expect(blocks.map((b) => b.part)).toEqual(['sole', 'heel', 'sole', 'heel']);
    const [sole, heel] = blocks;
    expect(sole!.max[1]).toBe(80);
    expect(sole!.max[1] - sole!.min[1]).toBeLessThanOrEqual(12);
    expect(heel!.min[1]).toBe(0);
    expect(heel!.max[1]).toBe(sole!.min[1]);
    // Absatz nur hinten am Fuß, schmaler als der Fuß
    expect(heel!.max[0]).toBeLessThan(0.3 * (200 - -60) + -60 + 1);
    expect(heel!.max[2] - heel!.min[2]).toBeLessThan(-60 - -170);
  });

  it('Belegter Bereich am Boden und seitliche Breite', () => {
    expect(groundSpanX(FEET, BAREFOOT)).toEqual({ minX: -62, maxX: 200 });
    expect(groundSpanX(FEET, { footwear: 'barefoot', podium: 'step' })).toEqual({ minX: -62 - PODIUM_MARGIN_MM.back, maxX: 200 + PODIUM_MARGIN_MM.front });
    expect(standHalfWidthZ(FEET, BAREFOOT)).toBe(0);
    expect(standHalfWidthZ(FEET, { footwear: 'barefoot', podium: 'step' })).toBe(172 + PODIUM_MARGIN_MM.side);
    expect(standBlocks(FEET, { footwear: 'sneaker', podium: 'step' })).toHaveLength(3);
  });
});

describe('Anhebung in der Anordnung', () => {
  it('placePoint hebt um placement.y an', () => {
    expect(placePoint({ x: 10, z: 0, yaw: 0, y: 80 }, [5, 1000, 0])).toEqual([15, 1080, 0]);
    expect(placePoint({ x: 10, z: 0, yaw: 0 }, [5, 1000, 0])[1]).toBe(1000);
  });

  /** Rückenprofil eines Quader-„Körpers“: hinterster Punkt `back` über die Höhe 0 … h, Breite ±w. */
  function slab(back: number, h: number, w: number, extra: { y0: number; y1: number; back: number }[] = []): Map<number, number> {
    const m = new Map<number, number>();
    for (let iy = 0; iy * REAR_BIN_Y_MM < h; iy++)
      for (let iz = Math.floor(-w / REAR_BIN_Z_MM); iz * REAR_BIN_Z_MM < w; iz++) {
        const y = iy * REAR_BIN_Y_MM;
        const e = extra.find((x) => y >= x.y0 && y < x.y1);
        m.set(iy * 4096 + iz + 2048, e ? e.back : back);
      }
    return m;
  }
  const FOOT = { backX: -100, halfWidthZ: 200, tipX: 200 };

  it('Rücken an Rücken: Berührung in Welthöhen, Podest ragt nicht in den anderen Körper', () => {
    // A: Gesäß (−150) nur zwischen 800 und 1000 mm, sonst −100. B wie A.
    const body = () => slab(-100, 1800, 150, [{ y0: 800, y1: 1000, back: -150 }]);
    const same = backToBackTouching(body(), body(), [FOOT, FOOT]);
    expect(same[1].x).toBeCloseTo(-300, 9);
    // B 300 mm höher: Gesäß von B (Welt 1100–1300) trifft auf A bei −100 → Abstand −250
    const lifted = backToBackTouching(liftedRearProfile(body(), 0), liftedRearProfile(body(), 300), [FOOT, FOOT]);
    expect(lifted[1].x).toBeCloseTo(-250, 9);
    // Mit Podest unter B, dessen Rückseite weit hinten liegt (−200, bis 300 mm hoch): Podest stößt an A (−100) → −300
    const withPodium = backToBackTouching(
      liftedRearProfile(body(), 0),
      liftedRearProfile(body(), 300, [{ min: [-200, 0, -200], max: [260, 300, 200] }]),
      [FOOT, FOOT],
    );
    expect(withPodium[1].x).toBeCloseTo(-300, 9);
    // Ein Podest, dessen Rückseite vor dem Körper liegt, ändert nichts
    const shallow = backToBackTouching(liftedRearProfile(body(), 0), liftedRearProfile(body(), 300, [{ min: [-90, 0, -200], max: [260, 300, 200] }]), [FOOT, FOOT]);
    expect(shallow[1].x).toBeCloseTo(-250, 9);
  });
});
