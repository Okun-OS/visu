import { describe, expect, it } from 'vitest';
import { defaultContent } from '@/domain/measurement/defaults';
import { arcFromChord, chordFromArc, resolveModel, visibleArcFromBoneStraight } from '@/domain/measurement/resolve';
import type { ProfileContent } from '@/domain/measurement/schema';
import { validateProfile } from '@/domain/measurement/validation';

const content = (patch: (c: ProfileContent) => void): ProfileContent => {
  const c = defaultContent();
  patch(c);
  return c;
};

describe('Validierung', () => {
  it('Standardprofil ist gültig ohne Warnungen', () => {
    const r = validateProfile(defaultContent());
    expect(r.hasErrors).toBe(false);
    expect(r.hasWarnings).toBe(false);
  });

  it('Negative oder fehlende Werte sind Fehler mit verständlicher Meldung', () => {
    const r = validateProfile(content((c) => (c.measurements.lengthMm = -5)));
    expect(r.hasErrors).toBe(true);
    expect(r.issues[0]?.message).toMatch(/größer als 0/);

    const r2 = validateProfile(content((c) => (c.measurements.lengthMm = Number.NaN)));
    expect(r2.hasErrors).toBe(true);
  });

  it('Kein Umfang angegeben → Fehler', () => {
    const r = validateProfile(content((c) => (c.measurements = { lengthMm: 130 })));
    expect(r.issues.some((i) => i.code === 'circumference-missing')).toBe(true);
  });

  it('Außerhalb des Plausibilitätsbereichs → nur Warnung, Wert bleibt unverändert', () => {
    const c = content((x) => (x.measurements.lengthMm = 300));
    const r = validateProfile(c);
    expect(r.hasErrors).toBe(false);
    expect(r.issues.find((i) => i.path === 'measurements.lengthMm')?.severity).toBe('warning');
    expect(c.measurements.lengthMm).toBe(300);
  });

  it('Widersprüchliche Eingaben: Eichel länger als Gesamtlänge', () => {
    const r = validateProfile(content((c) => (c.measurements.glansLengthMm = 200)));
    expect(r.issues.some((i) => i.code === 'glans-longer-than-length')).toBe(true);
  });

  it('Widersprüchliche Körpermaße werden erkannt', () => {
    const r = validateProfile(
      content((c) => {
        c.bodyParameters.heightMm = 1800;
        c.bodyParameters.legLengthMm = 1500;
      }),
    );
    expect(r.issues.some((i) => i.code === 'body-proportion')).toBe(true);
    const r2 = validateProfile(
      content((c) => {
        c.bodyParameters.weightKg = 70;
        c.bodyParameters.muscleMassKg = 80;
      }),
    );
    expect(r2.issues.some((i) => i.code === 'muscle-exceeds-weight')).toBe(true);
  });

  it('Fettpolster ≥ Länge bei Knochen-gedrückter Messung ist nicht darstellbar', () => {
    const r = validateProfile(
      content((c) => {
        c.measurements.lengthMm = 40;
        c.bodyParameters.pubicFatPadMm = 45;
      }),
    );
    expect(r.hasErrors).toBe(true);
  });

  it('Extreme Krümmung bei kurzer Länge ist geometrisch unmöglich', () => {
    const r = validateProfile(
      content((c) => {
        c.measurements.lengthMm = 40;
        c.measurements.circumferenceMidMm = 180;
        c.shape.curvatureDeg = 120;
      }),
    );
    expect(r.issues.some((i) => i.code === 'curvature-infeasible')).toBe(true);
  });

  it('Beschnitten + Vorhautbedeckung → Info, kein Fehler', () => {
    const r = validateProfile(content((c) => (c.shape.foreskinCoverage = 0.5)));
    expect(r.issues.find((i) => i.code === 'foreskin-ignored')?.severity).toBe('info');
    expect(r.hasErrors).toBe(false);
  });
});

describe('Auflösung der Messprotokolle', () => {
  it('Sehne/Bogen sind zueinander invers', () => {
    for (const deg of [0, 5, 20, 45, 90, 120]) {
      const th = (deg * Math.PI) / 180;
      expect(arcFromChord(chordFromArc(150, th), th)).toBeCloseTo(150, 9);
    }
  });

  it('Gerade Messung mit Krümmung ergibt längere Bogenlänge', () => {
    const r = resolveModel(content((c) => (c.shape.curvatureDeg = 30)));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.model.visibleLengthMm).toBeGreaterThan(131.2);
    expect(chordFromArc(r.model.visibleLengthMm, r.model.curvatureRad)).toBeCloseTo(131.2, 9);
  });

  it('Messung entlang der Krümmung wird unverändert als Bogenlänge verwendet', () => {
    const r = resolveModel(
      content((c) => {
        c.shape.curvatureDeg = 30;
        c.measurementProtocol.lengthPath = 'alongCurvature';
      }),
    );
    expect(r.ok && r.model.visibleLengthMm).toBe(131.2);
  });

  it('Knochen-gedrückt mit Fettpolster: sichtbare Länge = Messung − Fettpolster (gerade, ohne Krümmung)', () => {
    const r = resolveModel(content((c) => (c.bodyParameters.pubicFatPadMm = 20)));
    expect(r.ok && r.model.visibleLengthMm).toBeCloseTo(111.2, 9);
    expect(r.ok && r.model.hiddenLengthMm).toBe(20);
  });

  it('Knochen-gedrückt, gerade, mit Krümmung und Fettpolster: Messstrecke wird exakt reproduziert', () => {
    const m = 150;
    const f = 18;
    const th = (35 * Math.PI) / 180;
    const L = visibleArcFromBoneStraight(m, f, th)!;
    const qx = Math.sin(th) / th;
    const qn = (1 - Math.cos(th)) / th;
    expect(Math.hypot(L * qx + f, L * qn)).toBeCloseTo(m, 9);
  });

  it('Knochen-gedrückt ohne Fettpolster-Angabe → Annahme 0 mm wird protokolliert', () => {
    const r = resolveModel(defaultContent());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.model.assumptions.map((a) => a.field)).toContain('bodyParameters.pubicFatPadMm');
    expect(r.model.visibleLengthMm).toBe(131.2);
  });

  it('Fehlende Umfänge werden ergänzt und als Annahme markiert', () => {
    const r = resolveModel(
      content((c) => {
        c.measurements = { lengthMm: 130, circumferenceBaseMm: 120, circumferenceDistalMm: 110 };
      }),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.model.circumferenceMm.mid).toBe(115);
    expect(r.model.assumptions.some((a) => a.field === 'measurements.circumferenceMidMm')).toBe(true);
    expect(r.model.assumptions.some((a) => a.field === 'measurements.circumferenceBaseMm')).toBe(false);
  });

  it('Unbekanntes Protokoll wird als Annahme gekennzeichnet', () => {
    const r = resolveModel(
      content((c) => {
        c.measurementProtocol.lengthReference = 'unknown';
        c.measurementProtocol.lengthPath = 'unknown';
        c.shape.curvatureDeg = 10;
      }),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const fields = r.model.assumptions.map((a) => a.field);
    expect(fields).toContain('measurementProtocol.lengthReference');
    expect(fields).toContain('measurementProtocol.lengthPath');
  });
});
