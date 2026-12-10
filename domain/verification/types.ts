/**
 * Foto-Messung und Verifizierung (gemeinsame Typen für App und Server).
 *
 * Ablauf:
 * 1. **Foto-Messung auf dem Gerät** (Studio): Foto mit Zollstock/Maßband, Maßstab über zwei angetippte Skalenmarken,
 *    Messpunkte antippen (automatische Vorschläge möglich). Ergebnis: `PhotoMeasurement`. Das Foto verlässt das Gerät
 *    dabei nicht; das Profil erhält die Kennzeichnung „foto-gemessen“.
 * 2. **Verifizierung durch Moderation** (optional, online): Das Foto wird im Browser **Ende-zu-Ende verschlüsselt**
 *    für die Moderatoren eingereicht (der Server sieht nur Chiffretext), ein Moderator prüft Foto, Skala und
 *    Messpunkte und bestätigt oder lehnt ab. Danach wird das Foto gelöscht; es bleibt nur das Ergebnis
 *    („verifiziert am …“). Freigeschaltet nur mit echter Altersprüfung (nicht Selbstauskunft) – siehe ADR.
 * 3. **Umriss-Prüfung** (Ergänzung 0.17.0, nur Penislänge): Statt des Fotos wird nur ein auf dem Gerät erzeugtes
 *    Umrissbild verschlüsselt eingereicht (`silhouette.ts`, `png.ts`); das Foto verlässt das Gerät nie. Geht mit der
 *    Selbstauskunft; prüfen dürfen alle Moderationskonten.
 */

/** Was gemessen wurde. Penismaße folgen dem Messprotokoll des Profils (z. B. Knochen-gedrückt, gerade). */
export type MeasurementKind = 'bodyHeight' | 'penisLength' | 'penisGirth';

/**
 * Intime Maße: Fotos zeigen den Intimbereich. Einreichen und Prüfen nur mit **echter** Altersbestätigung (ADR-0019) –
 * die Selbstauskunft genügt hier nie. Körpergröße (Foto in Kleidung) geht auch mit der Selbstauskunft.
 */
export const INTIMATE_KINDS: readonly MeasurementKind[] = ['penisLength', 'penisGirth'];

export function isIntimateKind(kind: MeasurementKind): boolean {
  return INTIMATE_KINDS.includes(kind);
}

/**
 * Was die Moderation zu sehen bekommt (Ergänzung 0.17.0): das Foto oder nur ein auf dem Gerät erzeugtes Umrissbild
 * (`domain/verification/silhouette.ts` – einfarbiger Umriss + binarisierter Zollstock, kein Foto eines Körpers).
 */
export type VerificationEvidence = 'photo' | 'silhouette';

/** Arten mit Umriss-Prüfung (der Umfang ist eine Ablesung am Maßband – dafür gibt es keinen Umriss). */
export function supportsSilhouette(kind: MeasurementKind): boolean {
  return kind === 'penisLength';
}

/**
 * Echte Altersbestätigung nötig (Einreichende **und** Prüfende)? Nur bei Fotos intimer Maße – ein Umrissbild zeigt
 * keinen Körper, es geht mit der Selbstauskunft und alle Moderationskonten dürfen es prüfen.
 */
export function needsRealAgeVerification(kind: MeasurementKind, evidence: VerificationEvidence = 'photo'): boolean {
  return isIntimateKind(kind) && evidence !== 'silhouette';
}

/** Punkt auf dem Foto in Bildpixeln (Originalauflösung des Fotos). */
export interface ImagePoint {
  x: number;
  y: number;
}

/**
 * Messbedingungen eines Penismaßes (optional, ergänzt): Zustand und – bei der Länge – Bezugspunkt und Pfad laut
 * Messprotokoll, beim Umfang die Position. Ein Nachweis gilt nur, solange das Profil dieselben Bedingungen hat.
 */
export interface MeasurementConditions {
  state?: 'erect' | 'flaccid' | 'stretched';
  lengthReference?: 'bonePressed' | 'skinSurface';
  lengthPath?: 'straight' | 'alongCurvature';
  circumferencePosition?: 'base' | 'mid' | 'distal';
}

export interface PhotoMeasurement {
  kind: MeasurementKind;
  /** Gemessener Wert (mm). */
  valueMm: number;
  /**
   * Maßstab: zwei Skalenmarken auf dem Zollstock/Maßband und ihr Abstand laut Skala (mm).
   * `startMm` (optional, nur Umfang): Skalenwert an Marke `a`; die Ablesung ist dann `startMm` + Projektion des
   * Ablesepunkts auf die Strecke a→b (Interpolation zwischen zwei beschrifteten Marken des Maßbands).
   */
  scale: { a: ImagePoint; b: ImagePoint; distanceMm: number; startMm?: number };
  /**
   * Messpunkte: bei Körpergröße Boden/Ferse und Scheitel, bei Penislänge Ansatz (Null der Skala) und Spitze,
   * bei Umfang die abgelesene Stelle auf dem Maßband (Wert = Ablesung).
   */
  points: ImagePoint[];
  /** Bildgröße in Pixeln. */
  image: { width: number; height: number };
  /** Aufnahme direkt mit der Kamera in der App (nicht aus der Galerie). */
  liveCapture: boolean;
  /** ISO-Zeitpunkt der Aufnahme. */
  capturedAt: string;
  /**
   * Hinweise der Plausibilitätsprüfung (z. B. Zollstock nicht senkrecht, zu nah aufgenommen) als stabile Codes
   * (`PhotoWarningCode` in `photoMeasure.ts`, z. B. `ruler-tilted`); die Oberfläche übersetzt sie.
   */
  warnings: string[];
  /** Messbedingungen (nur Penismaße, optional). */
  conditions?: MeasurementConditions;
  /** Geschätzte Unsicherheit durch das Antippen (± mm, optional, nur Anzeige). */
  tapUncertaintyMm?: number;
}

/** Herkunft eines Wertes im Profil (für Anzeige und Ranglisten). */
export type ValueEvidence = 'self' | 'photo' | 'verified';

export interface ValueVerification {
  kind: MeasurementKind;
  evidence: ValueEvidence;
  valueMm: number;
  /** Datum der Foto-Messung bzw. der Bestätigung. */
  at: string;
  /** Pseudonym des bestätigenden Moderators (nur bei 'verified'). */
  by?: string;
  /** Messbedingungen, unter denen der Wert gilt (nur Penismaße, optional). */
  conditions?: MeasurementConditions;
}

/** Status einer Einreichung zur Verifizierung. */
export type VerificationStatus = 'pending' | 'approved' | 'rejected' | 'expired' | 'withdrawn';
