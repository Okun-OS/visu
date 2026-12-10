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
 */

/** Was gemessen wurde. Penismaße folgen dem Messprotokoll des Profils (z. B. Knochen-gedrückt, gerade). */
export type MeasurementKind = 'bodyHeight' | 'penisLength' | 'penisGirth';

/** Punkt auf dem Foto in Bildpixeln (Originalauflösung des Fotos). */
export interface ImagePoint {
  x: number;
  y: number;
}

export interface PhotoMeasurement {
  kind: MeasurementKind;
  /** Gemessener Wert (mm). */
  valueMm: number;
  /** Maßstab: zwei Skalenmarken auf dem Zollstock/Maßband und ihr Abstand laut Skala (mm). */
  scale: { a: ImagePoint; b: ImagePoint; distanceMm: number };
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
  /** Hinweise der Plausibilitätsprüfung (z. B. Zollstock nicht senkrecht, zu nah aufgenommen). */
  warnings: string[];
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
}

/** Status einer Einreichung zur Verifizierung. */
export type VerificationStatus = 'pending' | 'approved' | 'rejected' | 'expired' | 'withdrawn';
