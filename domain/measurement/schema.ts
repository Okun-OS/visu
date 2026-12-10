/**
 * Messdatenmodell (Schema-Version 1).
 *
 * Alle Längen in Millimetern, Winkel in Grad, Massen in Kilogramm.
 * Die Zod-Schemas prüfen **Struktur und Typen** an Systemgrenzen (Import, Speicherung).
 * Die fachliche Plausibilitätsprüfung erfolgt getrennt in `validation.ts`, damit
 * Warnungen nicht zum Datenverlust führen (keine stillen Korrekturen).
 */
import { z } from 'zod';

export const CURRENT_SCHEMA_VERSION = 1 as const;

const finite = () => z.number().refine(Number.isFinite, { message: 'Zahl erwartet' });
const positive = () => finite().refine((v) => v > 0, { message: 'Wert muss größer als 0 sein' });

/** Zustand während der Messung. */
export const PenileStateSchema = z.enum(['erect', 'flaccid', 'stretched']);
export type PenileState = z.infer<typeof PenileStateSchema>;

/** Bezugspunkt der Längenmessung an der Basis. */
/** `unknown`: Messweise nicht bekannt – wird wie Hautoberfläche behandelt und als Annahme markiert. */
export const LengthReferenceSchema = z.enum(['bonePressed', 'skinSurface', 'unknown']);
export type LengthReference = z.infer<typeof LengthReferenceSchema>;

/** Messpfad der Länge. */
/** `unknown`: wird wie gerade Strecke behandelt und als Annahme markiert. */
export const LengthPathSchema = z.enum(['straight', 'alongCurvature', 'unknown']);
export type LengthPath = z.infer<typeof LengthPathSchema>;

export const CircumferencePositionSchema = z.enum(['base', 'mid', 'distal']);
export type CircumferencePosition = z.infer<typeof CircumferencePositionSchema>;

/** Wer hat gemessen? Wichtig für die Trennung klinisch/Selbstauskunft. */
export const MeasuredBySchema = z.enum(['self', 'clinician', 'unknown']);
export type MeasuredBy = z.infer<typeof MeasuredBySchema>;

export const MeasurementProtocolSchema = z.object({
  state: PenileStateSchema,
  lengthReference: LengthReferenceSchema,
  lengthPath: LengthPathSchema,
  /** Position, an der der primäre Umfang gemessen wurde (für Statistik-Kompatibilität). */
  primaryCircumference: CircumferencePositionSchema,
  measuredBy: MeasuredBySchema,
  notes: z.string().max(500).optional(),
});
export type MeasurementProtocol = z.infer<typeof MeasurementProtocolSchema>;

export const MeasurementsSchema = z.object({
  /** Länge gemäß Protokoll (Bezug + Pfad). */
  lengthMm: positive(),
  circumferenceBaseMm: positive().optional(),
  circumferenceMidMm: positive().optional(),
  circumferenceDistalMm: positive().optional(),
  /** Eichellänge dorsal (Korona bis Spitze). */
  glansLengthMm: positive().optional(),
  /** Maximaler Eichelumfang an der Korona. */
  glansCircumferenceMm: positive().optional(),
  /**
   * Optional: Maße desselben Penis in einem anderen Zustand (z. B. schlaff zusätzlich zu erigiert), übrige Protokollangaben
   * wie oben. Wird nie aus dem Hauptzustand abgeleitet – nur angezeigt, wenn eingegeben (abwärtskompatibel, optional).
   */
  otherState: z
    .object({
      state: PenileStateSchema,
      lengthMm: positive(),
      circumferenceBaseMm: positive().optional(),
      circumferenceMidMm: positive().optional(),
      circumferenceDistalMm: positive().optional(),
      glansLengthMm: positive().optional(),
      glansCircumferenceMm: positive().optional(),
      /** Pose dieses Zustands (Darstellung), damit das Umschalten verlustfrei ist. */
      pose: z.object({ elevationDeg: finite(), curvatureDeg: finite(), foreskinCoverage: finite() }).optional(),
    })
    .optional(),
});
export type Measurements = z.infer<typeof MeasurementsSchema>;
export type OtherStateMeasurements = NonNullable<Measurements['otherState']>;

