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
 *
 * Beschreibende Texte (Bezeichnung, Population, Protokoll, Limitationen, Hinweise) liegen in allen
 * Oberflächensprachen vor (`LocalizedText`); Zitate, Kurzzitate, URLs und IDs bleiben unverändert.
 */
import type { Locale, LocalizedText } from '../i18n/locale';
import type { CircumferencePosition, MeasuredBy, PenileState } from '../measurement/schema';

export type DatasetMeasure = 'length' | 'circumference';

export interface DatasetProtocol {
  state: PenileState;
  measuredBy: Exclude<MeasuredBy, 'unknown'>;
  lengthReference: 'bonePressed' | 'skinSurface' | 'unknown';
  lengthPath: 'straight' | 'alongCurvature' | 'unknown';
  circumferencePositions: CircumferencePosition[];
  description: LocalizedText;
}

export interface ReferenceDataset {
  id: string;
  version: string;
  source: SourceId;
  measure: DatasetMeasure;
  /** Bezeichnung in allen Oberflächensprachen (Anzeige: `datasetLabel(d, locale)`). */
  title: LocalizedText;
  /**
   * Deutsche Bezeichnung (= `title.de`). Bleibt für bestehende Aufrufer erhalten;
   * für sprachabhängige Anzeige `datasetLabel(d, locale)` verwenden.
   */
  label: string;
  population: LocalizedText;
  sampleSize: number;
  sampleSizeNote?: LocalizedText;
  protocol: DatasetProtocol;
  /** Verteilungsannahme der Quelle bzw. für die Perzentilberechnung. */
  distribution: { kind: 'normal'; meanMm: number; sdMm: number; assumption: LocalizedText };
  reportedRangeMm?: { min: number; max: number };
  limitations: LocalizedText[];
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
  /** Eigener Prüfvermerk dieser Anwendung (kein Zitat) – daher übersetzt. */
  verificationNote: LocalizedText;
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
    verificationNote: {
      de: 'Volltext geprüft am 2026-12-08 (Abstract, Methoden, Diskussion, Limitationen).',
      en: 'Full text checked on 2026-12-08 (abstract, methods, discussion, limitations).',
      fr: 'Texte intégral vérifié le 2026-12-08 (résumé, méthodes, discussion, limites).',
    },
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
    verificationNote: {
      de: 'Volltext in der Prüfsitzung nicht abrufbar. Mittelwerte und Spannweiten aus mehreren Sekundärquellen bestätigt, Standardabweichungen nur aus einem Volltext-Auszug. Vor einer Veröffentlichung am Original prüfen.',
      en: 'Full text not accessible during the review session. Means and ranges confirmed by several secondary sources; standard deviations only from an excerpt of the full text. Check against the original before publication.',
      fr: 'Texte intégral non accessible lors de la vérification. Moyennes et étendues confirmées par plusieurs sources secondaires ; écarts-types uniquement issus d’un extrait du texte intégral. À vérifier sur l’original avant toute publication.',
    },
  },
};

