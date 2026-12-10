/**
 * Foto-Messung (rein): Maßstab, Messung entlang des Maßstabs, Invarianz gegen Drehung/Verschiebung/Skalierung
 * (ähnlichkeitstreue Abbildung = perspektivfreier Fall) und Plausibilitätshinweise.
 */
import { describe, expect, it } from 'vitest';
import {
  computePhotoMeasurement,
  markScale,
  PHOTO_WARNING_CODES,
  softRangeFor,
  toPhotoMeasurement,
  type PhotoMeasureInput,
  type PhotoMeasureResult,
} from '@/domain/verification/photoMeasure';
import type { ImagePoint } from '@/domain/verification/types';

const ok = (r: PhotoMeasureResult) => {
  if (!r.ok) throw new Error(`erwartet ok, erhalten ${r.error}`);
  return r;
};

/** Körpergröße: Zollstock senkrecht (500 px = 1 000 mm → 2 mm/px), Ferse y = 1000, Scheitel y = 110 → 1 780 mm. */
const height = (over: Partial<PhotoMeasureInput> = {}): PhotoMeasureInput => ({
  kind: 'bodyHeight',
  scale: { a: { x: 100, y: 1000 }, b: { x: 100, y: 500 }, distanceMm: 1000 },
  points: [
    { x: 300, y: 1000 },
    { x: 300, y: 110 },
  ],
  image: { width: 1000, height: 1200 },
  liveCapture: true,
  softRange: softRangeFor('bodyHeight', 'erect'),
  ...over,
});

/** Ähnlichkeitsabbildung: Drehung um `deg`, Skalierung `k`, Verschiebung (tx, ty). */
function similarity(deg: number, k: number, tx: number, ty: number) {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return (p: ImagePoint): ImagePoint => ({ x: k * (c * p.x - s * p.y) + tx, y: k * (s * p.x + c * p.y) + ty });
}

function transformInput(input: PhotoMeasureInput, f: (p: ImagePoint) => ImagePoint): PhotoMeasureInput {
  return {
    ...input,
    scale: { ...input.scale, a: f(input.scale.a), b: f(input.scale.b) },
    points: input.points.map(f),
    image: { width: 100000, height: 100000 },
  };
}

describe('Foto-Messung: Körpergröße und Länge', () => {
  it('Maßstab px→mm und Abstand entlang des Zollstocks', () => {
    const r = ok(computePhotoMeasurement(height()));
    expect(r.mmPerPx).toBeCloseTo(2, 10);
    expect(r.scalePx).toBe(500);
    expect(r.measuredPx).toBe(890);
    expect(r.valueMm).toBe(1780);
    expect(r.tiltDeg).toBeCloseTo(0, 10);
    expect(r.axisDeviationDeg).toBeCloseTo(0, 10);
    expect(r.warnings).toEqual([]);
    expect(r.tapUncertaintyMm).toBeGreaterThan(0);
    expect(r.tapUncertaintyMm).toBeLessThan(20);
  });

  it('seitlicher Versatz zählt nicht: projiziert auf die Richtung des Maßstabs', () => {
    const r = ok(computePhotoMeasurement(height({ points: [{ x: 300, y: 1000 }, { x: 360, y: 110 }] })));
    expect(r.valueMm).toBe(1780);
    expect(r.axisDeviationDeg).toBeCloseTo((Math.atan(60 / 890) * 180) / Math.PI, 6);
    expect(r.warnings).not.toContain('points-off-axis');
  });

  it('Reihenfolge der Punkte und der Marken ist egal', () => {
    const base = ok(computePhotoMeasurement(height()));
    const swapped = ok(
      computePhotoMeasurement(height({ scale: { a: { x: 100, y: 500 }, b: { x: 100, y: 1000 }, distanceMm: 1000 }, points: [{ x: 300, y: 110 }, { x: 300, y: 1000 }] })),
    );
    expect(swapped.rawMm).toBeCloseTo(base.rawMm, 10);
  });

  it.each([
    [30, 1, 0, 0],
    [-90, 1, 500, 2000],
    [137, 2.5, -40, 7000],
    [12.5, 0.4, 3000, 3000],
  ])('Drehung %s°, Skalierung %s, Verschiebung (%s, %s): gleicher Wert (perspektivfrei)', (deg, k, tx, ty) => {
    const base = ok(computePhotoMeasurement(height()));
    const f = similarity(deg, k, tx, ty);
    const r = ok(computePhotoMeasurement(transformInput(height(), f)));
    expect(r.rawMm).toBeCloseTo(base.rawMm, 6);
    expect(r.valueMm).toBe(1780);
    expect(r.mmPerPx).toBeCloseTo(base.mmPerPx / k, 9);
    expect(r.axisDeviationDeg).toBeCloseTo(0, 6);
  });

  it('Penislänge: Lineal waagerecht oder schräg im Bild – kein Neigungshinweis (nur bei Körpergröße)', () => {
    const length: PhotoMeasureInput = {
      kind: 'penisLength',
      scale: { a: { x: 200, y: 400 }, b: { x: 600, y: 400 }, distanceMm: 100 },
      points: [
        { x: 200, y: 400 },
        { x: 740, y: 430 },
      ],
      image: { width: 1200, height: 900 },
      liveCapture: true,
      softRange: softRangeFor('penisLength', 'erect'),
    };
    const r = ok(computePhotoMeasurement(length));
    // 540 px entlang des Lineals × 0,25 mm/px = 135 mm
    expect(r.rawMm).toBeCloseTo(135, 10);
    expect(r.valueMm).toBe(135);
    expect(r.tiltDeg).toBeCloseTo(90, 6);
    expect(r.warnings).toEqual([]);
    const tilted = ok(computePhotoMeasurement(transformInput(length, similarity(25, 1, 400, 0))));
    expect(tilted.valueMm).toBe(135);
    expect(tilted.warnings).not.toContain('ruler-tilted');
  });
});