export const GlansShapeSchema = z.enum(['rounded', 'conical', 'bulbous']);
export type GlansShape = z.infer<typeof GlansShapeSchema>;

export const CircumcisionSchema = z.enum(['circumcised', 'uncircumcised']);
export type Circumcision = z.infer<typeof CircumcisionSchema>;

export const ShapeSchema = z.object({
  glansShape: GlansShapeSchema,
  /** Relative Größe der Eichel, nur wenn keine Eichelmaße angegeben sind (Modellannahme). */
  glansScale: finite(),
  /** Querschnitt Breite/Höhe (1 = rund). */
  crossSectionRatio: finite(),
  /** Gesamtkrümmung: Winkel zwischen Tangente an Basis und Spitze (Grad). */
  curvatureDeg: finite(),
  /** Richtung der Krümmung: 0 = dorsal (oben), 90 = rechts, 180 = ventral (unten), 270 = links. */
  curvatureDirectionDeg: finite(),
  circumcision: CircumcisionSchema,
  /** Vorhaut-Bedeckung der Eichel: 0 = zurückgezogen, 1 = vollständig bedeckt. */
  foreskinCoverage: finite(),
  /** Darstellungswinkel (nur Pose, kein Messwert): Elevation gegenüber der Horizontalen in Grad. */
  elevationDeg: finite(),
  /** Ausprägung des Eichelkranzes (Kranzfurche/Randkante) 0 … 1, Standard 0,5. Modellannahme. */
  coronaProminence: finite().optional(),
  /** Ausprägung des Harnröhrenschwellkörpers an der Unterseite 0 … 1, Standard 0,5. Modellannahme. */
  ventralRidge: finite().optional(),
});
export type Shape = z.infer<typeof ShapeSchema>;

export const BuildSchema = z.enum(['slim', 'average', 'athletic', 'broad']);

/** Größensystem einer Schuhgröße (Herrengrößen). */
export const ShoeSizeSystemSchema = z.enum(['eu', 'uk', 'us']);
export type ShoeSizeSystem = z.infer<typeof ShoeSizeSystemSchema>;
export type Build = z.infer<typeof BuildSchema>;

export const BodyParametersSchema = z.object({
  heightMm: positive().optional(),
  weightKg: positive().optional(),
  build: BuildSchema.optional(),
  bodyFatPct: finite().optional(),
  muscleMassKg: finite().optional(),
  shoulderWidthMm: positive().optional(),
  hipWidthMm: positive().optional(),
  /** Innenbeinlänge (Schritthöhe): Boden bis Schritt, stehend, ohne Schuhe. */
  legLengthMm: positive().optional(),
  /** Hüfthöhe: Boden bis zur seitlichen Hüfte (großer Rollhügel, Trochanter major), stehend. Optional. */
  hipHeightMm: positive().optional(),
  /** Fußlänge: Ferse bis Spitze der längsten Zehe, stehend, ohne Schuhe. */
  footLengthMm: positive().optional(),
  /** Schuhgröße (Herrengröße) als Alternative zur Fußlänge – wird nur näherungsweise in eine Fußlänge umgerechnet. */
  shoeSize: z.object({ system: ShoeSizeSystemSchema, size: positive() }).optional(),
  /** Dicke des suprapubischen Fettpolsters (für Knochen-gedrückte Messung). */
  pubicFatPadMm: finite().optional(),
  /** Altersbild des Körpermodells in Jahren (nur Darstellung; Modell ab 25 Jahren). */
  ageYears: finite().optional(),
});
export type BodyParameters = z.infer<typeof BodyParametersSchema>;

export const SkinToneIdSchema = z.enum(['t1', 't2', 't3', 't4', 't5', 't6']);
export type SkinToneId = z.infer<typeof SkinToneIdSchema>;

export const BodyHairSchema = z.enum(['none', 'light', 'medium', 'dense']);
export type BodyHair = z.infer<typeof BodyHairSchema>;