const VEALE_POPULATION: LocalizedText = {
  de: 'Männer ab 17 Jahren aus 20 Studien (überwiegend kaukasisch und nahöstlich); Ausschluss bei Penisfehlbildung, Operationen, erektiler Dysfunktion oder Größenbeschwerden.',
  en: 'Men aged 17 and over from 20 studies (predominantly Caucasian and Middle Eastern); men with penile malformation, previous surgery, erectile dysfunction or concerns about size were excluded.',
  fr: 'Hommes de 17 ans et plus issus de 20 études (majoritairement caucasiens et originaires du Moyen-Orient) ; exclusion en cas de malformation pénienne, d’intervention chirurgicale, de dysfonction érectile ou de préoccupation liée à la taille.',
};
const VEALE_LIMITS: LocalizedText[] = [
  {
    de: 'Gepoolte Studien mit unterschiedlicher Stichprobengewinnung; Repräsentativität nicht belegt.',
    en: 'Pooled studies with differing sampling methods; representativeness not established.',
    fr: 'Études regroupées avec des méthodes d’échantillonnage différentes ; représentativité non démontrée.',
  },
  {
    de: 'Temperatur, Erregungsgrad und vorherige Ejakulation können Maße beeinflussen.',
    en: 'Temperature, level of arousal and prior ejaculation can affect measurements.',
    fr: 'La température, le degré d’excitation et une éjaculation préalable peuvent influencer les mesures.',
  },
  {
    de: 'Perzentile beruhen auf einer Normalverteilungsannahme (Simulation in der Quelle).',
    en: 'Percentiles are based on an assumption of normal distribution (simulation in the source).',
    fr: 'Les percentiles reposent sur une hypothèse de distribution normale (simulation dans la source).',
  },
];
const VEALE_PROTOCOL_LENGTH: LocalizedText = {
  de: 'Von der penopubischen Verbindung zur Spitze der Eichel (Meatus) auf der dorsalen Seite, Fettpolster bis zum Knochen gedrückt; Messung durch Fachpersonal.',
  en: 'From the penopubic junction to the tip of the glans (meatus) along the dorsal side, fat pad pressed down to the bone; measured by health professionals.',
  fr: 'De la jonction pénopubienne à l’extrémité du gland (méat) sur la face dorsale, coussinet adipeux appuyé jusqu’à l’os ; mesure par un professionnel de santé.',
};
const VEALE_PROTOCOL_STRETCHED: LocalizedText = {
  de: `${VEALE_PROTOCOL_LENGTH.de} Bei maximaler Streckung.`,
  en: `${VEALE_PROTOCOL_LENGTH.en} At maximum stretch.`,
  fr: `${VEALE_PROTOCOL_LENGTH.fr} En étirement maximal.`,
};
const VEALE_PROTOCOL_CIRCUMFERENCE: LocalizedText = {
  de: 'Umfang an der Basis oder in Schaftmitte (nicht an der Korona); Messung durch Fachpersonal.',
  en: 'Girth at the base or mid-shaft (not at the corona); measured by health professionals.',
  fr: 'Circonférence à la base ou à mi-hampe (pas au niveau de la couronne) ; mesure par un professionnel de santé.',
};
const VEALE_ASSUMPTION: LocalizedText = {
  de: 'Normalverteilung (wie in der Quelle für Nomogramme)',
  en: 'normal distribution (as used in the source for the nomograms)',
  fr: 'distribution normale (comme dans la source pour les nomogrammes)',
};
const HERBENICK_POPULATION: LocalizedText = {
  de: '1.661 sexuell aktive Männer in den USA (18+), überwiegend 18–39 Jahre (90,2 %), weiß (82,8 %), heterosexuell (88,1 %); Teilnehmende einer Kondom-Passform-Studie (selbstselektiert).',
  en: '1,661 sexually active men in the USA (18+), mostly aged 18–39 (90.2%), white (82.8%), heterosexual (88.1%); participants in a condom-fit study (self-selected).',
  fr: '1 661 hommes sexuellement actifs aux États-Unis (18 ans et plus), majoritairement âgés de 18 à 39 ans (90,2 %), blancs (82,8 %), hétérosexuels (88,1 %) ; participants à une étude sur l’ajustement des préservatifs (auto-sélectionnés).',
};
const HERBENICK_LIMITS: LocalizedText[] = [
  {
    de: 'Selbstmessung zu Hause mit ausdruckbarem Messwerkzeug – nicht durch Fachpersonal überprüft.',
    en: 'Self-measurement at home with a printable measuring tool – not checked by health professionals.',
    fr: 'Auto-mesure à domicile avec un outil de mesure imprimable – non vérifiée par des professionnels de santé.',
  },
  {
    de: 'Selbstselektierte Stichprobe, nicht repräsentativ für alle Männer.',
    en: 'Self-selected sample, not representative of all men.',
    fr: 'Échantillon auto-sélectionné, non représentatif de l’ensemble des hommes.',
  },
  {
    de: 'Art der Erektion (z. B. mit Partner) war mit den Maßen assoziiert.',
    en: 'How the erection was achieved (e.g. with a partner) was associated with the measurements.',
    fr: 'Le mode d’obtention de l’érection (p. ex. avec un partenaire) était associé aux mesures.',
  },
  {
    de: 'Genaues Längen- und Umfangsprotokoll im Volltext nicht geprüft.',
    en: 'Exact length and girth protocol not verified in the full text.',
    fr: 'Protocole exact de mesure de la longueur et de la circonférence non vérifié dans le texte intégral.',
  },
];
const HERBENICK_ASSUMPTION: LocalizedText = {
  de: 'Normalverteilungsannahme dieser Anwendung (Form der berichteten Verteilung nicht geprüft)',
  en: 'normal distribution assumed by this application (shape of the reported distribution not verified)',
  fr: 'hypothèse de distribution normale propre à cette application (forme de la distribution rapportée non vérifiée)',
};

