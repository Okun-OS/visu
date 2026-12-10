/**
 * Foto-Messung (rein, ohne Bild- oder DOM-Zugriff): Maßstab aus zwei angetippten Skalenmarken, Messwert aus den
 * Messpunkten und Plausibilitätshinweise.
 *
 * Annahmen (in der Anleitung erklärt):
 * - Maßstab und Messstrecke liegen in **einer Ebene**, die Kamera blickt senkrecht darauf (keine Perspektivkorrektur,
 *   kein Ausgleich von Objektivverzeichnung). Dann ist der Bildmaßstab in dieser Ebene überall gleich.
 * - Gemessen wird **entlang des Maßstabs**: Die Strecke zwischen den Messpunkten wird auf die Richtung der beiden
 *   Skalenmarken projiziert – genau wie das Ablesen an einem angelegten Zollstock oder Lineal. Seitlicher Versatz
 *   (z. B. Scheitel nicht direkt über der Ferse) verfälscht den Wert daher nicht.
 * - Umfang: Ein Foto kann keinen Umfang „ausrechnen“. Gemessen wird die **Ablesung** am umgelegten Maßband:
 *   zwei beschriftete Marken (Werte eingegeben) und die Stelle, an der das Null-Ende die Skala trifft; der Wert wird
 *   zwischen den Marken interpoliert.
 *
 * Alle Ergebnisse in Millimetern; Punkte in Bildpixeln des (neu codierten) Fotos.
 */
import { BODY_RANGES, CIRCUMFERENCE_RANGES, LENGTH_RANGES, type Range } from '../measurement/ranges';
import type { PenileState } from '../measurement/schema';
import type { ImagePoint, MeasurementConditions, MeasurementKind, PhotoMeasurement } from './types';

/** Stabile Codes der Plausibilitätshinweise (werden in `PhotoMeasurement.warnings` gespeichert und übersetzt angezeigt). */
export type PhotoWarningCode =
  /** Foto nicht direkt mit der Kamera aufgenommen (Galerie/Datei). */
  | 'not-live'
  /** Ein Punkt liegt außerhalb des Bildes. */
  | 'point-outside'
  /** Maßstab kürzer als 20 % der gemessenen Strecke – kleine Antipp-Fehler wirken sich stark aus. */
  | 'scale-too-short'
  /** Maßstab (Körpergröße) mehr als 5° gegen die Bildsenkrechte geneigt. */
  | 'ruler-tilted'
  /** Messstrecke weicht deutlich von der Richtung des Maßstabs ab (bzw. Ablesestelle nicht auf der Linie der Marken). */
  | 'points-off-axis'
  /** Umfang: Ablesestelle liegt deutlich außerhalb der beiden Marken (Extrapolation). */
  | 'reading-outside-marks'
  /** Wert außerhalb des dokumentierten Plausibilitätsbereichs. */
  | 'out-of-range'
  /** Geschätzte Unsicherheit durch das Antippen ist hoch (Foto zu klein/zu weit weg, Marken zu nah beieinander). */
  | 'low-precision';

export const PHOTO_WARNING_CODES: readonly PhotoWarningCode[] = [
  'not-live',
  'point-outside',
  'scale-too-short',
  'ruler-tilted',
  'points-off-axis',
  'reading-outside-marks',
  'out-of-range',
  'low-precision',
];

/** Schwellen der Plausibilitätsprüfung (dokumentiert, keine stillen Korrekturen). */
export const PHOTO_THRESHOLDS = {
  /** Neigung des Zollstocks gegen die Bildsenkrechte (nur Körpergröße). */
  maxTiltDeg: 5,
  /** Winkel zwischen Messstrecke und Maßstab. */
  maxAxisDeviationDeg: 10,
  /** Mindestlänge des Maßstabs relativ zur gemessenen Strecke. */
  minScaleRatio: 0.2,
  /** Umfang: zulässige Extrapolation über die Marken hinaus (Anteil des Markenabstands). */
  maxExtrapolation: 0.25,
  /** Umfang: zulässiger Abstand der Ablesestelle von der Linie der Marken (Anteil des Markenabstands). */
  maxReadingOffLine: 0.35,
  /** Angenommene Antipp-Genauigkeit je Punkt (Bildpixel, mit Lupe). */
  tapSigmaPx: 2,
  /** Ab dieser relativen Unsicherheit wird gewarnt. */
  maxRelativeUncertainty: 0.015,
} as const;

/** Anzahl der Messpunkte je Art (ohne die beiden Maßstabsmarken). */
export const POINT_COUNT: Record<MeasurementKind, number> = { bodyHeight: 2, penisLength: 2, penisGirth: 1 };

export interface PhotoScale {
  a: ImagePoint;
  b: ImagePoint;
  /** Abstand der Marken laut Skala (mm, > 0). */
  distanceMm: number;
  /** Skalenwert an Marke a (nur Umfang). */
  startMm?: number;
}

