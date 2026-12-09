/**
 * Vergleiche: gespeicherte Gruppen, Protokoll-Kompatibilität und Differenzen.
 */
import { z } from 'zod';
import type { Locale } from '../i18n/locale';
import type { MeasurementProtocol, ProfileContent } from '../measurement/schema';
import type { ModelMetrics } from '../model/metrics';
import { heightRatio } from '../model/metrics';
import { MAX_COMPARE } from './lineup';

export const CameraModeSchema = z.enum(['side', 'front', 'top', 'free']);
export type CameraMode = z.infer<typeof CameraModeSchema>;

export const ComparisonSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(80),
  profileIds: z.array(z.string()).min(1).max(MAX_COMPARE),
  baselineProfileId: z.string().optional(),
  cameraMode: CameraModeSchema,
  displayMode: z.enum(['sideBySide', 'overlay']),
  referenceObjectIds: z.array(z.string()).max(8),
  calibrationId: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Comparison = z.infer<typeof ComparisonSchema>;

export interface ProtocolDifference {
  field: keyof Omit<MeasurementProtocol, 'notes'>;
  a: string;
  b: string;
  /** `mismatch`: unterschiedliche bekannte Werte; `uncertain`: mindestens einer unbekannt. */
  kind: 'mismatch' | 'uncertain';
  message: string;
}

type ProtocolField = ProtocolDifference['field'];

/**
 * Sichtbare Texte des Vergleichs in allen Oberflächensprachen (Deutsch = Quellsprache;
 * Englisch/Französisch müssen denselben Aufbau haben).
 */
const de = {
  /** Feldnamen des Messprotokolls. */
  field: {
    state: 'Zustand',
    lengthReference: 'Längenbezug',
    lengthPath: 'Längenpfad',
    primaryCircumference: 'Umfangsposition',
    measuredBy: 'Messung durch',
  } satisfies Record<ProtocolField, string>,
  /** Kurzbezeichnungen der Protokollwerte. */
  value: {
    state: { erect: 'erigiert', flaccid: 'schlaff', stretched: 'gestreckt' },
    lengthReference: { bonePressed: 'Knochen-gedrückt', skinSurface: 'ab Hautoberfläche', unknown: 'unbekannt' },
    lengthPath: { straight: 'gerade Strecke', alongCurvature: 'entlang der Krümmung', unknown: 'unbekannt' },
    primaryCircumference: { base: 'Basis', mid: 'Schaftmitte', distal: 'unterhalb der Eichel' },
    measuredBy: { self: 'selbst', clinician: 'Fachpersonal', unknown: 'unbekannt' },
  } satisfies { [F in ProtocolField]: Record<MeasurementProtocol[F], string> },
  mismatch: (field: string, a: string, b: string) => `${field}: ${a} ↔ ${b} (nicht direkt vergleichbar)`,
  uncertain: (field: string, a: string, b: string) => `${field}: ${a} ↔ ${b} (Vergleichbarkeit unsicher)`,
  /** Bezeichnungen der Kennzahlen in der Differenztabelle. */
  metric: {
    length: 'Länge (Eingabe laut Protokoll)',
    visibleArc: 'Sichtbare Länge (Bogen)',
    chord: 'Sichtbare gerade Strecke',
    circumferenceBase: 'Umfang Basis',
    circumferenceMid: 'Umfang Schaftmitte',
    circumferenceDistal: 'Umfang unterhalb der Eichel',
    glansCircumference: 'Eichelumfang',
    volume: 'Volumen (Modellschätzung)',
    heightRatio: 'Verhältnis zur Körpergröße',
  } satisfies Record<MetricKey, string>,
};

type ComparisonMessages = typeof de;

const en: ComparisonMessages = {
  field: {
    state: 'State',
    lengthReference: 'Length reference',
    lengthPath: 'Length path',
    primaryCircumference: 'Girth position',
    measuredBy: 'Measured by',
  },
  value: {
    state: { erect: 'erect', flaccid: 'flaccid', stretched: 'stretched' },
    lengthReference: { bonePressed: 'bone-pressed', skinSurface: 'from skin surface', unknown: 'unknown' },
    lengthPath: { straight: 'straight line', alongCurvature: 'along the curvature', unknown: 'unknown' },
    primaryCircumference: { base: 'base', mid: 'mid-shaft', distal: 'below the glans' },
    measuredBy: { self: 'self', clinician: 'health professional', unknown: 'unknown' },
  },
  mismatch: (field, a, b) => `${field}: ${a} ↔ ${b} (not directly comparable)`,
  uncertain: (field, a, b) => `${field}: ${a} ↔ ${b} (comparability uncertain)`,
  metric: {
    length: 'Length (input per protocol)',
    visibleArc: 'Visible length (arc)',
    chord: 'Visible straight distance',
    circumferenceBase: 'Girth at base',
    circumferenceMid: 'Girth at mid-shaft',
    circumferenceDistal: 'Girth below the glans',
    glansCircumference: 'Glans girth',
    volume: 'Volume (model estimate)',
    heightRatio: 'Ratio to body height',
  },
};