/** Ergänzt die deutsche Kompatibilitäts-Bezeichnung `label` aus `title`. */
const defineDataset = (d: Omit<ReferenceDataset, 'label'>): ReferenceDataset => ({ ...d, label: d.title.de });

export const DATASETS: ReferenceDataset[] = [
  defineDataset({
    id: 'veale2015-erect-length',
    version: '1',
    source: 'veale2015',
    measure: 'length',
    title: { de: 'Länge erigiert (klinisch)', en: 'Erect length (clinical)', fr: 'Longueur en érection (clinique)' },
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
    distribution: { kind: 'normal', meanMm: 131.2, sdMm: 16.6, assumption: VEALE_ASSUMPTION },
    limitations: [
      ...VEALE_LIMITS,
      {
        de: 'Erigierte Messungen nur aus 4 Studien (n = 692).',
        en: 'Erect measurements from only 4 studies (n = 692).',
        fr: 'Mesures en érection issues de 4 études seulement (n = 692).',
      },
    ],
    verification: 'primary-fulltext',
  }),
  defineDataset({
    id: 'veale2015-erect-circumference',
    version: '1',
    source: 'veale2015',
    measure: 'circumference',
    title: { de: 'Umfang erigiert (klinisch)', en: 'Erect girth (clinical)', fr: 'Circonférence en érection (clinique)' },
    population: VEALE_POPULATION,
    sampleSize: 381,
    sampleSizeNote: {
      de: 'Abstract: n = 381; Limitationen-Abschnitt: zwei Studien mit n = 231.',
      en: 'Abstract: n = 381; limitations section: two studies with n = 231.',
      fr: 'Résumé : n = 381 ; section des limites : deux études avec n = 231.',
    },
    protocol: {
      state: 'erect',
      measuredBy: 'clinician',
      lengthReference: 'unknown',
      lengthPath: 'unknown',
      circumferencePositions: ['base', 'mid'],
      description: VEALE_PROTOCOL_CIRCUMFERENCE,
    },
    distribution: { kind: 'normal', meanMm: 116.6, sdMm: 11.0, assumption: VEALE_ASSUMPTION },
    limitations: [
      ...VEALE_LIMITS,
      {
        de: 'Sehr kleine Datenbasis für erigierten Umfang.',
        en: 'Very small data basis for erect girth.',
        fr: 'Base de données très restreinte pour la circonférence en érection.',
      },
    ],
    verification: 'primary-fulltext',
  }),
  defineDataset({
    id: 'veale2015-flaccid-length',
    version: '1',
    source: 'veale2015',
    measure: 'length',
    title: { de: 'Länge schlaff (klinisch)', en: 'Flaccid length (clinical)', fr: 'Longueur au repos (clinique)' },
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
    distribution: { kind: 'normal', meanMm: 91.6, sdMm: 15.7, assumption: VEALE_ASSUMPTION },
    limitations: [
      ...VEALE_LIMITS,
      {
        de: 'Schlaffe Maße sind stark von Temperatur und Situation abhängig.',
        en: 'Flaccid measurements depend strongly on temperature and situation.',
        fr: 'Les mesures au repos dépendent fortement de la température et de la situation.',
      },
    ],
    verification: 'primary-fulltext',
  }),
  defineDataset({
    id: 'veale2015-stretched-length',
    version: '1',
    source: 'veale2015',
    measure: 'length',
    title: { de: 'Länge gestreckt (klinisch)', en: 'Stretched length (clinical)', fr: 'Longueur étirée (clinique)' },
    population: VEALE_POPULATION,
    sampleSize: 14160,
    protocol: {
      state: 'stretched',
      measuredBy: 'clinician',
      lengthReference: 'bonePressed',
      lengthPath: 'unknown',
      circumferencePositions: [],
      description: VEALE_PROTOCOL_STRETCHED,
    },
    distribution: { kind: 'normal', meanMm: 132.4, sdMm: 18.9, assumption: VEALE_ASSUMPTION },
    limitations: [
      ...VEALE_LIMITS,
      {
        de: 'Größte Variabilität zwischen Studien; Streckkraft schwer standardisierbar.',
        en: 'Greatest variability between studies; stretching force is difficult to standardize.',
        fr: 'Plus grande variabilité entre les études ; la force d’étirement est difficile à standardiser.',
      },
    ],
    verification: 'primary-fulltext',
  }),
  defineDataset({
    id: 'veale2015-flaccid-circumference',
    version: '1',
    source: 'veale2015',
    measure: 'circumference',
    title: { de: 'Umfang schlaff (klinisch)', en: 'Flaccid girth (clinical)', fr: 'Circonférence au repos (clinique)' },
    population: VEALE_POPULATION,
    sampleSize: 9407,
    protocol: {
      state: 'flaccid',
      measuredBy: 'clinician',
      lengthReference: 'unknown',
      lengthPath: 'unknown',
      circumferencePositions: ['base', 'mid'],
      description: VEALE_PROTOCOL_CIRCUMFERENCE,
    },
    distribution: { kind: 'normal', meanMm: 93.1, sdMm: 9.0, assumption: VEALE_ASSUMPTION },
    limitations: VEALE_LIMITS,
    verification: 'primary-fulltext',
  }),
  defineDataset({
    id: 'herbenick2014-erect-length',
    version: '1',
    source: 'herbenick2014',
    measure: 'length',
    title: { de: 'Länge erigiert (Selbstmessung)', en: 'Erect length (self-measured)', fr: 'Longueur en érection (auto-mesure)' },
    population: HERBENICK_POPULATION,
    sampleSize: 1661,
    protocol: {
      state: 'erect',
      measuredBy: 'self',
      lengthReference: 'unknown',
      lengthPath: 'unknown',
      circumferencePositions: [],
      description: {
        de: 'Selbstmessung mit ausdruckbarem Messwerkzeug; Details des Protokolls nicht geprüft.',
        en: 'Self-measurement with a printable measuring tool; protocol details not verified.',
        fr: 'Auto-mesure avec un outil de mesure imprimable ; détails du protocole non vérifiés.',
      },
    },
    distribution: {
      kind: 'normal',
      meanMm: 141.5,
      sdMm: 26.6,
      assumption: HERBENICK_ASSUMPTION,
    },
    reportedRangeMm: { min: 40, max: 260 },
    limitations: HERBENICK_LIMITS,
    verification: 'secondary',
  }),
  defineDataset({
    id: 'herbenick2014-erect-circumference',
    version: '1',
    source: 'herbenick2014',
    measure: 'circumference',
    title: { de: 'Umfang erigiert (Selbstmessung)', en: 'Erect girth (self-measured)', fr: 'Circonférence en érection (auto-mesure)' },
    population: HERBENICK_POPULATION,
    sampleSize: 1661,
    protocol: {
      state: 'erect',
      measuredBy: 'self',
      lengthReference: 'unknown',
      lengthPath: 'unknown',
      circumferencePositions: [],
      description: {
        de: 'Selbstmessung mit ausdruckbarem Messwerkzeug; Messposition des Umfangs nicht geprüft.',
        en: 'Self-measurement with a printable measuring tool; girth measurement position not verified.',
        fr: 'Auto-mesure avec un outil de mesure imprimable ; position de mesure de la circonférence non vérifiée.',
      },
    },
    distribution: {
      kind: 'normal',
      meanMm: 122.3,
      sdMm: 22.3,
      assumption: HERBENICK_ASSUMPTION,
    },
    reportedRangeMm: { min: 30, max: 190 },
    limitations: HERBENICK_LIMITS,
    verification: 'secondary',
  }),
];

export function datasetById(id: string): ReferenceDataset | undefined {
  return DATASETS.find((d) => d.id === id);
}

/** Bezeichnung eines Datensatzes in der gewünschten Sprache (Standard Deutsch = bisheriges `label`). */
export function datasetLabel(dataset: Pick<ReferenceDataset, 'title'>, locale: Locale = 'de'): string {
  return dataset.title[locale];
}
