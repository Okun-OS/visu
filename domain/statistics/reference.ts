/**
 * Einordnung eines Werts in Referenzdaten – nur bei passendem Protokoll (ADR-0008).
 *
 * Ergebnisse sind rein statistisch beschreibend („Anteil der Referenzpopulation mit kleinerem Wert
 * unter Normalverteilungsannahme“). Es gibt keine Bewertung, Norm- oder Attraktivitätsaussage.
 */
import type { MeasurementProtocol, Profile, ProfileContent, Provenance } from '../measurement/schema';
import { DATASETS, type DatasetMeasure, type ReferenceDataset } from './datasets';
import { normalCdf, normalQuantile, summarize, type Summary } from './descriptive';

export type Compatibility = 'compatible' | 'uncertain' | 'incompatible';

export interface CompatibilityResult {
  dataset: ReferenceDataset;
  compatibility: Compatibility;
  reasons: string[];
}

const worst = (a: Compatibility, b: Compatibility): Compatibility =>
  a === 'incompatible' || b === 'incompatible' ? 'incompatible' : a === 'uncertain' || b === 'uncertain' ? 'uncertain' : 'compatible';

export function datasetCompatibility(
  dataset: ReferenceDataset,
  protocol: Omit<MeasurementProtocol, 'notes'>,
  curvatureDeg: number,
): CompatibilityResult {
  const reasons: string[] = [];
  let c: Compatibility = 'compatible';
  const dp = dataset.protocol;
  if (dp.state !== protocol.state) {
    reasons.push('Anderer Zustand (erigiert/schlaff/gestreckt).');
    c = 'incompatible';
  }
  if (protocol.measuredBy !== dp.measuredBy) {
    reasons.push(
      dp.measuredBy === 'clinician'
        ? 'Referenz: Messung durch Fachpersonal; dein Wert: ' + (protocol.measuredBy === 'self' ? 'Selbstmessung.' : 'Messart unbekannt.')
        : 'Referenz: Selbstmessung; dein Wert: ' + (protocol.measuredBy === 'clinician' ? 'Fachpersonal.' : 'Messart unbekannt.'),
    );
    c = worst(c, 'uncertain');
  }
  if (dataset.measure === 'length') {
    if (dp.lengthReference !== 'unknown' && protocol.lengthReference !== 'unknown' && dp.lengthReference !== protocol.lengthReference) {
      reasons.push('Anderer Längenbezug (Knochen-gedrückt vs. Hautoberfläche) – systematischer Unterschied.');
      c = 'incompatible';
    } else if (dp.lengthReference === 'unknown' || protocol.lengthReference === 'unknown') {
      reasons.push('Längenbezug auf mindestens einer Seite unbekannt.');
      c = worst(c, 'uncertain');
    }
    if (curvatureDeg > 0 && (dp.lengthPath === 'unknown' || protocol.lengthPath === 'unknown' || dp.lengthPath !== protocol.lengthPath)) {
      reasons.push('Bei Krümmung hängt die Länge vom Messpfad ab; Pfad der Referenz bzw. Eingabe nicht eindeutig.');
      c = worst(c, 'uncertain');
    }
  } else if (dp.circumferencePositions.length === 0) {
    reasons.push('Messposition des Umfangs in der Referenz nicht geprüft.');
    c = worst(c, 'uncertain');
  } else if (!dp.circumferencePositions.includes(protocol.primaryCircumference)) {
    reasons.push('Umfang wurde an einer anderen Position gemessen als in der Referenz.');
    c = 'incompatible';
  }
  if (dataset.verification === 'secondary') {
    reasons.push('Quelle nur über Sekundärquellen geprüft.');
    c = worst(c, 'uncertain');
  }
  return { dataset, compatibility: c, reasons };
}

export function datasetsFor(measure: DatasetMeasure, protocol: Omit<MeasurementProtocol, 'notes'>, curvatureDeg: number): CompatibilityResult[] {
  return DATASETS.filter((d) => d.measure === measure).map((d) => datasetCompatibility(d, protocol, curvatureDeg));
}

