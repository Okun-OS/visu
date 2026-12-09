/**
 * Umschalten zwischen Zuständen (erigiert ⇄ schlaff ⇄ gestreckt) eines Profils.
 *
 * Nur mit **eingegebenen** Maßen des anderen Zustands (`measurements.otherState`) – Maße werden nie aus einem anderen
 * Zustand abgeleitet (Briefing: keine stillen Korrekturen, keine erfundenen Zusammenhänge). Der bisherige Hauptzustand
 * wird dabei vollständig (alle Maße und Pose) zum „anderen Zustand“: Umschalten ist verlustfrei hin und zurück.
 * Ohne gespeicherte Pose gelten Darstellungsannahmen (nur Pose/Vorhaut, keine Maße): schlaff hängend (−70°), Vorhaut
 * bedeckt die Eichel (unbeschnitten); erigiert/gestreckt waagerecht, Vorhaut zurückgezogen.
 */
import type { Measurements, OtherStateMeasurements, PenileState, ProfileContent } from './schema';

/** Hängewinkel im schlaffen Zustand (Darstellungsannahme, wie Referenzvorlage „schlaff“). */
export const FLACCID_ELEVATION_DEG = -70;

const MEASURE_KEYS = ['lengthMm', 'circumferenceBaseMm', 'circumferenceMidMm', 'circumferenceDistalMm', 'glansLengthMm', 'glansCircumferenceMm'] as const;

export function availableStates(c: ProfileContent): PenileState[] {
  const out: PenileState[] = [c.measurementProtocol.state];
  const o = c.measurements.otherState;
  if (o && o.state !== c.measurementProtocol.state) out.push(o.state);
  return out;
}

/** Inhalt im gewünschten Zustand, oder `null`, wenn dafür keine Maße vorliegen. */
export function withState(c: ProfileContent, state: PenileState): ProfileContent | null {
  if (c.measurementProtocol.state === state) return c;
  const o = c.measurements.otherState;
  if (!o || o.state !== state) return null;
  const m = c.measurements;
  const next = structuredClone(c);
  const measurements: Measurements = { lengthMm: o.lengthMm };
  const previous: OtherStateMeasurements = {
    state: c.measurementProtocol.state,
    lengthMm: m.lengthMm,
    pose: { elevationDeg: c.shape.elevationDeg, curvatureDeg: c.shape.curvatureDeg, foreskinCoverage: c.shape.foreskinCoverage },
  };
  for (const k of MEASURE_KEYS) {
    if (o[k] !== undefined) measurements[k] = o[k];
    if (m[k] !== undefined) previous[k] = m[k];
  }
  measurements.otherState = previous;
  next.measurements = measurements;
  const primary = o.circumferenceMidMm !== undefined ? 'mid' : o.circumferenceBaseMm !== undefined ? 'base' : o.circumferenceDistalMm !== undefined ? 'distal' : c.measurementProtocol.primaryCircumference;
  next.measurementProtocol = { ...c.measurementProtocol, state, primaryCircumference: primary };
  const uncut = c.shape.circumcision === 'uncircumcised';
  const pose =
    o.pose ??
    (state === 'flaccid'
      ? { elevationDeg: FLACCID_ELEVATION_DEG, curvatureDeg: 0, foreskinCoverage: uncut ? 1 : c.shape.foreskinCoverage }
      : { elevationDeg: 0, curvatureDeg: c.shape.curvatureDeg, foreskinCoverage: uncut ? 0.2 : c.shape.foreskinCoverage });
  next.shape = { ...c.shape, ...pose };
  return next;
}
