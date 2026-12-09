/**
 * Schnittfläche in einer waagerechten Ebene (Deckfläche der auf die Füße zugeschnittenen Körper).
 */
import { describe, expect, it } from 'vitest';
import { convexHull, legSections } from '@/rendering/human/crossSection';

describe('Schnittfläche', () => {
  it('konvexe Hülle ohne innere Punkte', () => {
    const hull = convexHull([
      [0, 0],
      [2, 0],
      [2, 2],
      [0, 2],
      [1, 1],
      [1, 0],
    ]);
    expect(hull).toHaveLength(4);
    expect(hull).toEqual(expect.arrayContaining([[0, 0], [2, 0], [2, 2], [0, 2]]));
  });

  it('Schnitt zweier senkrechter Prismen („Beine“) ergibt je Seite deren Querschnitt', () => {
    // Zwei Vierkantröhren von y = 0 bis y = 100, links (z < 0) und rechts (z > 0), Querschnitt 40 × 30 mm
    const pos: number[] = [];
    const idx: number[] = [];
    const tube = (cz: number) => {
      const base = pos.length / 3;
      const ring = [
        [-20, cz - 15],
        [20, cz - 15],
        [20, cz + 15],
        [-20, cz + 15],
      ];
      for (const y of [0, 100]) for (const [x, z] of ring) pos.push(x!, y, z!);
      for (let i = 0; i < 4; i++) {
        const a = base + i;
        const b = base + ((i + 1) % 4);
        idx.push(a, b, b + 4, a, b + 4, a + 4);
      }
    };
    tube(-100);
    tube(100);
    const s = legSections(new Float32Array(pos), new Uint16Array(idx), pos.length / 3, 60);
    for (const [hull, cz] of [
      [s.L, -100],
      [s.R, 100],
    ] as const) {
      const xs = hull.map((p) => p[0]);
      const zs = hull.map((p) => p[1]);
      expect(Math.min(...xs)).toBeCloseTo(-20, 6);
      expect(Math.max(...xs)).toBeCloseTo(20, 6);
      expect(Math.min(...zs)).toBeCloseTo(cz - 15, 6);
      expect(Math.max(...zs)).toBeCloseTo(cz + 15, 6);
    }
    // Ebene oberhalb: kein Schnitt
    expect(legSections(new Float32Array(pos), new Uint16Array(idx), pos.length / 3, 150)).toEqual({ L: [], R: [] });
  });
});
