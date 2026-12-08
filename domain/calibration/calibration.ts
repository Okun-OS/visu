/**
 * Bildschirmkalibrierung (Briefing: „1:1 nur nach Kalibrierung und bei unverändertem Zoom“).
 *
 * Die Kalibrierung speichert CSS-Pixel pro Millimeter und den Gerätekontext. Ändert sich der
 * Kontext (Pixelverhältnis durch Browser-Zoom, Bildschirmauflösung, Pinch-Zoom), wird sie als
 * ungültig markiert und die 1:1-Darstellung deaktiviert.
 */
import { z } from 'zod';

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

export function pixelsPerMmFromReference(measuredPx: number, referenceMm: number): number {
  if (!(measuredPx > 0) || !(referenceMm > 0)) throw new Error('Ungültige Kalibrierungswerte');
  return measuredPx / referenceMm;
}

/** Plausibler Bereich für CSS-px/mm (≈ 1,5–12; typisch 3,78 bei 96 dpi). */
export const PX_PER_MM_RANGE = { min: 1.5, max: 12 } as const;

export interface CalibrationCheck {
  valid: boolean;
  reasons: string[];
}

export function checkCalibration(cal: Calibration | null | undefined, current: DeviceContext): CalibrationCheck {
  if (!cal) return { valid: false, reasons: ['Noch nicht kalibriert.'] };
  const reasons: string[] = [];
  const c = cal.deviceContext;
  if (Math.abs(c.devicePixelRatio - current.devicePixelRatio) > 1e-3) {
    reasons.push('Pixelverhältnis geändert (Browser-Zoom oder anderer Bildschirm).');
  }
  if (c.screenWidth !== current.screenWidth || c.screenHeight !== current.screenHeight) {
    reasons.push('Bildschirmauflösung oder Bildschirm geändert.');
  }
  if (Math.abs(current.viewportScale - 1) > 1e-3) {
    reasons.push('Seite ist per Pinch-Zoom vergrößert.');
  }
  if (cal.pixelsPerMm < PX_PER_MM_RANGE.min || cal.pixelsPerMm > PX_PER_MM_RANGE.max) {
    reasons.push('Kalibrierwert außerhalb des plausiblen Bereichs.');
  }
  return { valid: reasons.length === 0, reasons };
}