describe('Foto-Messung: Plausibilitätshinweise', () => {
  it('Zollstock mehr als 5° geneigt → Hinweis (Körpergröße); 4° → kein Hinweis', () => {
    const around = (deg: number) => {
      const c = { x: 500, y: 600 };
      const f = similarity(deg, 1, 0, 0);
      const g = (p: ImagePoint) => {
        const q = f({ x: p.x - c.x, y: p.y - c.y });
        return { x: q.x + c.x, y: q.y + c.y };
      };
      return computePhotoMeasurement({ ...transformInput(height(), g), image: { width: 1000, height: 1200 } });
    };
    expect(ok(around(6)).warnings).toContain('ruler-tilted');
    expect(ok(around(6)).tiltDeg).toBeCloseTo(6, 6);
    expect(ok(around(4)).warnings).not.toContain('ruler-tilted');
    // Wert bleibt bei gemeinsamer Drehung gleich
    expect(ok(around(6)).valueMm).toBe(1780);
  });

  it('Messstrecke deutlich schräg zum Maßstab → Hinweis', () => {
    const r = ok(computePhotoMeasurement(height({ points: [{ x: 300, y: 1000 }, { x: 500, y: 110 }] })));
    expect(r.axisDeviationDeg!).toBeGreaterThan(10);
    expect(r.warnings).toContain('points-off-axis');
  });

  it('Maßstab kürzer als 20 % der Messstrecke → Hinweis', () => {
    const r = ok(computePhotoMeasurement(height({ scale: { a: { x: 100, y: 1000 }, b: { x: 100, y: 850 }, distanceMm: 300 } })));
    expect(r.scalePx / r.measuredPx).toBeLessThan(0.2);
    expect(r.warnings).toContain('scale-too-short');
    expect(r.valueMm).toBe(1780);
  });

  it('Punkt außerhalb des Bildes → Hinweis', () => {
    const r = ok(computePhotoMeasurement(height({ points: [{ x: 300, y: 1000 }, { x: 300, y: -10 }] })));
    expect(r.warnings).toContain('point-outside');
  });

  it('Wert außerhalb des weichen Bereichs → Hinweis', () => {
    const tall = ok(computePhotoMeasurement(height({ scale: { a: { x: 100, y: 1000 }, b: { x: 100, y: 500 }, distanceMm: 1500 } })));
    expect(tall.valueMm).toBe(2670);
    expect(tall.warnings).toContain('out-of-range');
    expect(softRangeFor('penisLength', 'erect')).toEqual({ min: 40, max: 260 });
    expect(softRangeFor('penisGirth', 'flaccid')).toEqual({ min: 55, max: 130 });
  });

  it('keine Live-Aufnahme → Hinweis', () => {
    expect(ok(computePhotoMeasurement(height({ liveCapture: false }))).warnings).toEqual(['not-live']);
  });

  it('zu wenige Pixel (kleines Foto) → Hinweis auf geringe Genauigkeit', () => {
    const f = similarity(0, 0.05, 0, 0);
    const r = ok(computePhotoMeasurement({ ...transformInput(height(), f), image: { width: 50, height: 60 } }));
    expect(r.valueMm).toBe(1780);
    expect(r.tapUncertaintyMm).toBeGreaterThan(0.015 * 1780);
    expect(r.warnings).toContain('low-precision');
  });

  it('Hinweise in fester Reihenfolge ohne Duplikate', () => {
    const r = ok(computePhotoMeasurement(height({ liveCapture: false, points: [{ x: 300, y: 1000 }, { x: 300, y: -10 }] })));
    expect(r.warnings).toEqual(PHOTO_WARNING_CODES.filter((c) => r.warnings.includes(c)));
    expect(new Set(r.warnings).size).toBe(r.warnings.length);
  });
});

