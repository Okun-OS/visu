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
import { LOCALE_TAG, type Locale } from '../i18n/locale';
import { formatLength, formatNumber, formatPercent, type LengthUnit } from '../units';
import { MEASUREMENT_MESSAGES, type MeasurementMessages } from './messages';
import { APPEARANCE_RANGES, BODY_RANGES, CIRCUMFERENCE_RANGES, LENGTH_RANGES, SHAPE_RANGES } from './ranges';
import { resolveModel } from './resolve';
import {
  AppearanceSchema,
  BodyParametersSchema,
  MeasurementProtocolSchema,
  MeasurementsSchema,
  ProvenanceSchema,
  ShapeSchema,
  ValueVerificationSchema,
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

const ContentSchema = z.object({
  measurements: MeasurementsSchema,
  shape: ShapeSchema,
  measurementProtocol: MeasurementProtocolSchema,
  bodyParameters: BodyParametersSchema,
  appearance: AppearanceSchema,
  provenance: ProvenanceSchema,
  verifications: z.array(ValueVerificationSchema).max(24).optional(),
});

export interface ValidationOptions {
  /** Sprache der Meldungen (Standard Deutsch). */
  locale?: Locale;
  /** Längeneinheit in Meldungen (Standard cm). */
  lengthUnit?: LengthUnit;
}

function checkRange(
  msg: MeasurementMessages,
  issues: ValidationIssue[],
  path: string,
  value: number | undefined,
  hard: { min: number; max: number } | undefined,
  soft: { min: number; max: number } | undefined,
  format: (v: number) => string,
  rationale?: string,
): void {
  if (value === undefined) return;
  const label = msg.field[path] ?? path;
  if (!Number.isFinite(value)) {
    issues.push({ path, severity: 'error', code: 'not-finite', message: msg.notFinite(label) });
    return;
  }
  if (hard && (value < hard.min || value > hard.max)) {
    issues.push({
      path,
      severity: 'error',
      code: 'out-of-hard-range',
      message: msg.outOfHard(label, format(value), format(hard.min), format(hard.max)),
    });
    return;
  }
  if (soft && (value < soft.min || value > soft.max)) {
    issues.push({
      path,
      severity: 'warning',
      code: 'out-of-soft-range',
      message: msg.outOfSoft(label, format(value), format(soft.min), format(soft.max), rationale),
    });
  }
}

export function validateProfile(content: ProfileContent, opts: ValidationOptions = {}): ValidationResult {
  const locale = opts.locale ?? 'de';
  const tag = LOCALE_TAG[locale];
  const msg = MEASUREMENT_MESSAGES[locale];
  const unit = opts.lengthUnit ?? 'cm';
  const fmt = (v: number, d = 0) => formatNumber(v, d, tag);
  const fmtMm = (mm: number) => formatLength(mm, unit, { locale: tag });
  const pctf = (f: number) => formatPercent(f, 0, tag);
  const check = (
    path: string,
    value: number | undefined,
    hard: { min: number; max: number } | undefined,
    soft: { min: number; max: number } | undefined,
    format: (v: number) => string,
    rationale?: string,
  ) => checkRange(msg, issues, path, value, hard, soft, format, rationale);
  const issues: ValidationIssue[] = [];

  const parsed = ContentSchema.safeParse(content);
  if (!parsed.success) {
    for (const iss of parsed.error.issues) {
      const path = iss.path.join('.');
      const label = msg.field[path];
      issues.push({
        path,
        severity: 'error',
        code: 'schema',
        message: (() => {
          const text = locale === 'de' ? iss.message : (msg.schema[iss.message] ?? msg.schemaInvalid);
          return label ? `${label}: ${text}` : text;
        })(),
      });
    }
    return finish(issues);
  }

  const { measurements: m, shape, measurementProtocol: proto, bodyParameters: body } = content;
  const lr = LENGTH_RANGES[proto.state];
  const cr = CIRCUMFERENCE_RANGES[proto.state];

  // --- Messwerte --------------------------------------------------------------------------------
  check('measurements.lengthMm', m.lengthMm, lr.hard, lr.soft, fmtMm, lr.rationale[locale]);
  const circFields = [
    ['measurements.circumferenceBaseMm', m.circumferenceBaseMm],
    ['measurements.circumferenceMidMm', m.circumferenceMidMm],
    ['measurements.circumferenceDistalMm', m.circumferenceDistalMm],
  ] as const;
  for (const [path, v] of circFields) {
    check(path, v, cr.hard, cr.soft, fmtMm, cr.rationale[locale]);
  }
  const givenCirc = circFields.map(([, v]) => v).filter((v): v is number => v !== undefined);
  if (givenCirc.length === 0) {
    issues.push({
      path: 'measurements.circumferenceMidMm',
      severity: 'error',
      code: 'circumference-missing',
      message: msg.circumferenceMissing,
    });
  } else if (givenCirc.length > 1) {
    const spread = Math.max(...givenCirc) / Math.min(...givenCirc);
    if (spread > SHAPE_RANGES.shaftCircumferenceSpread.soft.max) {
      issues.push({
        path: 'measurements.circumferenceBaseMm',
        severity: 'warning',
        code: 'circumference-spread',
        message: msg.circumferenceSpread(fmt(spread, 2)),
      });
    }
  }
  check('measurements.glansCircumferenceMm', m.glansCircumferenceMm, cr.hard, undefined, fmtMm);
  check('measurements.glansLengthMm', m.glansLengthMm, { min: 3, max: 200 }, undefined, fmtMm);

  if (m.glansLengthMm !== undefined && m.glansLengthMm >= m.lengthMm) {
    issues.push({
      path: 'measurements.glansLengthMm',
      severity: 'error',
      code: 'glans-longer-than-length',
      message: msg.glansLongerThanLength,
    });
  } else if (m.glansLengthMm !== undefined) {
    const ratio = m.glansLengthMm / m.lengthMm;
    const s = SHAPE_RANGES.glansLengthRatio.soft;
    if (ratio < s.min || ratio > s.max) {
      issues.push({
        path: 'measurements.glansLengthMm',
        severity: 'warning',
        code: 'glans-length-ratio',
        message: msg.glansLengthRatio(pctf(ratio), pctf(s.min), pctf(s.max)),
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
        message: msg.glansCircumferenceRatio(pctf(ratio), pctf(s.min), pctf(s.max)),
      });
    }
  }

  // --- Form ------------------------------------------------------------------------------------
  const deg = (v: number) => `${fmt(v)}°`;
  const plain = (v: number) => fmt(v, 2);
  check('shape.curvatureDeg', shape.curvatureDeg, SHAPE_RANGES.curvatureDeg.hard, SHAPE_RANGES.curvatureDeg.soft, deg);
  check('shape.curvatureDirectionDeg', shape.curvatureDirectionDeg, SHAPE_RANGES.curvatureDirectionDeg.hard, undefined, deg);
  check('shape.crossSectionRatio', shape.crossSectionRatio, SHAPE_RANGES.crossSectionRatio.hard, SHAPE_RANGES.crossSectionRatio.soft, plain);
  check('shape.foreskinCoverage', shape.foreskinCoverage, SHAPE_RANGES.foreskinCoverage.hard, undefined, plain);
  check('shape.elevationDeg', shape.elevationDeg, SHAPE_RANGES.elevationDeg.hard, undefined, deg);
  check('shape.glansScale', shape.glansScale, SHAPE_RANGES.glansScale.hard, SHAPE_RANGES.glansScale.soft, plain);
  if (shape.circumcision === 'circumcised' && shape.foreskinCoverage > 0) {
    issues.push({
      path: 'shape.foreskinCoverage',
      severity: 'info',
      code: 'foreskin-ignored',
      message: msg.foreskinIgnored,
    });
  }

  // --- Körper ----------------------------------------------------------------------------------
  const kg = (v: number) => `${fmt(v, 1)} kg`;
  const pct = (v: number) => formatPercent(v / 100, 1, tag);
  check('bodyParameters.heightMm', body.heightMm, BODY_RANGES.heightMm.hard, BODY_RANGES.heightMm.soft, fmtMm);
  check('bodyParameters.weightKg', body.weightKg, BODY_RANGES.weightKg.hard, BODY_RANGES.weightKg.soft, kg);
  check('bodyParameters.bodyFatPct', body.bodyFatPct, BODY_RANGES.bodyFatPct.hard, BODY_RANGES.bodyFatPct.soft, pct);
  check('bodyParameters.muscleMassKg', body.muscleMassKg, BODY_RANGES.muscleMassKg.hard, BODY_RANGES.muscleMassKg.soft, kg);
  check('bodyParameters.shoulderWidthMm', body.shoulderWidthMm, BODY_RANGES.shoulderWidthMm.hard, BODY_RANGES.shoulderWidthMm.soft, fmtMm);
  check('bodyParameters.hipWidthMm', body.hipWidthMm, BODY_RANGES.hipWidthMm.hard, BODY_RANGES.hipWidthMm.soft, fmtMm);
  check('bodyParameters.legLengthMm', body.legLengthMm, BODY_RANGES.legLengthMm.hard, BODY_RANGES.legLengthMm.soft, fmtMm);
  check('bodyParameters.hipHeightMm', body.hipHeightMm, BODY_RANGES.hipHeightMm.hard, BODY_RANGES.hipHeightMm.soft, fmtMm);
  check('bodyParameters.footLengthMm', body.footLengthMm, BODY_RANGES.footLengthMm.hard, BODY_RANGES.footLengthMm.soft, fmtMm);
  check('bodyParameters.pubicFatPadMm', body.pubicFatPadMm, BODY_RANGES.pubicFatPadMm.hard, BODY_RANGES.pubicFatPadMm.soft, fmtMm);
  check('bodyParameters.ageYears', body.ageYears, BODY_RANGES.ageYears.hard, BODY_RANGES.ageYears.soft, (v) => msg.years(fmt(v)));
  const ap = content.appearance;
  check('appearance.scrotumScale', ap.scrotumScale, APPEARANCE_RANGES.scrotumScale.hard, APPEARANCE_RANGES.scrotumScale.soft, plain);
  check('appearance.scrotumHang', ap.scrotumHang, APPEARANCE_RANGES.scrotumHang.hard, undefined, plain);
  check('appearance.veinProminence', ap.veinProminence, APPEARANCE_RANGES.veinProminence.hard, undefined, plain);
  check('appearance.glansTone', ap.glansTone, APPEARANCE_RANGES.glansTone.hard, undefined, plain);
  check('shape.coronaProminence', shape.coronaProminence, SHAPE_RANGES.coronaProminence.hard, undefined, plain);
  check('shape.ventralRidge', shape.ventralRidge, SHAPE_RANGES.ventralRidge.hard, undefined, plain);

  if (body.heightMm !== undefined) {
    for (const [path, v] of [
      ['bodyParameters.legLengthMm', body.legLengthMm],
      ['bodyParameters.hipHeightMm', body.hipHeightMm],
      ['bodyParameters.footLengthMm', body.footLengthMm],
      ['bodyParameters.shoulderWidthMm', body.shoulderWidthMm],
      ['bodyParameters.hipWidthMm', body.hipWidthMm],
    ] as const) {
      if (v !== undefined && v >= body.heightMm * 0.7) {
        issues.push({
          path,
          severity: 'error',
          code: 'body-proportion',
          message: msg.bodyProportion(msg.field[path] ?? path, fmtMm(v), fmtMm(body.heightMm)),
        });
      }
    }
  }
  if (body.hipHeightMm !== undefined && body.legLengthMm !== undefined && body.hipHeightMm <= body.legLengthMm) {
    issues.push({ path: 'bodyParameters.hipHeightMm', severity: 'warning', code: 'hip-below-inseam', message: msg.hipBelowInseam });
  }
  if (body.muscleMassKg !== undefined && body.weightKg !== undefined && body.muscleMassKg >= body.weightKg) {
    issues.push({
      path: 'bodyParameters.muscleMassKg',
      severity: 'error',
      code: 'muscle-exceeds-weight',
      message: msg.muscleExceedsWeight,
    });
  }

  // --- Geometrische Machbarkeit ----------------------------------------------------------------
  if (!issues.some((i) => i.severity === 'error')) {
    const r = resolveModel(content, locale);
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
            message: msg.curvatureInfeasible,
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