export interface Placement {
  z: number;
  /** Anteil der Referenzpopulation mit kleinerem Wert (0–1) unter Normalverteilungsannahme. */
  fractionBelow: number;
  /** Am Rand der Verteilung (|z| > 2,5) ist die Normalverteilungsannahme besonders unsicher. */
  inTail: boolean;
}

export function placement(valueMm: number, dataset: ReferenceDataset): Placement {
  const { meanMm, sdMm } = dataset.distribution;
  const z = (valueMm - meanMm) / sdMm;
  return { z, fractionBelow: normalCdf(valueMm, meanMm, sdMm), inTail: Math.abs(z) > 2.5 };
}

/** Darstellung eines Anteils ohne Scheingenauigkeit an den Rändern. */
export function formatFraction(f: number): string {
  if (f < 0.001) return '< 0,1 %';
  if (f > 0.999) return '> 99,9 %';
  return `${(f * 100).toLocaleString('de-DE', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} %`;
}

export const NOMOGRAM_PERCENTILES = [0.025, 0.05, 0.25, 0.5, 0.75, 0.95, 0.975] as const;

export function nomogram(dataset: ReferenceDataset): { p: number; valueMm: number }[] {
  const { meanMm, sdMm } = dataset.distribution;
  return NOMOGRAM_PERCENTILES.map((p) => ({ p, valueMm: normalQuantile(p, meanMm, sdMm) }));
}

/** Wert der für die Metrik verwendet wird (Länge laut Eingabe bzw. primärer Umfang). */
export function valueForMeasure(content: ProfileContent, measure: DatasetMeasure): number | undefined {
  if (measure === 'length') return content.measurements.lengthMm;
  const pos = content.measurementProtocol.primaryCircumference;
  const m = content.measurements;
  return pos === 'base' ? m.circumferenceBaseMm : pos === 'mid' ? m.circumferenceMidMm : m.circumferenceDistalMm;
}

export interface CollectionGroup {
  provenance: Provenance;
  state: Profile['measurementProtocol']['state'];
  n: number;
  length: Summary;
  circumference: Summary | null;
  heightRatio: Summary | null;
  /** Unterschiedliche Längenbezüge innerhalb der Gruppe → Hinweis. */
  mixedProtocols: boolean;
}

/**
 * Deskriptive Statistik der lokalen Sammlung – strikt getrennt nach Herkunft und Zustand.
 * Umfang nur aus tatsächlich eingegebenen Werten der primären Position (keine Annahmen).
 */
export function collectionStatistics(profiles: readonly ProfileContent[]): CollectionGroup[] {
  const groups = new Map<string, ProfileContent[]>();
  for (const p of profiles) {
    const key = `${p.provenance}|${p.measurementProtocol.state}`;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  const order: Provenance[] = ['selfReported', 'reference', 'synthetic'];
  return [...groups.entries()]
    .map(([key, ps]) => {
      const [provenance, state] = key.split('|') as [Provenance, CollectionGroup['state']];
      const lengths = ps.map((p) => p.measurements.lengthMm);
      const circs = ps.map((p) => valueForMeasure(p, 'circumference')).filter((v): v is number => v !== undefined);
      const ratios = ps.filter((p) => p.bodyParameters.heightMm).map((p) => p.measurements.lengthMm / p.bodyParameters.heightMm!);
      const refs = new Set(ps.map((p) => p.measurementProtocol.lengthReference));
      return {
        provenance,
        state,
        n: ps.length,
        length: summarize(lengths),
        circumference: circs.length ? summarize(circs) : null,
        heightRatio: ratios.length ? summarize(ratios) : null,
        mixedProtocols: refs.size > 1,
      };
    })
    .sort((a, b) => order.indexOf(a.provenance) - order.indexOf(b.provenance) || a.state.localeCompare(b.state));
}
