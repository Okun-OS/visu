'use client';
/**
 * Foto-Messungen dieser Sitzung (nur im Arbeitsspeicher, **nie** gespeichert): Ergebnis + Foto (JPEG, ohne
 * Metadaten), damit man es optional zur Verifizierung einreichen kann. Beim Schließen/Neuladen ist alles weg.
 */
import { create } from 'zustand';
import type { PhotoMeasurement } from '@/domain/verification/types';

export interface SessionPhotoMeasurement {
  id: string;
  /** Profil, zu dem die Messung gehört (null = ungespeicherter Entwurf). */
  profileId: string | null;
  measurement: PhotoMeasurement;
  /** Neu codiertes JPEG ohne EXIF/Metadaten. */
  image: Blob;
}

interface PhotoMeasurementState {
  items: SessionPhotoMeasurement[];
  add: (item: SessionPhotoMeasurement) => void;
  remove: (id: string) => void;
  clear: () => void;
}

export const usePhotoMeasurements = create<PhotoMeasurementState>()((set) => ({
  items: [],
  add: (item) => set((s) => ({ items: [...s.items.filter((x) => x.id !== item.id), item] })),
  remove: (id) => set((s) => ({ items: s.items.filter((x) => x.id !== id) })),
  clear: () => set({ items: [] }),
}));
