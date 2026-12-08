/**
 * Wissenschaftliche Referenzdatensätze (ADR-0008).
 *
 * Aufnahme nur mit Quelle, Protokoll, Population und Limitationen. Geprüft am 2026-12-08:
 * - Veale et al. 2015: Volltext (BJU Int 115:978–986) gelesen; Werte aus Abstract/Ergebnissen.
 * - Herbenick et al. 2014: Volltext in dieser Sitzung nicht abrufbar. Mittelwerte und Spannweite
 *   sind durch mehrere Sekundärquellen bestätigt (u. a. Blogbeitrag der Erstautorin). Die SD stammt
 *   aus einem Auszug des Volltexts in Suchergebnissen → Status `secondary`.
 *
 * Werte in Millimetern. Zahlen aus Publikationen sind Fakten. Tabellen und Abbildungen werden nicht übernommen.
 */
import type { CircumferencePosition, MeasuredBy, PenileState } from '../measurement/schema';

export type DatasetMeasure = 'length' | 'circumference';

export interface DatasetProtocol {
  state: PenileState;
  measuredBy: Exclude<MeasuredBy, 'unknown'>;
  lengthReference: 'bonePressed' | 'skinSurface' | 'unknown';
  lengthPath: 'straight' | 'alongCurvature' | 'unknown';
  circumferencePositions: CircumferencePosition[];
  description: string;
}

export interface ReferenceDataset {
  id: string;
  version: string;
  source: SourceId;
  measure: DatasetMeasure;
  label: string;
  population: string;
  sampleSize: number;
  sampleSizeNote?: string;
  protocol: DatasetProtocol;
  /** Verteilungsannahme der Quelle bzw. für die Perzentilberechnung. */
  distribution: { kind: 'normal'; meanMm: number; sdMm: number; assumption: string };
  reportedRangeMm?: { min: number; max: number };
  limitations: string[];
  verification: 'primary-fulltext' | 'secondary';
}

export type SourceId = 'veale2015' | 'herbenick2014';

export interface Source {
  id: SourceId;
  citation: string;
  shortCitation: string;
  url: string;
  doi?: string;
  pmid?: string;
  license: string;
  verification: 'primary-fulltext' | 'secondary';
  verificationNote: string;
}

export const SOURCES: Record<SourceId, Source> = {
  veale2015: {
    id: 'veale2015',
    shortCitation: 'Veale et al. 2015',
    citation:
      'Veale D, Miles S, Bramley S, Muir G, Hodsoll J. Am I normal? A systematic review and construction of nomograms for flaccid and erect penis length and circumference in up to 15 521 men. BJU International. 2015;115(6):978–986.',
    url: 'https://pubmed.ncbi.nlm.nih.gov/25487360/',
    doi: '10.1111/bju.13010',
    pmid: '25487360',
    license: 'Zitierte Zahlenwerte (Fakten); keine Übernahme von Abbildungen oder Tabellen.',
    verification: 'primary-fulltext',
    verificationNote: 'Volltext geprüft am 2026-12-08 (Abstract, Methoden, Diskussion, Limitationen).',
  },
  herbenick2014: {
    id: 'herbenick2014',
    shortCitation: 'Herbenick et al. 2014',
    citation:
      'Herbenick D, Reece M, Schick V, Sanders SA. Erect penile length and circumference dimensions of 1,661 sexually active men in the United States. Journal of Sexual Medicine. 2014;11(1):93–101.',
    url: 'https://pubmed.ncbi.nlm.nih.gov/23841855/',
    pmid: '23841855',
    license: 'Zitierte Zahlenwerte (Fakten); keine Übernahme von Abbildungen oder Tabellen.',
    verification: 'secondary',
    verificationNote:
      'Volltext in der Prüfsitzung nicht abrufbar. Mittelwerte und Spannweiten aus mehreren Sekundärquellen bestätigt, Standardabweichungen nur aus einem Volltext-Auszug. Vor einer Veröffentlichung am Original prüfen.',
  },
};

