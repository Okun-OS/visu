/**
 * Aufstellung im Vergleich: Reihenfolge, Platztausch, Sortieren, Fußraster und versetzte Beschriftungen.
 */
import { describe, expect, it } from 'vitest';
import { applyOrder, bestColumns, feetGrid, MAX_COMPARE, moveSlot, orderByValue, staggerLevels, type FeetFootprint } from '@/domain/comparison/lineup';
import { ComparisonSchema } from '@/domain/comparison/comparison';
import { EXAMPLE_PEOPLE } from '@/domain/measurement/examples';
import { SERIES_DARK, SERIES_LIGHT, seriesColor } from '@/rendering/palette';

describe('Reihenfolge der Personen', () => {
  it('gespeicherte Reihenfolge zuerst, neue Personen hinten, unbekannte entfallen', () => {
    expect(applyOrder(['a', 'b', 'c', 'd'], ['c', 'x', 'a'])).toEqual(['c', 'a', 'b', 'd']);
    expect(applyOrder(['a', 'b'], [])).toEqual(['a', 'b']);
    expect(applyOrder([], ['a'])).toEqual([]);
    // Doppelte Einträge in der gespeicherten Reihenfolge zählen einmal
    expect(applyOrder(['a', 'b'], ['b', 'b', 'a'])).toEqual(['b', 'a']);
  });

  it('Platztausch nach links/rechts, am Rand unverändert', () => {
    expect(moveSlot(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c']);
    expect(moveSlot(['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'c', 'b']);
    expect(moveSlot(['a', 'b', 'c'], 'a', -1)).toEqual(['a', 'b', 'c']);
    expect(moveSlot(['a', 'b', 'c'], 'c', 1)).toEqual(['a', 'b', 'c']);
    expect(moveSlot(['a', 'b'], 'x', 1)).toEqual(['a', 'b']);
  });

  it('Sortieren aufsteigend und stabil', () => {
    expect(
      orderByValue([
        { id: 'a', value: 1800 },
        { id: 'b', value: 1600 },
        { id: 'c', value: 1800 },
        { id: 'd', value: 1700 },
      ]),
    ).toEqual(['b', 'd', 'a', 'c']);
  });

  it('bis zu zwölf Personen, jede mit eigener Farbe (erste acht unverändert)', () => {
    expect(MAX_COMPARE).toBe(12);
    for (const list of [SERIES_LIGHT, SERIES_DARK]) {
      expect(list).toHaveLength(MAX_COMPARE);
      expect(new Set(list).size).toBe(MAX_COMPARE);
    }
    expect(SERIES_LIGHT.slice(0, 8)).toEqual(['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647']);
    expect(new Set(Array.from({ length: MAX_COMPARE }, (_, i) => seriesColor(i, 'dark'))).size).toBe(MAX_COMPARE);
    // Alle Beispielpersonen plus Studio-Entwurf passen in einen Vergleich
    expect(EXAMPLE_PEOPLE.length + 1).toBeLessThanOrEqual(MAX_COMPARE);
  });

  it('gespeicherter Vergleich mit zwölf Personen ist gültig, mit dreizehn nicht', () => {
    const base = { id: 'c1', name: 'V', baselineProfileId: 'p0', cameraMode: 'front', displayMode: 'sideBySide', referenceObjectIds: [], createdAt: '2026-01-01', updatedAt: '2026-01-01' };
    const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);
    expect(ComparisonSchema.safeParse({ ...base, profileIds: ids(12) }).success).toBe(true);
    expect(ComparisonSchema.safeParse({ ...base, profileIds: ids(13) }).success).toBe(false);
  });
});

describe('Fußvergleich: Raster', () => {
  const foot = (len: number, heel = -40): FeetFootprint => ({ heelX: heel, toeX: heel + len, minZ: -150, maxZ: 150 });

  it('Spaltenzahl füllt die Ansicht bestmöglich', () => {
    expect(bestColumns(1, 400, 500)).toBe(1);
    expect(bestColumns(2, 400, 500)).toBe(2);
    // Quadratische Zellen, breite Ansicht: 12 Personen in 4 × 3
    expect(bestColumns(12, 500, 500, 1.5)).toBe(4);
    // Hohe Ansicht: eher untereinander
    expect(bestColumns(4, 500, 500, 0.5)).toBe(1);
  });

  it('Fersen jeder Spalte auf einer Linie, Reihen ohne Überlappung', () => {
    const feet = [foot(246, -30), foot(262, -45), foot(277, -38), foot(293, -50), foot(308, -42)];
    const g = feetGrid(feet, { gapXMm: 150, gapZMm: 240, snapMm: 50 });
    expect(g.cols * g.rows).toBeGreaterThanOrEqual(feet.length);
    expect(g.cellX % 50).toBe(0);
    expect(g.cellX).toBeGreaterThanOrEqual(308 + 150);
    feet.forEach((f, i) => {
      const p = g.placements[i]!;
      const col = i % g.cols;
      const row = Math.floor(i / g.cols);
      // Ferse liegt auf der Spaltenlinie, Fußmitte quer auf der Reihenlinie
      expect(p.x + f.heelX).toBeCloseTo(col * g.cellX, 9);
      expect(p.z + (f.minZ + f.maxZ) / 2).toBeCloseTo(row * g.cellZ, 9);
      // Zehen enden vor der nächsten Spalte
      expect(p.x + f.toeX).toBeLessThan((col + 1) * g.cellX);
    });
    // Reihen: Abstand mindestens Fußbreite + Lücke
    expect(g.cellZ).toBeCloseTo(300 + 240, 9);
  });

  it('leere Eingabe', () => {
    expect(feetGrid([], { gapXMm: 100, gapZMm: 100 })).toEqual({ placements: [], cols: 0, rows: 0, cellX: 0, cellZ: 0 });
  });
});

describe('Versetzte Beschriftungen', () => {
  it('weit auseinander: alle auf Ebene 0', () => {
    expect(staggerLevels([
      { x: 100, y: 200, w: 80, h: 30 },
      { x: 300, y: 200, w: 80, h: 30 },
    ])).toEqual([0, 0]);
  });

  it('überlappend: abwechselnd darüber, ohne Überschneidung', () => {
    const boxes = Array.from({ length: 6 }, (_, i) => ({ x: 100 + i * 50, y: 300, w: 120, h: 40 }));
    const levels = staggerLevels(boxes, 4);
    expect(levels[0]).toBe(0);
    expect(levels[1]).toBe(1);
    expect(levels[2]).toBe(2);
    expect(levels[3]).toBe(0);
    // Keine zwei Beschriftungen überlappen
    const rects = boxes.map((b, i) => {
      const bottom = b.y - levels[i]! * (b.h + 4);
      return { l: b.x - b.w / 2, r: b.x + b.w / 2, t: bottom - b.h, b: bottom };
    });
    for (let i = 0; i < rects.length; i++)
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i]!;
        const c = rects[j]!;
        const overlap = a.l < c.r && a.r > c.l && a.t < c.b && a.b > c.t;
        expect(overlap, `${i}/${j}`).toBe(false);
      }
  });

  it('unterschiedliche Höhen am Bildschirm (z. B. Füße in Reihen) stören sich nicht', () => {
    expect(staggerLevels([
      { x: 100, y: 100, w: 120, h: 40 },
      { x: 110, y: 400, w: 120, h: 40 },
    ])).toEqual([0, 0]);
  });
});

describe('Füße aufrecht in einer Reihe', () => {
  it('zentriert, gleicher Abstand, Platz 1 bei größtem z (in der Frontansicht links)', async () => {
    const { feetRow } = await import('@/domain/comparison/lineup');
    expect(feetRow([], 100)).toEqual([]);
    expect(feetRow([100], 150)).toEqual([0]);
    const z = feetRow([100, 110, 90], 150);
    expect(z[0]).toBeCloseTo(260, 9);
    expect(z[1]).toBeCloseTo(0, 9);
    expect(z[2]).toBeCloseTo(-260, 9);
  });
});
