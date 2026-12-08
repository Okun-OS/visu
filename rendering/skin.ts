/**
 * Prozedurale Hauttöne (keine Fotos/Texturen). Sechs neutrale Stufen; Eichel-Ton leicht
 * rötlicher und dunkler. Keine Zuordnung zu Ethnien.
 */
import type { SkinToneId } from '@/domain/measurement/schema';

export interface SkinTone {
  id: SkinToneId;
  label: string;
  shaft: string;
  glans: string;
  body: string;
}

export const SKIN_TONES: SkinTone[] = [
  { id: 't1', label: 'Sehr hell', shaft: '#e9c6b3', glans: '#d99a92', body: '#f1d3c2' },
  { id: 't2', label: 'Hell', shaft: '#d8a98d', glans: '#c8847b', body: '#e3b99f' },
  { id: 't3', label: 'Mittel', shaft: '#bd8a6b', glans: '#ac6a60', body: '#c99878' },
  { id: 't4', label: 'Oliv/Braun', shaft: '#9a6b50', glans: '#8a5249', body: '#a8785a' },
  { id: 't5', label: 'Dunkel', shaft: '#6f4a37', glans: '#603b33', body: '#7c5440' },
  { id: 't6', label: 'Sehr dunkel', shaft: '#4b3227', glans: '#402a24', body: '#56392c' },
];

export function skinTone(id: SkinToneId): SkinTone {
  return SKIN_TONES.find((t) => t.id === id) ?? SKIN_TONES[2]!;
}

export const MEDICAL_COLORS = {
  shaft: '#a9bccf',
  glans: '#8fa6bd',
  foreskin: '#b7c7d6',
};