const VEALE_POPULATION =
  'Männer ab 17 Jahren aus 20 Studien (überwiegend kaukasisch und nahöstlich); Ausschluss bei Penisfehlbildung, Operationen, erektiler Dysfunktion oder Größenbeschwerden.';
const VEALE_LIMITS = [
  'Gepoolte Studien mit unterschiedlicher Stichprobengewinnung; Repräsentativität nicht belegt.',
  'Temperatur, Erregungsgrad und vorherige Ejakulation können Maße beeinflussen.',
  'Perzentile beruhen auf einer Normalverteilungsannahme (Simulation in der Quelle).',
];
const VEALE_PROTOCOL_LENGTH =
  'Von der penopubischen Verbindung zur Spitze der Eichel (Meatus) auf der dorsalen Seite, Fettpolster bis zum Knochen gedrückt; Messung durch Fachpersonal.';
const HERBENICK_POPULATION =
  '1.661 sexuell aktive Männer in den USA (18+), überwiegend 18–39 Jahre (90,2 %), weiß (82,8 %), heterosexuell (88,1 %); Teilnehmende einer Kondom-Passform-Studie (selbstselektiert).';
const HERBENICK_LIMITS = [
  'Selbstmessung zu Hause mit ausdruckbarem Messwerkzeug – nicht durch Fachpersonal überprüft.',
  'Selbstselektierte Stichprobe, nicht repräsentativ für alle Männer.',
  'Art der Erektion (z. B. mit Partner) war mit den Maßen assoziiert.',
  'Genaues Längen- und Umfangsprotokoll im Volltext nicht geprüft.',
];

