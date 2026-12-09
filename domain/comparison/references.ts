/**
 * Referenzobjekte (Alltagsgegenstände) mit festgelegten Maßen für Größenvergleiche – von klein bis groß.
 * Nur Gegenstände mit öffentlich festgelegten Abmessungen (Norm, Regelwerk oder Ausgabestelle). Ist eine Spanne
 * festgelegt (z. B. Ballumfang), wird ihre Mitte verwendet und die Quelle nennt das.
 * Bezeichnung und Quelle liegen in allen Oberflächensprachen vor (Deutsch = Quellsprache).
 */
import type { Locale } from '../i18n/locale';

export type ReferenceSize = 'small' | 'medium' | 'large';

export interface ReferenceObject {
  id: string;
  label: string;
  /** Form für die Darstellung. */
  kind: 'box' | 'cylinder' | 'sphere' | 'ruler';
  /** Abmessungen in mm: box = [Länge, Breite, Dicke], cylinder = [Durchmesser, Höhe], sphere = [Durchmesser]. */
  dimensionsMm: number[];
  source: string;
  color: string;
  /** Größenklasse für die Auswahl (klein < 5 cm, mittel bis 15 cm, groß darüber). */
  size: ReferenceSize;
}

/** Alle Kennungen (Reihenfolge = Anzeige von klein nach groß). */
export const REFERENCE_IDS = [
  'microsd',
  'sdcard',
  'coin-eur001',
  'coin-eur1',
  'coin-eur2',
  'coin-usquarter',
  'battery-aaa',
  'battery-aa',
  'pingpong',
  'golfball',
  'billiard',
  'tennisball',
  'baseball',
  'puck',
  'card-id1',
  'cd',
  'banknote-eur10',
  'banknote-usd',
  'ruler-200',
  'ruler-300',
  'a5',
  'a4',
  'us-letter',
  'a3',
  'volleyball',
  'football',
  'basketball',
] as const;
type ReferenceId = (typeof REFERENCE_IDS)[number];

interface ReferenceText {
  label: string;
  source: string;
}

type ReferenceTexts = Record<ReferenceId, ReferenceText>;

const de: ReferenceTexts = {
  microsd: { label: 'microSD-Karte', source: 'SD Association, Physical Layer Specification (15 × 11 × 1,0 mm)' },
  sdcard: { label: 'SD-Karte', source: 'SD Association, Physical Layer Specification (32 × 24 × 2,1 mm)' },
  'coin-eur001': { label: '1-Cent-Münze', source: 'Europäische Kommission, technische Merkmale' },
  'coin-eur1': { label: '1-Euro-Münze', source: 'Europäische Kommission, technische Merkmale' },
  'coin-eur2': { label: '2-Euro-Münze', source: 'Europäische Kommission, technische Merkmale' },
  'coin-usquarter': { label: 'US-Quarter', source: 'United States Mint, Coin Specifications' },
  'battery-aaa': { label: 'AAA-Batterie', source: 'IEC 60086 (R03/LR03, Höchstmaße)' },
  'battery-aa': { label: 'AA-Batterie', source: 'IEC 60086 (R6/LR6, Höchstmaße)' },
  pingpong: { label: 'Tischtennisball', source: 'ITTF-Regeln (40 mm)' },
  golfball: { label: 'Golfball', source: 'Golfregeln R&A/USGA (Mindestdurchmesser)' },
  billiard: { label: 'Billardkugel (Pool)', source: 'WPA-Ausrüstungsregeln (2¼ in)' },
  tennisball: { label: 'Tennisball', source: 'ITF-Regeln, Mitte der Spanne 6,54–6,86 cm' },
  baseball: { label: 'Baseball', source: 'MLB-Regeln, Umfang 9–9¼ in (Mitte)' },
  puck: { label: 'Eishockey-Puck', source: 'IIHF-Regeln (3 × 1 in)' },
  'card-id1': { label: 'Bank-/Ausweiskarte', source: 'ISO/IEC 7810 ID-1' },
  cd: { label: 'CD/DVD', source: 'IEC 60908 / ECMA-267 (120 mm)' },
  'banknote-eur10': { label: '10-Euro-Banknote', source: 'Europäische Zentralbank' },
  'banknote-usd': { label: 'US-Dollar-Banknote', source: 'U.S. Bureau of Engraving and Printing' },
  'ruler-200': { label: 'Lineal 20 cm', source: 'Millimeterteilung' },
  'ruler-300': { label: 'Lineal 30 cm', source: 'Millimeterteilung' },
  a5: { label: 'DIN-A5-Blatt', source: 'ISO 216' },
  a4: { label: 'DIN-A4-Blatt', source: 'ISO 216' },
  'us-letter': { label: 'US-Letter-Blatt', source: 'ANSI/ASME Y14.1' },
  a3: { label: 'DIN-A3-Blatt', source: 'ISO 216' },
  volleyball: { label: 'Volleyball', source: 'FIVB-Regeln, Umfang 65–67 cm (Mitte)' },
  football: { label: 'Fußball (Größe 5)', source: 'IFAB-Regel 2, Umfang 68–70 cm (Mitte)' },
  basketball: { label: 'Basketball (Größe 7)', source: 'FIBA-Regeln, Umfang 749–780 mm (Mitte)' },
};

