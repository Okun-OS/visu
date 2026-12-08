/**
 * Vergleiche: gespeicherte Gruppen, Protokoll-Kompatibilität und Differenzen.
 */
import { z } from 'zod';
import type { MeasurementProtocol, ProfileContent } from '../measurement/schema';
import type { ModelMetrics } from '../model/metrics';
import { heightRatio } from '../model/metrics';

export const CameraModeSchema = z.enum(['side', 'front', 'top', 'free']);
export type CameraMode = z.infer<typeof CameraModeSchema>;

export const ComparisonSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(80),
  profileIds: z.array(z.string()).min(1).max(8),
  baselineProfileId: z.string().optional(),
  cameraMode: CameraModeSchema,
  displayMode: z.enum(['sideBySide', 'overlay']),
  referenceObjectIds: z.array(z.string()).max(8),
  calibrationId: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Comparison = z.infer<typeof ComparisonSchema>;

const LABELS: Record<string, Record<string, string>> = {
  state: { erect: 'erigiert', flaccid: 'schlaff', stretched: 'gestreckt' },
  lengthReference: { bonePressed: 'Knochen-gedrückt', skinSurface: 'ab Hautoberfläche', unknown: 'unbekannt' },
  lengthPath: { straight: 'gerade Strecke', alongCurvature: 'entlang der Krümmung', unknown: 'unbekannt' },
  primaryCircumference: { base: 'Basis', mid: 'Schaftmitte', distal: 'unterhalb der Eichel' },
  measuredBy: { self: 'selbst', clinician: 'Fachpersonal', unknown: 'unbekannt' },
};

export interface ProtocolDifference {
  field: keyof Omit<MeasurementProtocol, 'notes'>;
  a: string;
  b: string;
  /** `mismatch`: unterschiedliche bekannte Werte; `uncertain`: mindestens einer unbekannt. */
  kind: 'mismatch' | 'uncertain';
  message: string;
}

const FIELD_LABEL: Record<ProtocolDifference['field'], string> = {
  state: 'Zustand',
  lengthReference: 'Längenbezug',
  lengthPath: 'Längenpfad',
  primaryCircumference: 'Umfangsposition',
  measuredBy: 'Messung durch',
};

/** Vergleicht zwei Messprotokolle. Leere Liste = direkt vergleichbar. */
export function compareProtocols(a: MeasurementProtocol, b: MeasurementProtocol): ProtocolDifference[] {
  const out: ProtocolDifference[] = [];
  for (const field of ['state', 'lengthReference', 'lengthPath', 'primaryCircumference', 'measuredBy'] as const) {
    const va = a[field];
    const vb = b[field];
    if (va === vb) continue;
    const unknown = va === 'unknown' || vb === 'unknown';
    const la = LABELS[field]?.[va] ?? va;
    const lb = LABELS[field]?.[vb] ?? vb;
    out.push({
      field,
      a: la,
      b: lb,
      kind: unknown ? 'uncertain' : 'mismatch',
      message: `${FIELD_LABEL[field]}: ${la} ↔ ${lb}${unknown ? ' (Vergleichbarkeit unsicher)' : ' (nicht direkt vergleichbar)'}`,
    });
  }
  return out;
}

export interface ComparisonItem {
  id: string;
  alias: string;
  content: ProfileContent;
  metrics: ModelMetrics;
}

export type MetricKey =
  | 'length'
  | 'visibleArc'
  | 'chord'
  | 'circumferenceBase'
  | 'circumferenceMid'
  | 'circumferenceDistal'
  | 'glansCircumference'
  | 'volume'
  | 'heightRatio';

export interface DiffCell {
  id: string;
  value: number | null;
  diffAbs: number | null;
  diffPct: number | null;
}

export interface DiffRow {
  key: MetricKey;
  label: string;
  unit: 'mm' | 'mm3' | 'ratio';
  /** Wert stammt aus Eingabe (`input`) oder Modell (`model`). */
  basis: 'input' | 'model';
  cells: DiffCell[];
}

const METRICS: { key: MetricKey; label: string; unit: DiffRow['unit']; basis: DiffRow['basis']; get: (i: ComparisonItem) => number | null }[] = [
  { key: 'length', label: 'Länge (Eingabe laut Protokoll)', unit: 'mm', basis: 'input', get: (i) => i.content.measurements.lengthMm },
  { key: 'visibleArc', label: 'Sichtbare Länge (Bogen)', unit: 'mm', basis: 'model', get: (i) => i.metrics.visibleArcLengthMm },
  { key: 'chord', label: 'Sichtbare gerade Strecke', unit: 'mm', basis: 'model', get: (i) => i.metrics.visibleChordMm },
  { key: 'circumferenceBase', label: 'Umfang Basis', unit: 'mm', basis: 'model', get: (i) => i.metrics.crossSections[0]?.circumferenceMm ?? null },
  { key: 'circumferenceMid', label: 'Umfang Schaftmitte', unit: 'mm', basis: 'model', get: (i) => i.metrics.crossSections[1]?.circumferenceMm ?? null },
  { key: 'circumferenceDistal', label: 'Umfang unterhalb der Eichel', unit: 'mm', basis: 'model', get: (i) => i.metrics.crossSections[2]?.circumferenceMm ?? null },
  { key: 'glansCircumference', label: 'Eichelumfang', unit: 'mm', basis: 'model', get: (i) => i.metrics.glansCircumferenceMm },
  { key: 'volume', label: 'Volumen (Modellschätzung)', unit: 'mm3', basis: 'model', get: (i) => i.metrics.volumeModelMm3 },
  { key: 'heightRatio', label: 'Verhältnis zur Körpergröße', unit: 'ratio', basis: 'input', get: (i) => heightRatio(i.content) },
];

/** Differenzen jedes Modells gegenüber der Basis (absolut und prozentual). */
export function computeDifferences(items: ComparisonItem[], baselineId: string): DiffRow[] {
  const baseline = items.find((i) => i.id === baselineId) ?? items[0];
  if (!baseline) return [];
  return METRICS.map((m) => {
    const bv = m.get(baseline);
    return {
      key: m.key,
      label: m.label,
      unit: m.unit,
      basis: m.basis,
      cells: items.map((i) => {
        const v = m.get(i);
        if (v === null || bv === null) return { id: i.id, value: v, diffAbs: null, diffPct: null };
        return { id: i.id, value: v, diffAbs: v - bv, diffPct: bv !== 0 ? (v - bv) / bv : null };
      }),
    };
  });
}

/** Paarweise Protokollhinweise aller Modelle gegenüber der Basis. */
export function protocolWarnings(items: ComparisonItem[], baselineId: string): { id: string; differences: ProtocolDifference[] }[] {
  const baseline = items.find((i) => i.id === baselineId) ?? items[0];
  if (!baseline) return [];
  return items
    .filter((i) => i.id !== baseline.id)
    .map((i) => ({ id: i.id, differences: compareProtocols(baseline.content.measurementProtocol, i.content.measurementProtocol) }))
    .filter((w) => w.differences.length > 0);
}
