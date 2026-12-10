/**
 * Selbstauskunft zum Alter mit Geburtsdatum (ADR-0019, Ergänzung „Selbstauskunft“).
 *
 * Das Geburtsdatum wird nur auf dem Gerät geprüft und bleibt dort; der Server erfährt lediglich, dass und mit welcher
 * Textfassung die Volljährigkeit versichert wurde (`AGE_DECLARATION_VERSION`). Das ist **keine** Altersverifikation im
 * Sinne des JMStV – die Foto-Verifizierung bleibt an eine echte Altersprüfung gebunden.
 */

/**
 * Kennung der Selbstauskunft, die bei der Registrierung abgegeben wurde: Geburtsdatum + Versicherung + Plausibilitätsfrage
 * „Wie alt bist du?“ (muss zum Geburtsdatum passen). Bei inhaltlicher Änderung des Versicherungstexts hochzählen.
 */
export const AGE_DECLARATION_VERSION = 'geburtsdatum-alter-v1';

/** Sperre auf dem Gerät nach einer Angabe unter 18 (kein schnelles Umtippen). */
export const MINOR_LOCK_MS = 24 * 60 * 60 * 1000;

/** Volljährigkeit. */
export const ADULT_AGE = 18;

/** Älter als das gilt als unplausibel (Tippfehler wie 1099 statt 1999). */
export const MAX_PLAUSIBLE_AGE = 120;

export type BirthDateError = 'incomplete' | 'invalid' | 'future' | 'implausible';

export type BirthDateResult = { ok: true; iso: string } | { ok: false; error: BirthDateError };

const pad = (n: number, len = 2) => String(n).padStart(len, '0');

/** Kalendertag in lokaler Zeit (das Alter wechselt um Mitternacht des Geburtstags, wie im Alltag). */
function localParts(d: Date): { y: number; m: number; d: number } {
  return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() };
}

/** Prüft Tag/Monat/Jahr (Freitext aus drei Feldern) und liefert ein ISO-Datum `JJJJ-MM-TT`. */
export function parseBirthDate(day: string, month: string, year: string, today: Date = new Date()): BirthDateResult {
  const parts = [day, month, year].map((s) => s.trim());
  if (parts.some((s) => s === '')) return { ok: false, error: 'incomplete' };
  if (!parts.every((s) => /^\d+$/.test(s))) return { ok: false, error: 'invalid' };
  const [d, m, y] = parts.map(Number) as [number, number, number];
  if (parts[2]!.length !== 4) return { ok: false, error: 'invalid' };
  if (m < 1 || m > 12 || d < 1) return { ok: false, error: 'invalid' };
  // Tage im Monat (UTC vermeidet Zeitzonen- und Sommerzeitfehler)
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  if (d > daysInMonth) return { ok: false, error: 'invalid' };
  const iso = `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
  const t = localParts(today);
  const todayIso = `${pad(t.y, 4)}-${pad(t.m)}-${pad(t.d)}`;
  if (iso > todayIso) return { ok: false, error: 'future' };
  if (ageOn(iso, today) > MAX_PLAUSIBLE_AGE) return { ok: false, error: 'implausible' };
  return { ok: true, iso };
}

/** Vollendete Lebensjahre am (lokalen) Tag `today`. Am 29. Februar Geborene werden in Nicht-Schaltjahren am 1. März ein Jahr älter. */
export function ageOn(iso: string, today: Date = new Date()): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) throw new Error('Geburtsdatum muss JJJJ-MM-TT sein');
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const t = localParts(today);
  let age = t.y - y;
  if (t.m < m || (t.m === m && t.d < d)) age -= 1;
  return age;
}

/** Volljährig am Tag `today`? */
export function isAdult(iso: string, today: Date = new Date()): boolean {
  return ageOn(iso, today) >= ADULT_AGE;
}

/** Zerlegt ein gespeichertes ISO-Datum für die Eingabefelder (leer, wenn keins oder ungültig). */
export function splitBirthDate(iso: string | null | undefined): { day: string; month: string; year: string } {
  const match = iso ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso) : null;
  if (!match) return { day: '', month: '', year: '' };
  return { day: String(Number(match[3])), month: String(Number(match[2])), year: match[1]! };
}

/**
 * Plausibilitätsfrage (zweite Stufe der Selbstauskunft): Das angegebene Alter in Jahren muss zum Geburtsdatum passen.
 * Leere Eingabe → `null` (noch nicht beantwortet).
 */
export function ageMatches(iso: string, ageText: string, today: Date = new Date()): boolean | null {
  const t = ageText.trim();
  if (t === '') return null;
  if (!/^\d{1,3}$/.test(t)) return false;
  return Number(t) === ageOn(iso, today);
}