const en: ReferenceTexts = {
  microsd: { label: 'microSD card', source: 'SD Association, Physical Layer Specification (15 × 11 × 1.0 mm)' },
  sdcard: { label: 'SD card', source: 'SD Association, Physical Layer Specification (32 × 24 × 2.1 mm)' },
  'coin-eur001': { label: '1 cent coin', source: 'European Commission, technical specifications' },
  'coin-eur1': { label: '1 euro coin', source: 'European Commission, technical specifications' },
  'coin-eur2': { label: '2 euro coin', source: 'European Commission, technical specifications' },
  'coin-usquarter': { label: 'US quarter', source: 'United States Mint, Coin Specifications' },
  'battery-aaa': { label: 'AAA battery', source: 'IEC 60086 (R03/LR03, maximum dimensions)' },
  'battery-aa': { label: 'AA battery', source: 'IEC 60086 (R6/LR6, maximum dimensions)' },
  pingpong: { label: 'Table tennis ball', source: 'ITTF rules (40 mm)' },
  golfball: { label: 'Golf ball', source: 'Rules of Golf, R&A/USGA (minimum diameter)' },
  billiard: { label: 'Pool ball', source: 'WPA equipment rules (2¼ in)' },
  tennisball: { label: 'Tennis ball', source: 'ITF rules, middle of range 6.54–6.86 cm' },
  baseball: { label: 'Baseball', source: 'MLB rules, circumference 9–9¼ in (middle)' },
  puck: { label: 'Ice hockey puck', source: 'IIHF rules (3 × 1 in)' },
  'card-id1': { label: 'Bank/ID card', source: 'ISO/IEC 7810 ID-1' },
  cd: { label: 'CD/DVD', source: 'IEC 60908 / ECMA-267 (120 mm)' },
  'banknote-eur10': { label: '10 euro banknote', source: 'European Central Bank' },
  'banknote-usd': { label: 'US dollar bill', source: 'U.S. Bureau of Engraving and Printing' },
  'ruler-200': { label: 'Ruler 20 cm', source: 'Millimeter graduation' },
  'ruler-300': { label: 'Ruler 30 cm', source: 'Millimeter graduation' },
  a5: { label: 'A5 sheet', source: 'ISO 216' },
  a4: { label: 'A4 sheet', source: 'ISO 216' },
  'us-letter': { label: 'US Letter sheet', source: 'ANSI/ASME Y14.1' },
  a3: { label: 'A3 sheet', source: 'ISO 216' },
  volleyball: { label: 'Volleyball', source: 'FIVB rules, circumference 65–67 cm (middle)' },
  football: { label: 'Soccer ball (size 5)', source: 'IFAB Law 2, circumference 68–70 cm (middle)' },
  basketball: { label: 'Basketball (size 7)', source: 'FIBA rules, circumference 749–780 mm (middle)' },
};

