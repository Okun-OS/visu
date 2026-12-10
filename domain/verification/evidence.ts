/**
 * Nachweise einzelner Profilwerte („Selbstangabe“ / „foto-gemessen“ / „verifiziert“).
 *
 * Regeln:
 * - Ein Nachweis gilt nur, solange der Wert im Profil **genau** dem nachgewiesenen Wert entspricht und – bei
 *   Penismaßen – die Messbedingungen gleich sind (Zustand, Längenbezug/-pfad, Umfangsposition). Wird der Wert danach
 *   von Hand geändert, ist der Nachweis **veraltet**: Er zählt nicht mehr und wird so angezeigt; beim Speichern wird
 *   er entfernt (`pruneStaleVerifications`). Rückgängig stellt den Wert und damit den Nachweis wieder her.
 * - Beim Umschalten des Zustands (erigiert ⇄ schlaff) wandern die Maße in `otherState`; der Nachweis bleibt gültig,
 *   solange der Wert im jeweiligen Zustand unverändert ist.
 * - „verifiziert“ hat Vorrang vor „foto-gemessen“; Einträge mit `evidence: 'self'` sind kein Nachweis.
 */
import type { CircumferencePosition, ProfileContent } from '../measurement/schema';
import type { MeasurementConditions, PhotoMeasurement, ValueEvidence, ValueVerification } from './types';

export type EvidenceTarget = { kind: 'bodyHeight' } | { kind: 'penisLength' } | { kind: 'penisGirth'; position: CircumferencePosition };

/** Toleranz beim Vergleich Profilwert ↔ nachgewiesener Wert (nur Rundungsrauschen, keine fachliche Toleranz). */
export const VALUE_TOLERANCE_MM = 0.05;

export const GIRTH_FIELD = { base: 'circumferenceBaseMm', mid: 'circumferenceMidMm', distal: 'circumferenceDistalMm' } as const;

/** Profilwert, auf den sich ein Nachweis bezieht (`undefined`: Wert fehlt oder Bedingungen passen nicht mehr). */
export function valueForVerification(c: ProfileContent, v: Pick<ValueVerification, 'kind' | 'conditions'>): number | undefined {
  if (v.kind === 'bodyHeight') return c.bodyParameters.heightMm;
  const proto = c.measurementProtocol;
  const cond = v.conditions ?? {};
  if (v.kind === 'penisLength') {
    if (cond.lengthReference && cond.lengthReference !== proto.lengthReference) return undefined;
    if (cond.lengthPath && cond.lengthPath !== proto.lengthPath) return undefined;
  }
  const other = c.measurements.otherState;
  const slot = !cond.state || cond.state === proto.state ? c.measurements : other && other.state === cond.state ? other : undefined;
  if (!slot) return undefined;
  if (v.kind === 'penisLength') return slot.lengthMm;
  return slot[GIRTH_FIELD[cond.circumferencePosition ?? proto.primaryCircumference]];
}

/** Gilt der Nachweis für den aktuellen Profilinhalt (Wert und Bedingungen unverändert)? */
export function isVerificationCurrent(c: ProfileContent, v: ValueVerification): boolean {
  const current = valueForVerification(c, v);
  return current !== undefined && Math.abs(current - v.valueMm) <= VALUE_TOLERANCE_MM;
}

/** Bezieht sich der Eintrag auf das Feld `t` im aktuellen Hauptzustand? */
function concerns(c: ProfileContent, v: ValueVerification, t: EvidenceTarget): boolean {
  if (v.kind !== t.kind) return false;
  if (t.kind === 'bodyHeight') return true;
  const proto = c.measurementProtocol;
  if (v.conditions?.state && v.conditions.state !== proto.state) return false;
  if (t.kind === 'penisGirth') return (v.conditions?.circumferencePosition ?? proto.primaryCircumference) === t.position;
  return true;
}

const RANK: Record<ValueEvidence, number> = { self: 0, photo: 1, verified: 2 };
const better = (a: ValueVerification, b: ValueVerification) => RANK[a.evidence] - RANK[b.evidence] || a.at.localeCompare(b.at);

