/**
 * Einordnung eines Werts in Referenzdaten – nur bei passendem Protokoll (ADR-0008).
 *
 * Ergebnisse sind rein statistisch beschreibend („Anteil der Referenzpopulation mit kleinerem Wert
 * unter Normalverteilungsannahme“). Es gibt keine Bewertung, Norm- oder Attraktivitätsaussage.
 */
import { LOCALE_TAG, type Locale } from '../i18n/locale';
import type { MeasurementProtocol, Profile, ProfileContent, Provenance } from '../measurement/schema';
import { formatPercent } from '../units';
import { DATASETS, type DatasetMeasure, type ReferenceDataset } from './datasets';
import { normalCdf, normalQuantile, summarize, type Summary } from './descriptive';

/** Begründungen der Vergleichbarkeit in allen Oberflächensprachen (Deutsch = Quellsprache). */
const REASONS_DE = {
  differentState: 'Anderer Zustand (erigiert/schlaff/gestreckt).',
  /** Referenz-Messart (Fachpersonal/Selbstmessung) gegenüber der Messart des eigenen Werts. */
  measuredBy: (reference: string, own: string) => `Referenz: ${reference}; dein Wert: ${own}.`,
  referenceBy: { clinician: 'Messung durch Fachpersonal', self: 'Selbstmessung' },
  ownBy: { clinician: 'Fachpersonal', self: 'Selbstmessung', unknown: 'Messart unbekannt' },
  lengthReferenceMismatch: 'Anderer Längenbezug (Knochen-gedrückt vs. Hautoberfläche) – systematischer Unterschied.',
  lengthReferenceUnknown: 'Längenbezug auf mindestens einer Seite unbekannt.',
  lengthPathCurvature: 'Bei Krümmung hängt die Länge vom Messpfad ab; Pfad der Referenz bzw. Eingabe nicht eindeutig.',
  circumferencePositionUnchecked: 'Messposition des Umfangs in der Referenz nicht geprüft.',
  circumferencePositionMismatch: 'Umfang wurde an einer anderen Position gemessen als in der Referenz.',
  secondarySource: 'Quelle nur über Sekundärquellen geprüft.',
};
type ReasonMessages = typeof REASONS_DE;

const REASONS: Record<Locale, ReasonMessages> = {
  de: REASONS_DE,
  en: {
    differentState: 'Different state (erect/flaccid/stretched).',
    measuredBy: (reference, own) => `Reference: ${reference}; your value: ${own}.`,
    referenceBy: { clinician: 'measured by health professionals', self: 'self-measured' },
    ownBy: { clinician: 'health professional', self: 'self-measured', unknown: 'measurement method unknown' },
    lengthReferenceMismatch: 'Different length reference (bone-pressed vs. skin surface) – systematic difference.',
    lengthReferenceUnknown: 'Length reference unknown on at least one side.',
    lengthPathCurvature: 'With curvature, length depends on the measurement path; the path of the reference or of the input is not clear.',
    circumferencePositionUnchecked: 'Girth measurement position in the reference not verified.',
    circumferencePositionMismatch: 'Girth was measured at a different position than in the reference.',
    secondarySource: 'Source verified only via secondary sources.',
  },
  fr: {
    differentState: 'État différent (en érection/au repos/étiré).',
    measuredBy: (reference, own) => `Référence : ${reference} ; votre valeur : ${own}.`,
    referenceBy: { clinician: 'mesure par un professionnel de santé', self: 'auto-mesure' },
    ownBy: { clinician: 'professionnel de santé', self: 'auto-mesure', unknown: 'méthode de mesure inconnue' },
    lengthReferenceMismatch: 'Référence de longueur différente (appuyé sur l’os vs surface de la peau) – différence systématique.',
    lengthReferenceUnknown: 'Référence de longueur inconnue d’au moins un côté.',
    lengthPathCurvature:
      'En cas de courbure, la longueur dépend du trajet de mesure ; le trajet de la référence ou de la saisie n’est pas clairement défini.',
    circumferencePositionUnchecked: 'Position de mesure de la circonférence non vérifiée dans la référence.',
    circumferencePositionMismatch: 'La circonférence a été mesurée à une autre position que dans la référence.',
    secondarySource: 'Source vérifiée uniquement par des sources secondaires.',
  },
};