const fr: ReferenceTexts = {
  microsd: { label: 'Carte microSD', source: 'SD Association, Physical Layer Specification (15 × 11 × 1,0 mm)' },
  sdcard: { label: 'Carte SD', source: 'SD Association, Physical Layer Specification (32 × 24 × 2,1 mm)' },
  'coin-eur001': { label: 'Pièce de 1 centime', source: 'Commission européenne, caractéristiques techniques' },
  'coin-eur1': { label: 'Pièce de 1 euro', source: 'Commission européenne, caractéristiques techniques' },
  'coin-eur2': { label: 'Pièce de 2 euros', source: 'Commission européenne, caractéristiques techniques' },
  'coin-usquarter': { label: 'Pièce de 25 cents US (quarter)', source: 'United States Mint, Coin Specifications' },
  'battery-aaa': { label: 'Pile AAA', source: 'IEC 60086 (R03/LR03, dimensions maximales)' },
  'battery-aa': { label: 'Pile AA', source: 'IEC 60086 (R6/LR6, dimensions maximales)' },
  pingpong: { label: 'Balle de tennis de table', source: 'Règles ITTF (40 mm)' },
  golfball: { label: 'Balle de golf', source: 'Règles de golf R&A/USGA (diamètre minimal)' },
  billiard: { label: 'Boule de billard (pool)', source: 'Règles d’équipement WPA (2¼ in)' },
  tennisball: { label: 'Balle de tennis', source: 'Règles ITF, milieu de la plage 6,54–6,86 cm' },
  baseball: { label: 'Balle de baseball', source: 'Règles MLB, circonférence 9–9¼ in (milieu)' },
  puck: { label: 'Palet de hockey sur glace', source: 'Règles IIHF (3 × 1 in)' },
  'card-id1': { label: 'Carte bancaire/d’identité', source: 'ISO/IEC 7810 ID-1' },
  cd: { label: 'CD/DVD', source: 'IEC 60908 / ECMA-267 (120 mm)' },
  'banknote-eur10': { label: 'Billet de 10 euros', source: 'Banque centrale européenne' },
  'banknote-usd': { label: 'Billet d’un dollar US', source: 'U.S. Bureau of Engraving and Printing' },
  'ruler-200': { label: 'Règle de 20 cm', source: 'Graduation millimétrique' },
  'ruler-300': { label: 'Règle de 30 cm', source: 'Graduation millimétrique' },
  a5: { label: 'Feuille A5', source: 'ISO 216' },
  a4: { label: 'Feuille A4', source: 'ISO 216' },
  'us-letter': { label: 'Feuille US Letter', source: 'ANSI/ASME Y14.1' },
  a3: { label: 'Feuille A3', source: 'ISO 216' },
  volleyball: { label: 'Ballon de volley-ball', source: 'Règles FIVB, circonférence 65–67 cm (milieu)' },
  football: { label: 'Ballon de football (taille 5)', source: 'Loi 2 de l’IFAB, circonférence 68–70 cm (milieu)' },
  basketball: { label: 'Ballon de basket (taille 7)', source: 'Règles FIBA, circonférence 749–780 mm (milieu)' },
};

const REFERENCE_TEXT: Record<Locale, ReferenceTexts> = { de, en, fr };

const ballFromCircumference = (c: number) => Number((c / Math.PI).toFixed(1));

