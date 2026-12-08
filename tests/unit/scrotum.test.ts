import { describe, expect, it } from 'vitest';
import { buildScrotum, scrotumDimensions } from '@/rendering/geometry/scrotum';
import { meshVolume, boundingBox } from '@/rendering/geometry/measure';

describe('Hodensack (Darstellung)', () => {
  const spec = { baseCircumferenceMm: 117, scale: 1, hang: 0.4 };
  const m = buildScrotum(spec);

  it('geschlossenes, nach außen orientiertes Netz mit gültigen Zahlen', () => {
    expect(m.positions.every(Number.isFinite)).toBe(true);
    expect(m.normals.every(Number.isFinite)).toBe(true);
    expect(meshVolume(m.positions, m.indices)).toBeGreaterThan(0);
  });

  it('liegt unterhalb der Penisbasis und ist etwa so groß wie dokumentiert', () => {
    const bb = boundingBox(m.positions);
    const d = scrotumDimensions(spec);
    expect(bb.max[1]).toBeLessThan(0); // unterhalb der Basismitte
    expect(bb.max[2] - bb.min[2]).toBeGreaterThan(d.width * 0.95);
    expect(bb.max[2] - bb.min[2]).toBeLessThan(d.width * 1.15);
  });

  it('Größe und Hängegrad wirken monoton', () => {
    const small = boundingBox(buildScrotum({ ...spec, scale: 0.8 }).positions);
    const large = boundingBox(buildScrotum({ ...spec, scale: 1.2 }).positions);
    expect(large.max[2] - large.min[2]).toBeGreaterThan(small.max[2] - small.min[2]);
    const tight = boundingBox(buildScrotum({ ...spec, hang: 0 }).positions);
    const low = boundingBox(buildScrotum({ ...spec, hang: 1 }).positions);
    expect(low.min[1]).toBeLessThan(tight.min[1]);
  });

  it('linke Seite (−Z) hängt etwas tiefer (natürliche Asymmetrie)', () => {
    let minL = Infinity;
    let minR = Infinity;
    for (let i = 0; i < m.positions.length; i += 3) {
      if (m.positions[i + 2]! < -5) minL = Math.min(minL, m.positions[i + 1]!);
      if (m.positions[i + 2]! > 5) minR = Math.min(minR, m.positions[i + 1]!);
    }
    expect(minL).toBeLessThan(minR);
  });
});