export const HeadHairSchema = z.enum(['none', 'buzz']);
export type HeadHair = z.infer<typeof HeadHairSchema>;

/**
 * Erscheinung. Felder ab „showScrotum“ wurden nachträglich ergänzt und sind optional
 * (abwärtskompatibel zu Schema-Version 1, keine Migration nötig).
 */
export const AppearanceSchema = z.object({
  skinTone: SkinToneIdSchema,
  bodyHair: BodyHairSchema,
  /** Hodensack darstellen (nur Darstellung, keine Messgröße). */
  showScrotum: z.boolean().optional(),
  /** Relative Größe des Hodensacks (Darstellungsannahme, 1 = Standard). */
  scrotumScale: finite().optional(),
  /** Hängegrad des Hodensacks 0 (straff) … 1 (hängend). */
  scrotumHang: finite().optional(),
  headHair: HeadHairSchema.optional(),
  /** Ausprägung der Venenzeichnung 0 (kaum sichtbar) … 1 (sehr ausgeprägt); nur Darstellung. */
  veinProminence: finite().optional(),
  /** Venenmuster (Darstellung): ganzzahliger Musterwert, gleiches Muster → gleiches Venennetz. */
  veinPattern: z.number().int().min(0).max(9999).optional(),
  /** Farbton der Eichel −1 (blasser) … +1 (kräftiger gerötet); nur Darstellung. */
  glansTone: finite().optional(),
});
export type Appearance = z.infer<typeof AppearanceSchema>;

export const ProvenanceSchema = z.enum(['selfReported', 'synthetic', 'reference']);
export type Provenance = z.infer<typeof ProvenanceSchema>;

/**
 * Nachweis eines einzelnen Wertes (Körpergröße, Penislänge, Penisumfang): „foto-gemessen“ (auf dem Gerät) oder
 * „verifiziert“ (Moderation). Optional und abwärtskompatibel; Werte ohne Nachweis gelten als Selbstangabe.
 * Ein Nachweis gilt nur, solange Wert und Messbedingungen unverändert sind (`domain/verification/evidence.ts`).
 */
export const ValueVerificationSchema = z.object({
  kind: z.enum(['bodyHeight', 'penisLength', 'penisGirth']),
  evidence: z.enum(['self', 'photo', 'verified']),
  valueMm: positive(),
  at: z.string().min(1).max(40),
  by: z.string().max(60).optional(),
  conditions: z
    .object({
      state: PenileStateSchema.optional(),
      lengthReference: z.enum(['bonePressed', 'skinSurface']).optional(),
      lengthPath: z.enum(['straight', 'alongCurvature']).optional(),
      circumferencePosition: CircumferencePositionSchema.optional(),
    })
    .optional(),
});
// Aufbau entspricht dem gemeinsamen Typ `ValueVerification` (domain/verification/types.ts; Typprüfung im Test).

export const ProfileSchema = z.object({
  id: z.string().min(1),
  alias: z.string().trim().min(1, 'Alias erforderlich').max(60),
  createdAt: z.string(),
  updatedAt: z.string(),
  schemaVersion: z.literal(CURRENT_SCHEMA_VERSION),
  measurements: MeasurementsSchema,
  shape: ShapeSchema,
  measurementProtocol: MeasurementProtocolSchema,
  bodyParameters: BodyParametersSchema,
  appearance: AppearanceSchema,
  provenance: ProvenanceSchema,
  favorite: z.boolean(),
  tags: z.array(z.string().max(30)).max(20),
  /** Nachweise einzelner Werte (optional, ergänzt; ohne Eintrag = Selbstangabe). Nie Fotos, nur Ergebnis + Datum. */
  verifications: z.array(ValueVerificationSchema).max(24).optional(),
});
export type Profile = z.infer<typeof ProfileSchema>;

/** Bearbeitbarer Teil eines Profils (ohne Metadaten). */
export type ProfileContent = Pick<
  Profile,
  'measurements' | 'shape' | 'measurementProtocol' | 'bodyParameters' | 'appearance' | 'provenance' | 'verifications'
>;