const SHAPES: (Omit<ReferenceObject, 'id' | 'label' | 'source' | 'size'> & { id: ReferenceId })[] = [
  { id: 'microsd', kind: 'box', dimensionsMm: [15, 11, 1.0], color: '#2a2f3a' },
  { id: 'sdcard', kind: 'box', dimensionsMm: [32, 24, 2.1], color: '#2f3542' },
  { id: 'coin-eur001', kind: 'cylinder', dimensionsMm: [16.25, 1.67], color: '#b86b3c' },
  { id: 'coin-eur1', kind: 'cylinder', dimensionsMm: [23.25, 2.33], color: '#c9b16a' },
  { id: 'coin-eur2', kind: 'cylinder', dimensionsMm: [25.75, 2.2], color: '#cdb46a' },
  { id: 'coin-usquarter', kind: 'cylinder', dimensionsMm: [24.26, 1.75], color: '#b9bcc0' },
  { id: 'battery-aaa', kind: 'cylinder', dimensionsMm: [10.5, 44.5], color: '#2d2d2d' },
  { id: 'battery-aa', kind: 'cylinder', dimensionsMm: [14.5, 50.5], color: '#3d3d3d' },
  { id: 'pingpong', kind: 'sphere', dimensionsMm: [40], color: '#f7f5ef' },
  { id: 'golfball', kind: 'sphere', dimensionsMm: [42.67], color: '#f4f4f2' },
  { id: 'billiard', kind: 'sphere', dimensionsMm: [57.15], color: '#e2b93b' },
  { id: 'tennisball', kind: 'sphere', dimensionsMm: [67.0], color: '#d4e157' },
  { id: 'baseball', kind: 'sphere', dimensionsMm: [ballFromCircumference(9.125 * 25.4)], color: '#f2ede2' },
  { id: 'puck', kind: 'cylinder', dimensionsMm: [76.2, 25.4], color: '#1d1d1f' },
  { id: 'card-id1', kind: 'box', dimensionsMm: [85.6, 53.98, 0.76], color: '#4f7cac' },
  { id: 'cd', kind: 'cylinder', dimensionsMm: [120, 1.2], color: '#d7dbe3' },
  { id: 'banknote-eur10', kind: 'box', dimensionsMm: [127, 67, 0.1], color: '#d98b6a' },
  { id: 'banknote-usd', kind: 'box', dimensionsMm: [156, 66.3, 0.1], color: '#9fb59a' },
  { id: 'ruler-200', kind: 'ruler', dimensionsMm: [200, 25, 2], color: '#e8e2cf' },
  { id: 'ruler-300', kind: 'ruler', dimensionsMm: [300, 30, 2], color: '#e8e2cf' },
  { id: 'a5', kind: 'box', dimensionsMm: [210, 148, 0.1], color: '#fafafa' },
  { id: 'a4', kind: 'box', dimensionsMm: [297, 210, 0.1], color: '#fafafa' },
  { id: 'us-letter', kind: 'box', dimensionsMm: [279.4, 215.9, 0.1], color: '#f7f7f2' },
  { id: 'a3', kind: 'box', dimensionsMm: [420, 297, 0.1], color: '#fafafa' },
  { id: 'volleyball', kind: 'sphere', dimensionsMm: [ballFromCircumference(660)], color: '#f1e4b8' },
  { id: 'football', kind: 'sphere', dimensionsMm: [ballFromCircumference(690)], color: '#f3f3f3' },
  { id: 'basketball', kind: 'sphere', dimensionsMm: [ballFromCircumference(764.5)], color: '#d2692c' },
];

/** Größenklasse aus der größten Abmessung. */
export function referenceSize(dimensionsMm: number[]): ReferenceSize {
  const m = Math.max(...dimensionsMm);
  return m < 50 ? 'small' : m <= 150 ? 'medium' : 'large';
}

function build(locale: Locale): ReferenceObject[] {
  return SHAPES.map((s) => ({ ...s, ...REFERENCE_TEXT[locale][s.id], size: referenceSize(s.dimensionsMm) }));
}

/** Je Sprache einmal aufgebaut, damit die Objekte stabile Identitäten haben (Memoisierung in der Oberfläche). */
const BY_LOCALE: Record<Locale, ReferenceObject[]> = { de: build('de'), en: build('en'), fr: build('fr') };

/** Referenzobjekte mit Bezeichnung und Quelle in der gewünschten Sprache (sortiert von klein nach groß). */
export function referenceObjects(locale: Locale = 'de'): ReferenceObject[] {
  return BY_LOCALE[locale];
}

/** Referenzobjekte mit deutschen Bezeichnungen (Quellsprache). */
export const REFERENCE_OBJECTS: ReferenceObject[] = BY_LOCALE.de;

export function referenceById(id: string, locale: Locale = 'de'): ReferenceObject | undefined {
  return BY_LOCALE[locale].find((r) => r.id === id);
}

/**
 * Standardaufstellung: nebeneinander in einer Reihe (mit 20 mm Abstand), beginnend bei `startX`, auf Höhe `y`.
 * Positionen in mm (Modellraum); der Viewer zeichnet jedes Objekt ab seiner linken Kante.
 */
export function defaultReferenceLayout(objs: ReferenceObject[], y: number, startX = 0): [number, number, number][] {
  let x = startX;
  return objs.map((o) => {
    const p: [number, number, number] = [x, y, 0];
    x += o.dimensionsMm[0]! + 20;
    return p;
  });
}
