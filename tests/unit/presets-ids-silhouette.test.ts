import { describe, expect, it } from 'vitest';
import { createCode, createId } from '@/domain/id';
import { defaultContent, PRESETS } from '@/domain/measurement/defaults';
import { resolveModel } from '@/domain/measurement/resolve';
import { validateProfile } from '@/domain/measurement/validation';
import { computeModelMetrics } from '@/domain/model/metrics';
import { datasetById } from '@/domain/statistics/datasets';
import { buildModelMeshes } from '@/rendering/geometry/mesh';
import { sideOutline, silhouetteSvg } from '@/rendering/geometry/silhouette';

describe('Vorlagen', () => {
  it.each(PRESETS.map((p) => [p.id, p] as const))('%s ergibt ein gültiges Profil', (_id, preset) => {
    const c = preset.apply(defaultContent());
    expect(validateProfile(c).hasErrors).toBe(false);
  });

  it('Referenzvorlagen übernehmen exakt die Mittelwerte der Quellen und sind gekennzeichnet', () => {
    const erect = PRESETS.find((p) => p.id === 'ref-veale-erect')!.apply(defaultContent());
    expect(erect.provenance).toBe('reference');
    expect(erect.measurements.lengthMm).toBe(datasetById('veale2015-erect-length')!.distribution.meanMm);
    expect(erect.measurements.circumferenceMidMm).toBe(datasetById('veale2015-erect-circumference')!.distribution.meanMm);
    const flaccid = PRESETS.find((p) => p.id === 'ref-veale-flaccid')!.apply(defaultContent());
    expect(flaccid.measurements.lengthMm).toBe(datasetById('veale2015-flaccid-length')!.distribution.meanMm);
    const herb = PRESETS.find((p) => p.id === 'ref-herbenick-erect')!.apply(defaultContent());
    expect(herb.measurements.lengthMm).toBe(datasetById('herbenick2014-erect-length')!.distribution.meanMm);
    expect(herb.measurementProtocol.measuredBy).toBe('self');
  });

  it('Formvorlagen ändern keine Länge', () => {
    for (const p of PRESETS.filter((x) => x.kind === 'shape')) {
      expect(p.apply(defaultContent()).measurements.lengthMm).toBe(131.2);
    }
  });
});

describe('IDs und Codes', () => {
  it('UUID v4 Format und Eindeutigkeit', () => {
    const ids = new Set(Array.from({ length: 500 }, createId));
    expect(ids.size).toBe(500);
    for (const id of [...ids].slice(0, 20)) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
  it('Einladungscodes ohne verwechselbare Zeichen', () => {
    for (let i = 0; i < 200; i++) {
      const c = createCode(10);
      expect(c).toHaveLength(10);
      expect(c).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]+$/);
    }
  });
});

describe('Druck-/SVG-Silhouette', () => {
  const r = resolveModel(defaultContent());
  if (!r.ok) throw new Error();
  const meshes = buildModelMeshes(r.model);
  const metrics = computeModelMetrics(r.model, meshes.profile);

  it('Kontur reicht von der Basis bis zur Spitze und entspricht der Messhöhe', () => {
    const pts = sideOutline(meshes);
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    expect(Math.min(...xs)).toBeCloseTo(0, 3);
    expect(Math.max(...xs)).toBeCloseTo(metrics.visibleChordMm, 1);
    // Höhe an der Basis ≈ Querschnittshöhe
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(metrics.crossSections[0]!.heightMm * 0.99);
  });

  it('SVG in echten Millimetern mit 100-mm-Kontrollmaßstab; Alias wird maskiert', () => {
    const { svg, widthMm, heightMm } = silhouetteSvg([{ alias: '<b>Test & Co</b>', meshes, metrics }], 'cm', new Date('2026-12-08'));
    expect(svg).toContain(`width="${widthMm}mm"`);
    expect(svg).toContain(`height="${heightMm}mm"`);
    expect(svg).toContain(`viewBox="0 0 ${widthMm} ${heightMm}"`);
    expect(svg).toContain('width="100" height="1"');
    expect(svg).toContain('Kontrollmaß 100 mm');
    expect(svg).toContain('&lt;b&gt;Test &amp; Co&lt;/b&gt;');
    expect(svg).not.toContain('<b>');
    expect(widthMm).toBeGreaterThan(metrics.visibleChordMm);
  });
});