describe('Foto-Messung: Umfang (Ablesung am Maßband)', () => {
  const girth = (reading: ImagePoint, swap = false): PhotoMeasureInput => {
    const a = { x: 100, y: 300 };
    const b = { x: 300, y: 300 };
    const scale = swap ? markScale(b, 130, a, 120)! : markScale(a, 120, b, 130)!;
    return { kind: 'penisGirth', scale, points: [reading], image: { width: 800, height: 600 }, liveCapture: true, softRange: softRangeFor('penisGirth', 'erect') };
  };

  it('Interpolation zwischen zwei beschrifteten Marken', () => {
    const r = ok(computePhotoMeasurement(girth({ x: 184, y: 302 })));
    // 84 px von 200 px zwischen 12 und 13 cm → 124,2 mm
    expect(r.rawMm).toBeCloseTo(124.2, 10);
    expect(r.valueMm).toBe(124);
    expect(r.axisDeviationDeg).toBeNull();
    expect(r.warnings).toEqual([]);
  });

  it('Marken in beliebiger Reihenfolge angetippt: gleiches Ergebnis', () => {
    expect(markScale({ x: 0, y: 0 }, 130, { x: 10, y: 0 }, 120)).toEqual({ a: { x: 10, y: 0 }, b: { x: 0, y: 0 }, distanceMm: 10, startMm: 120 });
    expect(ok(computePhotoMeasurement(girth({ x: 184, y: 302 }, true))).rawMm).toBeCloseTo(124.2, 10);
  });

  it('gleiche oder ungültige Markenwerte → kein Maßstab', () => {
    expect(markScale({ x: 0, y: 0 }, 120, { x: 10, y: 0 }, 120)).toBeNull();
    expect(markScale({ x: 0, y: 0 }, Number.NaN, { x: 10, y: 0 }, 120)).toBeNull();
  });

  it('Ablesestelle weit außerhalb der Marken bzw. neben der Linie → Hinweise', () => {
    expect(ok(computePhotoMeasurement(girth({ x: 420, y: 300 }))).warnings).toContain('reading-outside-marks');
    expect(ok(computePhotoMeasurement(girth({ x: 200, y: 400 }))).warnings).toContain('points-off-axis');
  });

  it('drehungsinvariant', () => {
    const r = ok(computePhotoMeasurement(transformInput(girth({ x: 184, y: 302 }), similarity(-63, 1.7, 2000, 2000))));
    expect(r.rawMm).toBeCloseTo(124.2, 6);
  });
});

describe('Foto-Messung: Fehler und Datensatz', () => {
  it('ungültige Eingaben ergeben Fehler statt Werten', () => {
    expect(computePhotoMeasurement(height({ scale: { a: { x: 1, y: 1 }, b: { x: 1, y: 1 }, distanceMm: 1000 } }))).toEqual({ ok: false, error: 'scale-degenerate' });
    expect(computePhotoMeasurement(height({ scale: { a: { x: 1, y: 1 }, b: { x: 1, y: 100 }, distanceMm: 0 } }))).toEqual({ ok: false, error: 'distance-invalid' });
    expect(computePhotoMeasurement(height({ points: [{ x: 1, y: 1 }] }))).toEqual({ ok: false, error: 'points-missing' });
    expect(computePhotoMeasurement(height({ points: [{ x: 1, y: 1 }, { x: 1, y: Number.NaN }] }))).toEqual({ ok: false, error: 'points-missing' });
    expect(computePhotoMeasurement(height({ points: [{ x: 5, y: 5 }, { x: 5, y: 5 }] }))).toEqual({ ok: false, error: 'points-degenerate' });
  });

  it('Datensatz für Sitzungsspeicher/Verifizierung: Punkte, Maßstab, Bildgröße, Hinweise, Bedingungen', () => {
    const input = height({ liveCapture: false });
    const r = ok(computePhotoMeasurement(input));
    const m = toPhotoMeasurement(input, r, '2026-12-10T10:00:00.000Z');
    expect(m).toMatchObject({
      kind: 'bodyHeight',
      valueMm: 1780,
      scale: { a: { x: 100, y: 1000 }, b: { x: 100, y: 500 }, distanceMm: 1000 },
      points: [
        { x: 300, y: 1000 },
        { x: 300, y: 110 },
      ],
      image: { width: 1000, height: 1200 },
      liveCapture: false,
      capturedAt: '2026-12-10T10:00:00.000Z',
      warnings: ['not-live'],
    });
    expect(m.conditions).toBeUndefined();
    expect('startMm' in m.scale).toBe(false);
    const g = toPhotoMeasurement(
      { kind: 'penisGirth', scale: markScale({ x: 0, y: 0 }, 120, { x: 100, y: 0 }, 130)!, points: [{ x: 50, y: 0 }], image: { width: 200, height: 200 }, liveCapture: true },
      ok(computePhotoMeasurement({ kind: 'penisGirth', scale: markScale({ x: 0, y: 0 }, 120, { x: 100, y: 0 }, 130)!, points: [{ x: 50, y: 0 }], image: { width: 200, height: 200 }, liveCapture: true })),
      '2026-12-10T10:00:00.000Z',
      { state: 'erect', circumferencePosition: 'mid' },
    );
    expect(g.valueMm).toBe(125);
    expect(g.scale.startMm).toBe(120);
    expect(g.conditions).toEqual({ state: 'erect', circumferencePosition: 'mid' });
  });
});