export const DATASETS: ReferenceDataset[] = [
  {
    id: 'veale2015-erect-length',
    version: '1',
    source: 'veale2015',
    measure: 'length',
    label: 'Länge erigiert (klinisch)',
    population: VEALE_POPULATION,
    sampleSize: 692,
    protocol: {
      state: 'erect',
      measuredBy: 'clinician',
      lengthReference: 'bonePressed',
      lengthPath: 'unknown',
      circumferencePositions: [],
      description: VEALE_PROTOCOL_LENGTH,
    },
    distribution: { kind: 'normal', meanMm: 131.2, sdMm: 16.6, assumption: 'Normalverteilung (wie in der Quelle für Nomogramme)' },
    limitations: [...VEALE_LIMITS, 'Erigierte Messungen nur aus 4 Studien (n = 692).'],
    verification: 'primary-fulltext',
  },
  {
    id: 'veale2015-erect-circumference',
    version: '1',
    source: 'veale2015',
    measure: 'circumference',
    label: 'Umfang erigiert (klinisch)',
    population: VEALE_POPULATION,
    sampleSize: 381,
    sampleSizeNote: 'Abstract: n = 381; Limitationen-Abschnitt: zwei Studien mit n = 231.',
    protocol: {
      state: 'erect',
      measuredBy: 'clinician',
      lengthReference: 'unknown',
      lengthPath: 'unknown',
      circumferencePositions: ['base', 'mid'],
      description: 'Umfang an der Basis oder in Schaftmitte (nicht an der Korona); Messung durch Fachpersonal.',
    },
    distribution: { kind: 'normal', meanMm: 116.6, sdMm: 11.0, assumption: 'Normalverteilung (wie in der Quelle für Nomogramme)' },
    limitations: [...VEALE_LIMITS, 'Sehr kleine Datenbasis für erigierten Umfang.'],
    verification: 'primary-fulltext',
  },
  {
    id: 'veale2015-flaccid-length',
    version: '1',
    source: 'veale2015',
    measure: 'length',
    label: 'Länge schlaff (klinisch)',
    population: VEALE_POPULATION,
    sampleSize: 10704,
    protocol: {
      state: 'flaccid',
      measuredBy: 'clinician',
      lengthReference: 'bonePressed',
      lengthPath: 'unknown',
      circumferencePositions: [],
      description: VEALE_PROTOCOL_LENGTH,
    },
    distribution: { kind: 'normal', meanMm: 91.6, sdMm: 15.7, assumption: 'Normalverteilung (wie in der Quelle für Nomogramme)' },
    limitations: [...VEALE_LIMITS, 'Schlaffe Maße sind stark von Temperatur und Situation abhängig.'],
    verification: 'primary-fulltext',
  },
  {
    id: 'veale2015-stretched-length',
    version: '1',
    source: 'veale2015',
    measure: 'length',
    label: 'Länge gestreckt (klinisch)',
    population: VEALE_POPULATION,
    sampleSize: 14160,
    protocol: {
      state: 'stretched',
      measuredBy: 'clinician',
      lengthReference: 'bonePressed',
      lengthPath: 'unknown',
      circumferencePositions: [],
      description: `${VEALE_PROTOCOL_LENGTH} Bei maximaler Streckung.`,
    },
    distribution: { kind: 'normal', meanMm: 132.4, sdMm: 18.9, assumption: 'Normalverteilung (wie in der Quelle für Nomogramme)' },
    limitations: [...VEALE_LIMITS, 'Größte Variabilität zwischen Studien; Streckkraft schwer standardisierbar.'],
    verification: 'primary-fulltext',
  },
  {
    id: 'veale2015-flaccid-circumference',
    version: '1',
    source: 'veale2015',
    measure: 'circumference',
    label: 'Umfang schlaff (klinisch)',
    population: VEALE_POPULATION,
    sampleSize: 9407,
    protocol: {
      state: 'flaccid',
      measuredBy: 'clinician',
      lengthReference: 'unknown',
      lengthPath: 'unknown',
      circumferencePositions: ['base', 'mid'],
      description: 'Umfang an der Basis oder in Schaftmitte (nicht an der Korona); Messung durch Fachpersonal.',
    },
    distribution: { kind: 'normal', meanMm: 93.1, sdMm: 9.0, assumption: 'Normalverteilung (wie in der Quelle für Nomogramme)' },
    limitations: VEALE_LIMITS,
    verification: 'primary-fulltext',
  },
  {
    id: 'herbenick2014-erect-length',
    version: '1',
    source: 'herbenick2014',
    measure: 'length',
    label: 'Länge erigiert (Selbstmessung)',
    population: HERBENICK_POPULATION,
    sampleSize: 1661,
    protocol: {
      state: 'erect',
      measuredBy: 'self',
      lengthReference: 'unknown',
      lengthPath: 'unknown',
      circumferencePositions: [],
      description: 'Selbstmessung mit ausdruckbarem Messwerkzeug; Details des Protokolls nicht geprüft.',
    },
    distribution: {
      kind: 'normal',
      meanMm: 141.5,
      sdMm: 26.6,
      assumption: 'Normalverteilungsannahme dieser Anwendung (Form der berichteten Verteilung nicht geprüft)',
    },
    reportedRangeMm: { min: 40, max: 260 },
    limitations: HERBENICK_LIMITS,
    verification: 'secondary',
  },
  {
    id: 'herbenick2014-erect-circumference',
    version: '1',
    source: 'herbenick2014',
    measure: 'circumference',
    label: 'Umfang erigiert (Selbstmessung)',
    population: HERBENICK_POPULATION,
    sampleSize: 1661,
    protocol: {
      state: 'erect',
      measuredBy: 'self',
      lengthReference: 'unknown',
      lengthPath: 'unknown',
      circumferencePositions: [],
      description: 'Selbstmessung mit ausdruckbarem Messwerkzeug; Messposition des Umfangs nicht geprüft.',
    },
    distribution: {
      kind: 'normal',
      meanMm: 122.3,
      sdMm: 22.3,
      assumption: 'Normalverteilungsannahme dieser Anwendung (Form der berichteten Verteilung nicht geprüft)',
    },
    reportedRangeMm: { min: 30, max: 190 },
    limitations: HERBENICK_LIMITS,
    verification: 'secondary',
  },
];

export function datasetById(id: string): ReferenceDataset | undefined {
  return DATASETS.find((d) => d.id === id);
}