export type Compatibility = 'compatible' | 'uncertain' | 'incompatible';

export interface CompatibilityResult {
  dataset: ReferenceDataset;
  compatibility: Compatibility;
  reasons: string[];
}

const worst = (a: Compatibility, b: Compatibility): Compatibility =>
  a === 'incompatible' || b === 'incompatible' ? 'incompatible' : a === 'uncertain' || b === 'uncertain' ? 'uncertain' : 'compatible';

/** Vergleichbarkeit eines Werts mit einem Referenzdatensatz; Begründungen in `locale` (Standard Deutsch). */
export function datasetCompatibility(
  dataset: ReferenceDataset,
  protocol: Omit<MeasurementProtocol, 'notes'>,
  curvatureDeg: number,
  locale: Locale = 'de',
): CompatibilityResult {
  const msg = REASONS[locale];
  const reasons: string[] = [];
  let c: Compatibility = 'compatible';
  const dp = dataset.protocol;
  if (dp.state !== protocol.state) {
    reasons.push(msg.differentState);
    c = 'incompatible';
  }
  if (protocol.measuredBy !== dp.measuredBy) {
    reasons.push(msg.measuredBy(msg.referenceBy[dp.measuredBy], msg.ownBy[protocol.measuredBy]));
    c = worst(c, 'uncertain');
  }
  if (dataset.measure === 'length') {
    if (dp.lengthReference !== 'unknown' && protocol.lengthReference !== 'unknown' && dp.lengthReference !== protocol.lengthReference) {
      reasons.push(msg.lengthReferenceMismatch);
      c = 'incompatible';
    } else if (dp.lengthReference === 'unknown' || protocol.lengthReference === 'unknown') {
      reasons.push(msg.lengthReferenceUnknown);
      c = worst(c, 'uncertain');
    }
    if (curvatureDeg > 0 && (dp.lengthPath === 'unknown' || protocol.lengthPath === 'unknown' || dp.lengthPath !== protocol.lengthPath)) {
      reasons.push(msg.lengthPathCurvature);
      c = worst(c, 'uncertain');
    }
  } else if (dp.circumferencePositions.length === 0) {
    reasons.push(msg.circumferencePositionUnchecked);
    c = worst(c, 'uncertain');
  } else if (!dp.circumferencePositions.includes(protocol.primaryCircumference)) {
    reasons.push(msg.circumferencePositionMismatch);
    c = 'incompatible';
  }
  if (dataset.verification === 'secondary') {
    reasons.push(msg.secondarySource);
    c = worst(c, 'uncertain');
  }
  return { dataset, compatibility: c, reasons };
}

export function datasetsFor(
  measure: DatasetMeasure,
  protocol: Omit<MeasurementProtocol, 'notes'>,
  curvatureDeg: number,
  locale: Locale = 'de',
): CompatibilityResult[] {
  return DATASETS.filter((d) => d.measure === measure).map((d) => datasetCompatibility(d, protocol, curvatureDeg, locale));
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

/**
 * Darstellung eines Anteils ohne Scheingenauigkeit an den Rändern, im Zahlenformat von `locale`
 * (Standard Deutsch: „< 0,1 %“, „50,0 %“, „> 99,9 %“; Englisch: „< 0.1%“ …).
 */
export function formatFraction(f: number, locale: Locale = 'de'): string {
  const tag = LOCALE_TAG[locale];
  if (f < 0.001) return `< ${formatPercent(0.001, 1, tag)}`;
  if (f > 0.999) return `> ${formatPercent(0.999, 1, tag)}`;
  return formatPercent(f, 1, tag);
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
