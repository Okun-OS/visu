/**
 * Fachliche Validierung eines Profils.
 *
 * Ergebnis ist eine Liste von Hinweisen mit Schweregrad:
 * - `error`:   Modell kann nicht erzeugt bzw. gespeichert werden (Wert bleibt im Formular erhalten).
 * - `warning`: außerhalb des dokumentierten Plausibilitätsbereichs. Der Wert wird verwendet und gekennzeichnet.
 * - `info`:    Hinweis ohne Auswirkung (z. B. ignorierte Felder).
 *
 * Werte werden niemals verändert (keine stillen Korrekturen).
 */
import { z } from 'zod';
import { APPEARANCE_RANGES, BODY_RANGES, CIRCUMFERENCE_RANGES, LENGTH_RANGES, SHAPE_RANGES } from './ranges';
import { resolveModel } from './resolve';
import {
  AppearanceSchema,
  BodyParametersSchema,
  MeasurementProtocolSchema,
  MeasurementsSchema,
  ProvenanceSchema,
  ShapeSchema,
  type ProfileContent,
} from './schema';

export type Severity = 'error' | 'warning' | 'info';

export interface ValidationIssue {
  path: string;
  severity: Severity;
  code: string;
  message: string;
}

export interface ValidationResult {
  issues: ValidationIssue[];
  hasErrors: boolean;
  hasWarnings: boolean;
}

/** Feldbezeichnungen für verständliche Strukturfehler (z. B. „Länge: Wert muss größer als 0 sein“). */
const FIELD_LABELS: Record<string, string> = {
  'measurements.lengthMm': 'Länge',
  'measurements.circumferenceBaseMm': 'Umfang Basis',
  'measurements.circumferenceMidMm': 'Umfang Schaftmitte',
  'measurements.circumferenceDistalMm': 'Umfang unterhalb der Eichel',
  'measurements.glansLengthMm': 'Eichellänge',
  'measurements.glansCircumferenceMm': 'Eichelumfang',
  'bodyParameters.heightMm': 'Körpergröße',
  'bodyParameters.weightKg': 'Gewicht',
  'bodyParameters.shoulderWidthMm': 'Schulterbreite',
  'bodyParameters.hipWidthMm': 'Hüftbreite',
  'bodyParameters.legLengthMm': 'Beinlänge',
};

const ContentSchema = z.object({
  measurements: MeasurementsSchema,
  shape: ShapeSchema,
  measurementProtocol: MeasurementProtocolSchema,
  bodyParameters: BodyParametersSchema,
  appearance: AppearanceSchema,
  provenance: ProvenanceSchema,
});

const fmt = (v: number, d = 0) => v.toLocaleString('de-DE', { maximumFractionDigits: d, minimumFractionDigits: d });
const fmtMm = (mm: number) => `${fmt(mm / 10, 1)} cm`;

function checkRange(
  issues: ValidationIssue[],
  path: string,
  label: string,
  value: number | undefined,
  hard: { min: number; max: number } | undefined,
  soft: { min: number; max: number } | undefined,
  format: (v: number) => string,
  rationale?: string,
): void {
  if (value === undefined) return;
  if (!Number.isFinite(value)) {
    issues.push({ path, severity: 'error', code: 'not-finite', message: `${label}: keine gültige Zahl.` });
    return;
  }
  if (hard && (value < hard.min || value > hard.max)) {
    issues.push({
      path,
      severity: 'error',
      code: 'out-of-hard-range',
      message: `${label}: ${format(value)} liegt außerhalb des darstellbaren Bereichs (${format(hard.min)} – ${format(hard.max)}).`,
    });
    return;
  }
  if (soft && (value < soft.min || value > soft.max)) {
    issues.push({
      path,
      severity: 'warning',
      code: 'out-of-soft-range',
      message: `${label}: ${format(value)} liegt außerhalb des dokumentierten Plausibilitätsbereichs (${format(soft.min)} – ${format(soft.max)}${rationale ? `; ${rationale}` : ''}). Der Wert wird unverändert verwendet.`,
    });
  }
}

