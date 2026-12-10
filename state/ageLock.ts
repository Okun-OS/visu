/**
 * Gerätesperre nach einer Altersangabe unter 18 (Selbstauskunft, zweite Stufe): 24 Stunden lang zeigen Altersabfrage
 * und Registrierung nur den Hinweis „nur für Erwachsene“. Liegt lokal (`visu-age-minor-until`), wird beim Löschen aller
 * lokalen Daten mit entfernt. Kein Schutz gegen Entschlossene, aber gegen schnelles Umtippen.
 */
import { MINOR_LOCK_MS } from '@/domain/age/declaration';

export const MINOR_LOCK_KEY = 'visu-age-minor-until';

export function minorLocked(now: number = Date.now()): boolean {
  try {
    const until = Number(localStorage.getItem(MINOR_LOCK_KEY));
    return Number.isFinite(until) && until > now;
  } catch {
    return false;
  }
}

export function lockMinor(now: number = Date.now()): void {
  try {
    localStorage.setItem(MINOR_LOCK_KEY, String(now + MINOR_LOCK_MS));
  } catch {
    // ohne localStorage keine Sperre
  }
}
