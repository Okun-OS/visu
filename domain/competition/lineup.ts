/**
 * Aufstellung (ADR-0017): 3D-Darstellung der gewerteten Einträge nebeneinander.
 *
 * Jedes Modell entsteht aus den Standardwerten (`defaultContent()`), dem Messprotokoll des Wettbewerbs und
 * ausschließlich dem eingereichten Wert. Alle anderen Maße sind Standardwerte – das wird in der Oberfläche
 * ausdrücklich so beschriftet. Nur für Länge und Umfang sinnvoll; sonst bleibt es bei der Rangliste als Text.
 */
import { defaultContent } from '../measurement/defaults';
import type { ProfileContent } from '../measurement/schema';
import { competitionFormat, type Competition, type RankedEntry } from './competition';

/** Höchstzahl der Modelle in der Aufstellung. */
export const LINEUP_MAX = 12;

export function lineupSupported(c: Competition): boolean {
  return competitionFormat(c) !== 'guess' && (c.metric.kind === 'length' || c.metric.kind === 'circumference');
}

const CIRCUMFERENCE_FIELD = { base: 'circumferenceBaseMm', mid: 'circumferenceMidMm', distal: 'circumferenceDistalMm' } as const;

/** Modellinhalt aus genau einem eingereichten Wert; `null`, wenn die Metrik nicht darstellbar ist. */
export function lineupContent(c: Competition, value: number): ProfileContent | null {
  if (!lineupSupported(c)) return null;
  const content = defaultContent();
  content.measurementProtocol = { ...c.protocol };
  // Darstellung wie die Beispielpersonen: unbeschnitten, Vorhaut zurückgezogen (passt zur fotorealistischen Vorlage)
  content.shape = { ...content.shape, circumcision: 'uncircumcised', foreskinCoverage: 0.2 };
  if (c.metric.kind === 'length') content.measurements.lengthMm = value;
  else if (c.metric.kind === 'circumference') content.measurements[CIRCUMFERENCE_FIELD[c.metric.position]] = value;
  return content;
}

/** Die ersten (höchstens zwölf) Einträge der Rangliste in Rangfolge. */
export function lineupEntries(ranking: readonly RankedEntry[]): RankedEntry[] {
  return ranking.slice(0, LINEUP_MAX);
}
