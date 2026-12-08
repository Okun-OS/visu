/**
 * Referenzobjekte mit genormten Maßen für Vergleiche.
 * Nur Objekte mit öffentlich festgelegten (genormten) Abmessungen.
 */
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

export const REFERENCE_OBJECTS: ReferenceObject[] = [
  { id: 'ruler-200', label: 'Lineal 20 cm', kind: 'ruler', dimensionsMm: [200, 25, 2], source: 'Millimeterteilung', color: '#e8e2cf' },
  { id: 'card-id1', label: 'Bank-/Ausweiskarte', kind: 'box', dimensionsMm: [85.6, 53.98, 0.76], source: 'ISO/IEC 7810 ID-1', color: '#4f7cac' },
  { id: 'coin-eur1', label: '1-Euro-Münze', kind: 'cylinder', dimensionsMm: [23.25, 2.33], source: 'Europäische Kommission, technische Merkmale', color: '#c9b16a' },
  { id: 'coin-usquarter', label: 'US-Quarter', kind: 'cylinder', dimensionsMm: [24.26, 1.75], source: 'United States Mint, Coin Specifications', color: '#b9bcc0' },
  { id: 'battery-aa', label: 'AA-Batterie', kind: 'cylinder', dimensionsMm: [14.5, 50.5], source: 'IEC 60086 (R6/LR6, Höchstmaße)', color: '#3d3d3d' },
  { id: 'golfball', label: 'Golfball', kind: 'sphere', dimensionsMm: [42.67], source: 'Golfregeln R&A/USGA (Mindestdurchmesser)', color: '#f4f4f2' },
  { id: 'banknote-eur10', label: '10-Euro-Banknote', kind: 'box', dimensionsMm: [127, 67, 0.1], source: 'Europäische Zentralbank', color: '#d98b6a' },
  { id: 'a4', label: 'DIN-A4-Blatt', kind: 'box', dimensionsMm: [297, 210, 0.1], source: 'ISO 216', color: '#fafafa' },
];

export function referenceById(id: string): ReferenceObject | undefined {
  return REFERENCE_OBJECTS.find((r) => r.id === id);
}
