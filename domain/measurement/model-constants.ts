/**
 * Modellannahmen der synthetischen Geometrie.
 *
 * Diese Werte steuern die Form, wenn keine Messwerte vorliegen. Sie stammen **nicht**
 * aus Studien. Es sind gestalterische Annahmen für eine anatomisch plausible Darstellung,
 * dokumentiert in docs/messprotokoll.md („Modellannahmen“), und sie werden in der Oberfläche
 * als Annahme gekennzeichnet, sobald sie wirksam werden.
 */
export const MODEL = {
  /** Eichellänge (dorsal) relativ zur sichtbaren Länge, falls nicht angegeben. */
  defaultGlansLengthRatio: 0.21,
  /** Eichelumfang relativ zum distalen Schaftumfang, falls nicht angegeben. */
  defaultGlansCircumferenceRatio: 1.06,
  /** Ventrale Eichellänge relativ zur dorsalen (schräg verlaufende Korona). */
  ventralGlansFraction: 0.62,
  /** Breite der Kranzfurche (Sulcus) relativ zur Eichellänge, mindestens `sulcusMinWidthMm`. */
  sulcusWidthRatio: 0.12,
  sulcusMinWidthMm: 2,
  /** Radiusreduktion im Sulcus (relativ). */
  sulcusDepth: 0.07,
  /** Anteil der Eichellänge, auf dem der Koronarand ansteigt. */
  coronaRimFraction: 0.12,
  /** Abstand des distalen Messrings vor Beginn des Sulcus (dorsal). */
  distalMeasureOffsetMm: 3,
  /** Vorhautdicke (Darstellung). */
  foreskinThicknessMm: 1.6,
  /** Meatus: Tiefe der angedeuteten ventralen Rinne an der Spitze. */
  meatusDepthMm: 1.2,
  /** Superellipsen-Exponent der Eichelform. */
  glansShapeExponent: { rounded: 1.65, conical: 1.3, bulbous: 2.4 } as const,
  /** Frenulum-Kerbe: Verkürzung der ventralen Eichellänge in der Mittellinie (relativ). */
  frenulumNotch: 0.3,
  /** Eichel breiter als hoch: zusätzliches Seitenverhältnis in der Eichelzone. */
  glansFlattening: 0.08,
  /** Anatomische Querschnittsmodulation (relative Radiusänderung). */
  section: {
    dorsalGroove: 0.035,
    cavernosa: 0.018,
    spongiosum: 0.055,
    spongiosumFurrow: 0.02,
  },
} as const;
