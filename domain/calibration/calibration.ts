/**
 * Bildschirmkalibrierung (Briefing: „1:1 nur nach Kalibrierung und bei unverändertem Zoom“).
 *
 * Die Kalibrierung speichert CSS-Pixel pro Millimeter und den Gerätekontext. Ändert sich der
 * Kontext (Pixelverhältnis durch Browser-Zoom, Bildschirmauflösung, Pinch-Zoom), wird sie als
 * ungültig markiert und die 1:1-Darstellung deaktiviert.
 */
import { z } from 'zod';
import type { Locale } from '../i18n/locale';

/** Meldungen der Kalibrierprüfung in allen Oberflächensprachen (Deutsch = Quellsprache). */
const de = {
  invalidValues: 'Ungültige Kalibrierungswerte',
  notCalibrated: 'Noch nicht kalibriert.',
  unknownContext: 'Gerätekontext unbekannt.',
  pixelRatioChanged: 'Pixelverhältnis geändert (Browser-Zoom oder anderer Bildschirm).',
  screenChanged: 'Bildschirmauflösung oder Bildschirm geändert.',
  pinchZoom: 'Seite ist per Pinch-Zoom vergrößert.',
  outOfRange: 'Kalibrierwert außerhalb des plausiblen Bereichs.',
};
export type CalibrationMessages = typeof de;
const en: CalibrationMessages = {
  invalidValues: 'Invalid calibration values',
  notCalibrated: 'Not calibrated yet.',
  unknownContext: 'Device context unknown.',
  pixelRatioChanged: 'Pixel ratio changed (browser zoom or a different screen).',
  screenChanged: 'Screen resolution or screen changed.',
  pinchZoom: 'Page is enlarged by pinch zoom.',
  outOfRange: 'Calibration value outside the plausible range.',
};
const fr: CalibrationMessages = {
  invalidValues: 'Valeurs de calibrage invalides',
  notCalibrated: 'Pas encore calibré.',
  unknownContext: 'Contexte de l’appareil inconnu.',
  pixelRatioChanged: 'Rapport de pixels modifié (zoom du navigateur ou autre écran).',
  screenChanged: 'Résolution d’écran ou écran modifié.',
  pinchZoom: 'La page est agrandie par un zoom à deux doigts.',
  outOfRange: 'Valeur de calibrage hors de la plage plausible.',
};
export const CALIBRATION_MESSAGES: Record<Locale, CalibrationMessages> = { de, en, fr };

/** ISO/IEC 7810 ID-1 (Bank-/Ausweiskarte). */
export const ID1_CARD_MM = { width: 85.6, height: 53.98 } as const;

export const DeviceContextSchema = z.object({
  devicePixelRatio: z.number().positive(),
  screenWidth: z.number().nonnegative(),
  screenHeight: z.number().nonnegative(),
  viewportScale: z.number().positive(),
});
export type DeviceContext = z.infer<typeof DeviceContextSchema>;

export const CalibrationSchema = z.object({
  id: z.string().min(1),
  pixelsPerMm: z.number().positive(),
  method: z.enum(['card', 'ruler']),
  deviceContext: DeviceContextSchema,
  timestamp: z.string(),
});
export type Calibration = z.infer<typeof CalibrationSchema>;

export function pixelsPerMmFromReference(measuredPx: number, referenceMm: number, locale: Locale = 'de'): number {
  if (!(measuredPx > 0) || !(referenceMm > 0)) throw new Error(CALIBRATION_MESSAGES[locale].invalidValues);
  return measuredPx / referenceMm;
}

/** Plausibler Bereich für CSS-px/mm (≈ 1,5–12; typisch 3,78 bei 96 dpi). */
export const PX_PER_MM_RANGE = { min: 1.5, max: 12 } as const;

export interface CalibrationCheck {
  valid: boolean;
  reasons: string[];
}

/**
 * Prüft, ob eine gespeicherte Kalibrierung im aktuellen Gerätekontext noch gilt.
 * Ohne bekannten Gerätekontext (`null`, z. B. vor dem ersten Messen im Browser) ist sie nie gültig.
 * Die Gründe sind in der Sprache `locale` formuliert (Standard Deutsch).
 */
export function checkCalibration(cal: Calibration | null | undefined, current: DeviceContext | null | undefined, locale: Locale = 'de'): CalibrationCheck {
  const msg = CALIBRATION_MESSAGES[locale];
  if (!current) return { valid: false, reasons: [msg.unknownContext] };
  if (!cal) return { valid: false, reasons: [msg.notCalibrated] };
  const reasons: string[] = [];
  const c = cal.deviceContext;
  if (Math.abs(c.devicePixelRatio - current.devicePixelRatio) > 1e-3) {
    reasons.push(msg.pixelRatioChanged);
  }
  if (c.screenWidth !== current.screenWidth || c.screenHeight !== current.screenHeight) {
    reasons.push(msg.screenChanged);
  }
  if (Math.abs(current.viewportScale - 1) > 1e-3) {
    reasons.push(msg.pinchZoom);
  }
  if (cal.pixelsPerMm < PX_PER_MM_RANGE.min || cal.pixelsPerMm > PX_PER_MM_RANGE.max) {
    reasons.push(msg.outOfRange);
  }
  return { valid: reasons.length === 0, reasons };
}