const fr: ComparisonMessages = {
  field: {
    state: 'État',
    lengthReference: 'Référence de longueur',
    lengthPath: 'Trajet de mesure',
    primaryCircumference: 'Position de la circonférence',
    measuredBy: 'Mesuré par',
  },
  value: {
    state: { erect: 'en érection', flaccid: 'au repos', stretched: 'étiré' },
    lengthReference: { bonePressed: 'appuyé sur l’os', skinSurface: 'depuis la surface de la peau', unknown: 'inconnu' },
    lengthPath: { straight: 'ligne droite', alongCurvature: 'le long de la courbure', unknown: 'inconnu' },
    primaryCircumference: { base: 'base', mid: 'mi-hampe', distal: 'sous le gland' },
    measuredBy: { self: 'soi-même', clinician: 'professionnel de santé', unknown: 'inconnu' },
  },
  mismatch: (field, a, b) => `${field} : ${a} ↔ ${b} (pas directement comparable)`,
  uncertain: (field, a, b) => `${field} : ${a} ↔ ${b} (comparabilité incertaine)`,
  metric: {
    length: 'Longueur (saisie selon le protocole)',
    visibleArc: 'Longueur visible (arc)',
    chord: 'Distance droite visible',
    circumferenceBase: 'Circonférence à la base',
    circumferenceMid: 'Circonférence à mi-hampe',
    circumferenceDistal: 'Circonférence sous le gland',
    glansCircumference: 'Circonférence du gland',
    volume: 'Volume (estimation du modèle)',
    heightRatio: 'Rapport à la taille',
  },
};

const COMPARISON_MESSAGES: Record<Locale, ComparisonMessages> = { de, en, fr };

const PROTOCOL_FIELDS = ['state', 'lengthReference', 'lengthPath', 'primaryCircumference', 'measuredBy'] as const satisfies readonly ProtocolField[];

/** Vergleicht zwei Messprotokolle. Leere Liste = direkt vergleichbar. Texte in der gewünschten Sprache. */
export function compareProtocols(a: MeasurementProtocol, b: MeasurementProtocol, locale: Locale = 'de'): ProtocolDifference[] {
  const msg = COMPARISON_MESSAGES[locale];
  const values = msg.value as Record<ProtocolField, Record<string, string>>;
  const out: ProtocolDifference[] = [];
  for (const field of PROTOCOL_FIELDS) {
    const va = a[field];
    const vb = b[field];
    if (va === vb) continue;
    const unknown = va === 'unknown' || vb === 'unknown';
    const la = values[field][va] ?? va;
    const lb = values[field][vb] ?? vb;
    out.push({
      field,
      a: la,
      b: lb,
      kind: unknown ? 'uncertain' : 'mismatch',
      message: (unknown ? msg.uncertain : msg.mismatch)(msg.field[field], la, lb),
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

const METRICS: { key: MetricKey; unit: DiffRow['unit']; basis: DiffRow['basis']; get: (i: ComparisonItem) => number | null }[] = [
  { key: 'length', unit: 'mm', basis: 'input', get: (i) => i.content.measurements.lengthMm },
  { key: 'visibleArc', unit: 'mm', basis: 'model', get: (i) => i.metrics.visibleArcLengthMm },
  { key: 'chord', unit: 'mm', basis: 'model', get: (i) => i.metrics.visibleChordMm },
  { key: 'circumferenceBase', unit: 'mm', basis: 'model', get: (i) => i.metrics.crossSections[0]?.circumferenceMm ?? null },
  { key: 'circumferenceMid', unit: 'mm', basis: 'model', get: (i) => i.metrics.crossSections[1]?.circumferenceMm ?? null },
  { key: 'circumferenceDistal', unit: 'mm', basis: 'model', get: (i) => i.metrics.crossSections[2]?.circumferenceMm ?? null },
  { key: 'glansCircumference', unit: 'mm', basis: 'model', get: (i) => i.metrics.glansCircumferenceMm },
  { key: 'volume', unit: 'mm3', basis: 'model', get: (i) => i.metrics.volumeModelMm3 },
  { key: 'heightRatio', unit: 'ratio', basis: 'input', get: (i) => heightRatio(i.content) },
];

/** Differenzen jedes Modells gegenüber der Basis (absolut und prozentual); Bezeichnungen in der gewünschten Sprache. */
export function computeDifferences(items: ComparisonItem[], baselineId: string, locale: Locale = 'de'): DiffRow[] {
  const baseline = items.find((i) => i.id === baselineId) ?? items[0];
  if (!baseline) return [];
  const labels = COMPARISON_MESSAGES[locale].metric;
  return METRICS.map((m) => {
    const bv = m.get(baseline);
    return {
      key: m.key,
      label: labels[m.key],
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

/** Paarweise Protokollhinweise aller Modelle gegenüber der Basis (Meldungen in der gewünschten Sprache). */
export function protocolWarnings(
  items: ComparisonItem[],
  baselineId: string,
  locale: Locale = 'de',
): { id: string; differences: ProtocolDifference[] }[] {
  const baseline = items.find((i) => i.id === baselineId) ?? items[0];
  if (!baseline) return [];
  return items
    .filter((i) => i.id !== baseline.id)
    .map((i) => ({ id: i.id, differences: compareProtocols(baseline.content.measurementProtocol, i.content.measurementProtocol, locale) }))
    .filter((w) => w.differences.length > 0);
}
