/** Sprachabhängige Hilfsformate, die mehrere Bereiche brauchen. */
import type { Messages } from './index';

/** Krümmungsrichtung als Text: 0° oben (dorsal), 90° rechts, 180° unten (ventral), 270° links; sonst Gradzahl. */
export function directionLabel(deg: number, t: Pick<Messages, 'enums'>): string {
  const d = ((deg % 360) + 360) % 360;
  const names = [t.enums.direction.up, t.enums.direction.right, t.enums.direction.down, t.enums.direction.left];
  const idx = Math.round(d / 90) % 4;
  return Math.abs(d - idx * 90) < 1 || Math.abs(d - 360) < 1 ? names[idx]! : `${Math.round(d)}°`;
}

/** Datumsformat der gewählten Sprache. */
export function formatDate(iso: string | number | Date, tag: string, withTime = false): string {
  const d = new Date(iso);
  return withTime
    ? d.toLocaleString(tag, { dateStyle: 'medium', timeStyle: 'short' })
    : d.toLocaleDateString(tag, { dateStyle: 'medium' });
}