export interface PhotoMeasureInput {
  kind: MeasurementKind;
  scale: PhotoScale;
  /** Körpergröße: [Boden/Ferse, Scheitel]; Penislänge: [Null am Schambein, Spitze]; Umfang: [Ablesestelle]. */
  points: ImagePoint[];
  image: { width: number; height: number };
  liveCapture: boolean;
  /** Weicher Plausibilitätsbereich des Werts (mm), optional. */
  softRange?: Range;
}

export type PhotoMeasureError = 'scale-degenerate' | 'distance-invalid' | 'points-missing' | 'points-degenerate';

export type PhotoMeasureResult =
  | {
      ok: true;
      /** Messwert, auf ganze Millimeter gerundet (Antipp-Genauigkeit liegt darüber). */
      valueMm: number;
      /** Ungerundeter Wert. */
      rawMm: number;
      mmPerPx: number;
      /** Länge des Maßstabs im Bild (px). */
      scalePx: number;
      /** Gemessene Strecke entlang des Maßstabs (px); beim Umfang Abstand Marke a → Ablesestelle. */
      measuredPx: number;
      /** Neigung des Maßstabs gegen die Bildsenkrechte (Grad, 0…90). */
      tiltDeg: number;
      /** Winkel zwischen Messstrecke und Maßstab (Grad, 0…90); beim Umfang `null`. */
      axisDeviationDeg: number | null;
      /** Geschätzte Unsicherheit durch das Antippen (± mm, 1 σ, aufgerundet auf 0,5 mm). */
      tapUncertaintyMm: number;
      warnings: PhotoWarningCode[];
    }
  | { ok: false; error: PhotoMeasureError };

const sub = (p: ImagePoint, q: ImagePoint): ImagePoint => ({ x: p.x - q.x, y: p.y - q.y });
const dot = (p: ImagePoint, q: ImagePoint) => p.x * q.x + p.y * q.y;
const cross = (p: ImagePoint, q: ImagePoint) => p.x * q.y - p.y * q.x;
const len = (p: ImagePoint) => Math.hypot(p.x, p.y);
const DEG = 180 / Math.PI;
const finitePoint = (p: ImagePoint | undefined): p is ImagePoint => !!p && Number.isFinite(p.x) && Number.isFinite(p.y);

/** Liegt der Punkt innerhalb des Bildes (Rand eingeschlossen)? */
export function insideImage(p: ImagePoint, image: { width: number; height: number }): boolean {
  return p.x >= 0 && p.y >= 0 && p.x <= image.width && p.y <= image.height;
}

/** Abstand zweier Punkte (px). */
export function distancePx(p: ImagePoint, q: ImagePoint): number {
  return len(sub(p, q));
}

/**
 * Maßstab aus zwei beschrifteten Marken eines Maßbands (Umfang): Werte in mm. Die Marken werden so sortiert, dass
 * `a` den kleineren Wert hat (Abstand immer positiv); `null` bei gleichen oder ungültigen Werten.
 */
export function markScale(p: ImagePoint, pValueMm: number, q: ImagePoint, qValueMm: number): PhotoScale | null {
  if (!Number.isFinite(pValueMm) || !Number.isFinite(qValueMm) || pValueMm === qValueMm || pValueMm < 0 || qValueMm < 0) return null;
  return pValueMm < qValueMm
    ? { a: p, b: q, distanceMm: qValueMm - pValueMm, startMm: pValueMm }
    : { a: q, b: p, distanceMm: pValueMm - qValueMm, startMm: qValueMm };
}

/** Weicher Plausibilitätsbereich je Messart (Körpergröße bzw. Penismaße im angegebenen Zustand). */
export function softRangeFor(kind: MeasurementKind, state: PenileState): Range {
  switch (kind) {
    case 'bodyHeight':
      return BODY_RANGES.heightMm.soft;
    case 'penisLength':
      return LENGTH_RANGES[state].soft;
    case 'penisGirth':
      return CIRCUMFERENCE_RANGES[state].soft;
  }
}

const roundUpHalf = (v: number) => Math.ceil(v * 2 - 1e-9) / 2;

