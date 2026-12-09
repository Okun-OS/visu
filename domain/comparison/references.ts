/**
 * Referenzobjekte mit genormten Maßen für Vergleiche.
 * Nur Objekte mit öffentlich festgelegten (genormten) Abmessungen.
 * Bezeichnung und Quelle liegen in allen Oberflächensprachen vor (Deutsch = Quellsprache).
 */
import type { Locale } from '../i18n/locale';

export interface ReferenceObject {
  id: string;
  label: string;
  /** Form für die Darstellung. */
  kind: 'box' | 'cylinder' | 'sphere' | 'ruler';
  /** Abmessungen in mm: box = [Länge, Breite, Dicke], cylinder = [Durchmesser, Höhe], sphere = [Durchmesser]. */
  dimensionsMm: number[];
  source: string;
  color: string;
}

type ReferenceId = 'ruler-200' | 'card-id1' | 'coin-eur1' | 'coin-usquarter' | 'battery-aa' | 'golfball' | 'banknote-eur10' | 'a4';

interface ReferenceText {
  label: string;
  source: string;
}

type ReferenceTexts = Record<ReferenceId, ReferenceText>;

const de: ReferenceTexts = {
  'ruler-200': { label: 'Lineal 20 cm', source: 'Millimeterteilung' },
  'card-id1': { label: 'Bank-/Ausweiskarte', source: 'ISO/IEC 7810 ID-1' },
  'coin-eur1': { label: '1-Euro-Münze', source: 'Europäische Kommission, technische Merkmale' },
  'coin-usquarter': { label: 'US-Quarter', source: 'United States Mint, Coin Specifications' },
  'battery-aa': { label: 'AA-Batterie', source: 'IEC 60086 (R6/LR6, Höchstmaße)' },
  golfball: { label: 'Golfball', source: 'Golfregeln R&A/USGA (Mindestdurchmesser)' },
  'banknote-eur10': { label: '10-Euro-Banknote', source: 'Europäische Zentralbank' },
  a4: { label: 'DIN-A4-Blatt', source: 'ISO 216' },
};

const en: ReferenceTexts = {
  'ruler-200': { label: 'Ruler 20 cm', source: 'Millimeter graduation' },
  'card-id1': { label: 'Bank/ID card', source: 'ISO/IEC 7810 ID-1' },
  'coin-eur1': { label: '1 euro coin', source: 'European Commission, technical specifications' },
  'coin-usquarter': { label: 'US quarter', source: 'United States Mint, Coin Specifications' },
  'battery-aa': { label: 'AA battery', source: 'IEC 60086 (R6/LR6, maximum dimensions)' },
  golfball: { label: 'Golf ball', source: 'Rules of Golf, R&A/USGA (minimum diameter)' },
  'banknote-eur10': { label: '10 euro banknote', source: 'European Central Bank' },
  a4: { label: 'A4 sheet', source: 'ISO 216' },
};

const fr: ReferenceTexts = {
  'ruler-200': { label: 'Règle de 20 cm', source: 'Graduation millimétrique' },
  'card-id1': { label: 'Carte bancaire/d’identité', source: 'ISO/IEC 7810 ID-1' },
  'coin-eur1': { label: 'Pièce de 1 euro', source: 'Commission européenne, caractéristiques techniques' },
  'coin-usquarter': { label: 'Pièce de 25 cents US (quarter)', source: 'United States Mint, Coin Specifications' },
  'battery-aa': { label: 'Pile AA', source: 'IEC 60086 (R6/LR6, dimensions maximales)' },
  golfball: { label: 'Balle de golf', source: 'Règles de golf R&A/USGA (diamètre minimal)' },
  'banknote-eur10': { label: 'Billet de 10 euros', source: 'Banque centrale européenne' },
  a4: { label: 'Feuille A4', source: 'ISO 216' },
};

const REFERENCE_TEXT: Record<Locale, ReferenceTexts> = { de, en, fr };

const SHAPES: (Omit<ReferenceObject, 'id' | 'label' | 'source'> & { id: ReferenceId })[] = [
  { id: 'ruler-200', kind: 'ruler', dimensionsMm: [200, 25, 2], color: '#e8e2cf' },
  { id: 'card-id1', kind: 'box', dimensionsMm: [85.6, 53.98, 0.76], color: '#4f7cac' },
  { id: 'coin-eur1', kind: 'cylinder', dimensionsMm: [23.25, 2.33], color: '#c9b16a' },
  { id: 'coin-usquarter', kind: 'cylinder', dimensionsMm: [24.26, 1.75], color: '#b9bcc0' },
  { id: 'battery-aa', kind: 'cylinder', dimensionsMm: [14.5, 50.5], color: '#3d3d3d' },
  { id: 'golfball', kind: 'sphere', dimensionsMm: [42.67], color: '#f4f4f2' },
  { id: 'banknote-eur10', kind: 'box', dimensionsMm: [127, 67, 0.1], color: '#d98b6a' },
  { id: 'a4', kind: 'box', dimensionsMm: [297, 210, 0.1], color: '#fafafa' },
];

function build(locale: Locale): ReferenceObject[] {
  return SHAPES.map((s) => ({ ...s, ...REFERENCE_TEXT[locale][s.id] }));
}

/** Je Sprache einmal aufgebaut, damit die Objekte stabile Identitäten haben (Memoisierung in der Oberfläche). */
const BY_LOCALE: Record<Locale, ReferenceObject[]> = { de: build('de'), en: build('en'), fr: build('fr') };

/** Referenzobjekte mit Bezeichnung und Quelle in der gewünschten Sprache. */
export function referenceObjects(locale: Locale = 'de'): ReferenceObject[] {
  return BY_LOCALE[locale];
}

/** Referenzobjekte mit deutschen Bezeichnungen (Quellsprache). */
export const REFERENCE_OBJECTS: ReferenceObject[] = BY_LOCALE.de;

export function referenceById(id: string, locale: Locale = 'de'): ReferenceObject | undefined {
  return BY_LOCALE[locale].find((r) => r.id === id);
}