export function validateProfile(content: ProfileContent): ValidationResult {
  const issues: ValidationIssue[] = [];

  const parsed = ContentSchema.safeParse(content);
  if (!parsed.success) {
    for (const iss of parsed.error.issues) {
      const path = iss.path.join('.');
      const label = FIELD_LABELS[path];
      issues.push({
        path,
        severity: 'error',
        code: 'schema',
        message: label ? `${label}: ${iss.message}` : iss.message,
      });
    }
    return finish(issues);
  }

  const { measurements: m, shape, measurementProtocol: proto, bodyParameters: body } = content;
  const lr = LENGTH_RANGES[proto.state];
  const cr = CIRCUMFERENCE_RANGES[proto.state];

  // --- Messwerte --------------------------------------------------------------------------------
  checkRange(issues, 'measurements.lengthMm', 'Länge', m.lengthMm, lr.hard, lr.soft, fmtMm, lr.rationale);
  const circFields = [
    ['measurements.circumferenceBaseMm', 'Umfang Basis', m.circumferenceBaseMm],
    ['measurements.circumferenceMidMm', 'Umfang Schaftmitte', m.circumferenceMidMm],
    ['measurements.circumferenceDistalMm', 'Umfang unterhalb der Eichel', m.circumferenceDistalMm],
  ] as const;
  for (const [path, label, v] of circFields) {
    checkRange(issues, path, label, v, cr.hard, cr.soft, fmtMm, cr.rationale);
  }
  const givenCirc = circFields.map(([, , v]) => v).filter((v): v is number => v !== undefined);
  if (givenCirc.length === 0) {
    issues.push({
      path: 'measurements.circumferenceMidMm',
      severity: 'error',
      code: 'circumference-missing',
      message: 'Mindestens ein Umfang (Basis, Schaftmitte oder unterhalb der Eichel) ist erforderlich.',
    });
  } else if (givenCirc.length > 1) {
    const spread = Math.max(...givenCirc) / Math.min(...givenCirc);
    if (spread > SHAPE_RANGES.shaftCircumferenceSpread.soft.max) {
      issues.push({
        path: 'measurements.circumferenceBaseMm',
        severity: 'warning',
        code: 'circumference-spread',
        message: `Die Schaftumfänge unterscheiden sich um den Faktor ${fmt(spread, 2)}. Bitte Messpositionen prüfen.`,
      });
    }
  }
  checkRange(issues, 'measurements.glansCircumferenceMm', 'Eichelumfang', m.glansCircumferenceMm, cr.hard, undefined, fmtMm);
  checkRange(issues, 'measurements.glansLengthMm', 'Eichellänge', m.glansLengthMm, { min: 3, max: 200 }, undefined, fmtMm);

  if (m.glansLengthMm !== undefined && m.glansLengthMm >= m.lengthMm) {
    issues.push({
      path: 'measurements.glansLengthMm',
      severity: 'error',
      code: 'glans-longer-than-length',
      message: 'Die Eichellänge muss kleiner als die Gesamtlänge sein.',
    });
  } else if (m.glansLengthMm !== undefined) {
    const ratio = m.glansLengthMm / m.lengthMm;
    const s = SHAPE_RANGES.glansLengthRatio.soft;
    if (ratio < s.min || ratio > s.max) {
      issues.push({
        path: 'measurements.glansLengthMm',
        severity: 'warning',
        code: 'glans-length-ratio',
        message: `Die Eichellänge entspricht ${fmt(ratio * 100)} % der Gesamtlänge (Plausibilitätsbereich ${fmt(s.min * 100)}–${fmt(s.max * 100)} %).`,
      });
    }
  }
  if (m.glansCircumferenceMm !== undefined && givenCirc.length > 0) {
    const distal = m.circumferenceDistalMm ?? m.circumferenceMidMm ?? m.circumferenceBaseMm!;
    const ratio = m.glansCircumferenceMm / distal;
    const s = SHAPE_RANGES.glansCircumferenceRatio.soft;
    if (ratio < s.min || ratio > s.max) {
      issues.push({
        path: 'measurements.glansCircumferenceMm',
        severity: 'warning',
        code: 'glans-circumference-ratio',
        message: `Der Eichelumfang entspricht ${fmt(ratio * 100)} % des distalen Schaftumfangs (Plausibilitätsbereich ${fmt(s.min * 100)}–${fmt(s.max * 100)} %).`,
      });
    }
  }

  // --- Form ------------------------------------------------------------------------------------
  const deg = (v: number) => `${fmt(v)}°`;
  const plain = (v: number) => fmt(v, 2);
  checkRange(issues, 'shape.curvatureDeg', 'Krümmung', shape.curvatureDeg, SHAPE_RANGES.curvatureDeg.hard, SHAPE_RANGES.curvatureDeg.soft, deg);
  checkRange(issues, 'shape.curvatureDirectionDeg', 'Krümmungsrichtung', shape.curvatureDirectionDeg, SHAPE_RANGES.curvatureDirectionDeg.hard, undefined, deg);
  checkRange(issues, 'shape.crossSectionRatio', 'Querschnitt (Breite/Höhe)', shape.crossSectionRatio, SHAPE_RANGES.crossSectionRatio.hard, SHAPE_RANGES.crossSectionRatio.soft, plain);
  checkRange(issues, 'shape.foreskinCoverage', 'Vorhaut-Bedeckung', shape.foreskinCoverage, SHAPE_RANGES.foreskinCoverage.hard, undefined, plain);
  checkRange(issues, 'shape.elevationDeg', 'Darstellungswinkel', shape.elevationDeg, SHAPE_RANGES.elevationDeg.hard, undefined, deg);
  checkRange(issues, 'shape.glansScale', 'Eichelgröße (relativ)', shape.glansScale, SHAPE_RANGES.glansScale.hard, SHAPE_RANGES.glansScale.soft, plain);
  if (shape.circumcision === 'circumcised' && shape.foreskinCoverage > 0) {
    issues.push({
      path: 'shape.foreskinCoverage',
      severity: 'info',
      code: 'foreskin-ignored',
      message: 'Bei „beschnitten“ wird die Vorhaut-Bedeckung nicht dargestellt.',
    });
  }

  // --- Körper ----------------------------------------------------------------------------------
  const kg = (v: number) => `${fmt(v, 1)} kg`;
  const pct = (v: number) => `${fmt(v, 1)} %`;
  checkRange(issues, 'bodyParameters.heightMm', 'Körpergröße', body.heightMm, BODY_RANGES.heightMm.hard, BODY_RANGES.heightMm.soft, fmtMm);
  checkRange(issues, 'bodyParameters.weightKg', 'Gewicht', body.weightKg, BODY_RANGES.weightKg.hard, BODY_RANGES.weightKg.soft, kg);
  checkRange(issues, 'bodyParameters.bodyFatPct', 'Körperfett', body.bodyFatPct, BODY_RANGES.bodyFatPct.hard, BODY_RANGES.bodyFatPct.soft, pct);
  checkRange(issues, 'bodyParameters.muscleMassKg', 'Muskelmasse', body.muscleMassKg, BODY_RANGES.muscleMassKg.hard, BODY_RANGES.muscleMassKg.soft, kg);
  checkRange(issues, 'bodyParameters.shoulderWidthMm', 'Schulterbreite', body.shoulderWidthMm, BODY_RANGES.shoulderWidthMm.hard, BODY_RANGES.shoulderWidthMm.soft, fmtMm);
  checkRange(issues, 'bodyParameters.hipWidthMm', 'Hüftbreite', body.hipWidthMm, BODY_RANGES.hipWidthMm.hard, BODY_RANGES.hipWidthMm.soft, fmtMm);
  checkRange(issues, 'bodyParameters.legLengthMm', 'Beinlänge', body.legLengthMm, BODY_RANGES.legLengthMm.hard, BODY_RANGES.legLengthMm.soft, fmtMm);
  checkRange(issues, 'bodyParameters.pubicFatPadMm', 'Fettpolster', body.pubicFatPadMm, BODY_RANGES.pubicFatPadMm.hard, BODY_RANGES.pubicFatPadMm.soft, fmtMm);
  checkRange(issues, 'bodyParameters.ageYears', 'Altersbild', body.ageYears, BODY_RANGES.ageYears.hard, BODY_RANGES.ageYears.soft, (v) => `${fmt(v)} Jahre`);
  const ap = content.appearance;
  checkRange(issues, 'appearance.scrotumScale', 'Hodensack-Größe', ap.scrotumScale, APPEARANCE_RANGES.scrotumScale.hard, APPEARANCE_RANGES.scrotumScale.soft, plain);
  checkRange(issues, 'appearance.scrotumHang', 'Hängegrad', ap.scrotumHang, APPEARANCE_RANGES.scrotumHang.hard, undefined, plain);
  checkRange(issues, 'appearance.veinProminence', 'Venenzeichnung', ap.veinProminence, APPEARANCE_RANGES.veinProminence.hard, undefined, plain);
  checkRange(issues, 'appearance.glansTone', 'Eichelfarbe', ap.glansTone, APPEARANCE_RANGES.glansTone.hard, undefined, plain);
  checkRange(issues, 'shape.coronaProminence', 'Kranz-Ausprägung', shape.coronaProminence, SHAPE_RANGES.coronaProminence.hard, undefined, plain);
  checkRange(issues, 'shape.ventralRidge', 'Unterseitenwulst', shape.ventralRidge, SHAPE_RANGES.ventralRidge.hard, undefined, plain);

  if (body.heightMm !== undefined) {
    for (const [path, label, v] of [
      ['bodyParameters.legLengthMm', 'Beinlänge', body.legLengthMm],
      ['bodyParameters.shoulderWidthMm', 'Schulterbreite', body.shoulderWidthMm],
      ['bodyParameters.hipWidthMm', 'Hüftbreite', body.hipWidthMm],
    ] as const) {
      if (v !== undefined && v >= body.heightMm * 0.7) {
        issues.push({
          path,
          severity: 'error',
          code: 'body-proportion',
          message: `${label} (${fmtMm(v)}) ist im Verhältnis zur Körpergröße (${fmtMm(body.heightMm)}) widersprüchlich.`,
        });
      }
    }
  }
  if (body.muscleMassKg !== undefined && body.weightKg !== undefined && body.muscleMassKg >= body.weightKg) {
    issues.push({
      path: 'bodyParameters.muscleMassKg',
      severity: 'error',
      code: 'muscle-exceeds-weight',
      message: 'Die Muskelmasse muss kleiner als das Körpergewicht sein.',
    });
  }

  // --- Geometrische Machbarkeit ----------------------------------------------------------------
  if (!issues.some((i) => i.severity === 'error')) {
    const r = resolveModel(content);
    if (!r.ok) {
      issues.push({ path: r.field, severity: 'error', code: 'unresolvable', message: r.reason });
    } else {
      const model = r.model;
      if (model.curvatureRad > 0) {
        const bendRadius = model.visibleLengthMm / model.curvatureRad;
        const e = model.crossSectionRatio;
        const maxC = Math.max(...Object.values(model.circumferenceMm), model.glansCircumferenceMm);
        // Grobe Halbachsen (Ramanujan-I-Näherung reicht für diese Machbarkeitsgrenze).
        const b = maxC / (Math.PI * (1 + e));
        const semiMajor = Math.max(e * b, b);
        if (bendRadius <= semiMajor * 1.05) {
          issues.push({
            path: 'shape.curvatureDeg',
            severity: 'error',
            code: 'curvature-infeasible',
            message: 'Die Krümmung ist für diese Länge und diesen Umfang geometrisch nicht darstellbar (Biegeradius kleiner als Querschnitt).',
          });
        }
      }
    }
  }

  return finish(issues);
}

function finish(issues: ValidationIssue[]): ValidationResult {
  return {
    issues,
    hasErrors: issues.some((i) => i.severity === 'error'),
    hasWarnings: issues.some((i) => i.severity === 'warning'),
  };
}

export function issuesFor(result: ValidationResult, path: string): ValidationIssue[] {
  return result.issues.filter((i) => i.path === path);
}