/** Berechnet den Messwert und die Plausibilitätshinweise. */
export function computePhotoMeasurement(input: PhotoMeasureInput): PhotoMeasureResult {
  const { kind, scale, image } = input;
  if (!finitePoint(scale.a) || !finitePoint(scale.b)) return { ok: false, error: 'scale-degenerate' };
  if (!Number.isFinite(scale.distanceMm) || scale.distanceMm <= 0) return { ok: false, error: 'distance-invalid' };
  const axis = sub(scale.b, scale.a);
  const scalePx = len(axis);
  if (scalePx < 1) return { ok: false, error: 'scale-degenerate' };
  const points = input.points.slice(0, POINT_COUNT[kind]);
  if (points.length < POINT_COUNT[kind] || !points.every(finitePoint)) return { ok: false, error: 'points-missing' };

  const u: ImagePoint = { x: axis.x / scalePx, y: axis.y / scalePx };
  const mmPerPx = scale.distanceMm / scalePx;
  const tiltDeg = Math.acos(Math.min(1, Math.abs(u.y))) * DEG;
  const sigma = PHOTO_THRESHOLDS.tapSigmaPx;
  const warnings: PhotoWarningCode[] = [];

  let rawMm: number;
  let measuredPx: number;
  let axisDeviationDeg: number | null = null;
  let uncertainty: number;

  if (kind === 'penisGirth') {
    const rel = sub(points[0]!, scale.a);
    const t = dot(rel, u) / scalePx;
    measuredPx = t * scalePx;
    rawMm = (scale.startMm ?? 0) + t * scale.distanceMm;
    // Ablesepunkt ± σ, Marken a und b je ± σ (lineare Interpolation)
    uncertainty = mmPerPx * sigma * Math.sqrt(1 + (1 - t) ** 2 + t ** 2);
    if (t < -PHOTO_THRESHOLDS.maxExtrapolation || t > 1 + PHOTO_THRESHOLDS.maxExtrapolation) warnings.push('reading-outside-marks');
    if (Math.abs(cross(u, rel)) > PHOTO_THRESHOLDS.maxReadingOffLine * scalePx) warnings.push('points-off-axis');
  } else {
    const d = sub(points[1]!, points[0]!);
    const dLen = len(d);
    if (dLen < 1) return { ok: false, error: 'points-degenerate' };
    measuredPx = Math.abs(dot(d, u));
    rawMm = measuredPx * mmPerPx;
    axisDeviationDeg = Math.acos(Math.min(1, measuredPx / dLen)) * DEG;
    // Relativer Fehler aus Messstrecke und Maßstab (je zwei Punkte ± σ)
    const rel = Math.SQRT2 * sigma * Math.hypot(1 / Math.max(measuredPx, 1), 1 / scalePx);
    uncertainty = rawMm * rel;
    if (kind === 'bodyHeight' && tiltDeg > PHOTO_THRESHOLDS.maxTiltDeg) warnings.push('ruler-tilted');
    if (axisDeviationDeg > PHOTO_THRESHOLDS.maxAxisDeviationDeg) warnings.push('points-off-axis');
    if (scalePx < PHOTO_THRESHOLDS.minScaleRatio * measuredPx) warnings.push('scale-too-short');
  }

  const valueMm = Math.round(rawMm);
  if (!(valueMm > 0)) return { ok: false, error: 'points-degenerate' };
  const tapUncertaintyMm = roundUpHalf(uncertainty);
  if (![scale.a, scale.b, ...points].every((p) => insideImage(p, image))) warnings.push('point-outside');
  if (uncertainty / rawMm > PHOTO_THRESHOLDS.maxRelativeUncertainty) warnings.push('low-precision');
  if (input.softRange && (valueMm < input.softRange.min || valueMm > input.softRange.max)) warnings.push('out-of-range');
  if (!input.liveCapture) warnings.push('not-live');

  return {
    ok: true,
    valueMm,
    rawMm,
    mmPerPx,
    scalePx,
    measuredPx,
    tiltDeg,
    axisDeviationDeg,
    tapUncertaintyMm,
    // Feste Reihenfolge (wichtigste zuerst), keine Duplikate
    warnings: PHOTO_WARNING_CODES.filter((c) => warnings.includes(c)),
  };
}

/** Ergebnis als gemeinsamer Datensatz (für Sitzungsspeicher und optionale Verifizierung). */
export function toPhotoMeasurement(
  input: PhotoMeasureInput,
  result: Extract<PhotoMeasureResult, { ok: true }>,
  capturedAt: string,
  conditions?: MeasurementConditions,
): PhotoMeasurement {
  const pt = (p: ImagePoint) => ({ x: p.x, y: p.y });
  return {
    kind: input.kind,
    valueMm: result.valueMm,
    scale: {
      a: pt(input.scale.a),
      b: pt(input.scale.b),
      distanceMm: input.scale.distanceMm,
      ...(input.scale.startMm !== undefined ? { startMm: input.scale.startMm } : {}),
    },
    points: input.points.slice(0, POINT_COUNT[input.kind]).map(pt),
    image: { width: input.image.width, height: input.image.height },
    liveCapture: input.liveCapture,
    capturedAt,
    warnings: [...result.warnings],
    tapUncertaintyMm: result.tapUncertaintyMm,
    ...(conditions ? { conditions: { ...conditions } } : {}),
  };
}