export interface EvidenceStatus {
  /** Wirksame Herkunft des Werts. */
  evidence: ValueEvidence;
  /** Gültiger Nachweis (bei 'photo' oder 'verified'). */
  current?: ValueVerification;
  /** Jüngster nicht mehr passender Nachweis (Wert oder Bedingungen geändert) – als „veraltet“ anzeigen. */
  outdated?: ValueVerification;
}

/** Wirksamer Nachweis eines Feldes. Ohne gültigen Nachweis: Selbstangabe (ggf. mit veraltetem Eintrag). */
export function evidenceFor(c: ProfileContent, t: EvidenceTarget): EvidenceStatus {
  const relevant = (c.verifications ?? []).filter((v) => v.evidence !== 'self' && concerns(c, v, t));
  let current: ValueVerification | undefined;
  let outdated: ValueVerification | undefined;
  for (const v of relevant) {
    if (isVerificationCurrent(c, v)) {
      if (!current || better(v, current) > 0) current = v;
    } else if (!outdated || v.at.localeCompare(outdated.at) > 0) outdated = v;
  }
  if (current) return { evidence: current.evidence, current };
  return outdated ? { evidence: 'self', outdated } : { evidence: 'self' };
}

/** Entfernt veraltete Nachweise (in place). Gibt zurück, ob etwas entfernt wurde. Leere Liste → Feld entfällt. */
export function pruneStaleVerifications(c: ProfileContent): boolean {
  const list = c.verifications;
  if (!list) return false;
  const kept = list.filter((v) => v.evidence !== 'self' && isVerificationCurrent(c, v));
  if (kept.length > 0) c.verifications = kept;
  else delete c.verifications;
  return kept.length !== list.length;
}

/** Messbedingungen für eine neue Foto-Messung aus dem aktuellen Profil (Penislänge: Knochen-gedrückt, gerade). */
export function conditionsFor(c: ProfileContent, t: EvidenceTarget): MeasurementConditions | undefined {
  const state = c.measurementProtocol.state;
  switch (t.kind) {
    case 'bodyHeight':
      return undefined;
    case 'penisLength':
      return { state, lengthReference: 'bonePressed', lengthPath: 'straight' };
    case 'penisGirth':
      return { state, circumferencePosition: t.position };
  }
}

/** Ziel (Feld) einer Foto-Messung. */
export function targetOf(m: Pick<PhotoMeasurement, 'kind' | 'conditions'>, c: ProfileContent): EvidenceTarget {
  if (m.kind === 'penisGirth') return { kind: 'penisGirth', position: m.conditions?.circumferencePosition ?? c.measurementProtocol.primaryCircumference };
  return { kind: m.kind };
}

/**
 * Übernimmt eine Foto-Messung in den Profilinhalt (in place): Wert ins Feld, Nachweis „foto-gemessen“ mit Datum.
 * - Penislänge: Messprotokoll wird auf „Knochen-gedrückt, gerade Strecke, selbst gemessen“ gesetzt (so wurde gemessen).
 * - Umfang: Wert an der gewählten Position; „selbst gemessen“.
 * - Herkunft des Profils wird „eigene Angabe“ (gemessene reale Person statt synthetischer/Referenzwerte).
 * - Frühere Foto-Nachweise desselben Feldes werden ersetzt, veraltete entfernt.
 */
export function applyPhotoMeasurement(c: ProfileContent, m: PhotoMeasurement): void {
  const t = targetOf(m, c);
  const conditions = conditionsFor(c, t);
  switch (t.kind) {
    case 'bodyHeight':
      c.bodyParameters.heightMm = m.valueMm;
      break;
    case 'penisLength':
      c.measurements.lengthMm = m.valueMm;
      c.measurementProtocol.lengthReference = 'bonePressed';
      c.measurementProtocol.lengthPath = 'straight';
      c.measurementProtocol.measuredBy = 'self';
      break;
    case 'penisGirth':
      c.measurements[GIRTH_FIELD[t.position]] = m.valueMm;
      c.measurementProtocol.measuredBy = 'self';
      break;
  }
  c.provenance = 'selfReported';
  const entry: ValueVerification = { kind: m.kind, evidence: 'photo', valueMm: m.valueMm, at: m.capturedAt, ...(conditions ? { conditions } : {}) };
  c.verifications = [...(c.verifications ?? []).filter((v) => !(v.evidence === 'photo' && concerns(c, v, t))), entry];
  pruneStaleVerifications(c);
}
