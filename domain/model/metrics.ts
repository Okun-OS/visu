/**
 * Abgeleitete Kennzahlen eines aufgelösten Modells (Messübersicht).
 *
 * Alle Werte sind modellbasiert. Volumen und Verhältnisse sind Schätzungen und keine Messungen.
 */
import type { ResolvedModel } from '../measurement/resolve';
import { chordFromArc, tipDirectionFactors } from '../measurement/resolve';
import type { ProfileContent } from '../measurement/schema';
import { createModelProfile, coronaRimPerimeter, type ModelProfile } from './profile';

export interface CrossSectionInfo {
  position: 'base' | 'mid' | 'distal';
  sMm: number;
  circumferenceMm: number;
  /** Durchmesser lateral (Breite) */
  widthMm: number;
  /** Durchmesser dorsal-ventral (Höhe) */
  heightMm: number;
  areaMm2: number;
}

export interface ModelMetrics {
  /** Bogenlänge der Mittellinie des sichtbaren Teils. */
  visibleArcLengthMm: number;
  /** Gerade Strecke Basis-Mittelpunkt → Spitze. */
  visibleChordMm: number;
  /** Nicht sichtbarer Anteil (Fettpolster) – nur bei Knochen-gedrückter Messung mit Angabe. */
  hiddenLengthMm: number;
  /** Bogenlänge ab Schambein (sichtbar + Fettpolster). */
  arcFromBoneMm: number;
  /** Gerade Strecke ab Schambein bis Spitze. */
  chordFromBoneMm: number;
  /** Abstand der Spitze von der verlängerten Basisachse (Auslenkung durch Krümmung). */
  tipDeviationMm: number;
  curvatureDeg: number;
  crossSections: CrossSectionInfo[];
  glansLengthMm: number;
  glansCircumferenceMm: number;
  /** Modellvolumen des sichtbaren Teils (numerische Integration der Querschnittsflächen). */
  volumeModelMm3: number;
  /** Kontrollwert: Zylinder mit Länge L und Umfang an der Schaftmitte. */
  volumeCylinderMm3: number;
}

/** Fläche eines Querschnitts an Stelle s (Polygon-Integration der tatsächlichen Querschnittsform). */
export function ringArea(profile: ModelProfile, s: number, samples = 128): number {
  let area = 0;
  let first = profile.localOffset(s, 0);
  let prev = first;
  for (let i = 1; i < samples; i++) {
    const o = profile.localOffset(s, (i / samples) * Math.PI * 2);
    area += prev.w * o.u - o.w * prev.u;
    prev = o;
  }
  area += prev.w * first.u - first.w * prev.u;
  first = prev;
  return Math.abs(area) / 2;
}

/** Volumen = ∫ A(s) ds (Simpson). Für Röhren entlang gekrümmter Mittellinien gilt dies exakt,
 *  solange der Flächenschwerpunkt auf der Mittellinie liegt (Pappus/Guldin); in der Eichelregion
 *  ist die Abweichung vernachlässigbar (siehe Tests). */
export function modelVolume(profile: ModelProfile, steps = 400): number {
  const L = profile.model.visibleLengthMm;
  const n = steps % 2 === 0 ? steps : steps + 1;
  const h = L / n;
  let sum = 0;
  for (let i = 0; i <= n; i++) {
    const w = i === 0 || i === n ? 1 : i % 2 === 1 ? 4 : 2;
    sum += w * ringArea(profile, i * h);
  }
  return (sum * h) / 3;
}

export function computeModelMetrics(model: ResolvedModel, profile: ModelProfile = createModelProfile(model)): ModelMetrics {
  const L = model.visibleLengthMm;
  const theta = model.curvatureRad;
  const f = model.hiddenLengthMm;
  const { qx, qn } = tipDirectionFactors(theta);
  const chordFromBone = Math.hypot(L * qx + f, L * qn);

  const positions = [
    ['base', profile.sBase],
    ['mid', profile.sMid],
    ['distal', profile.sDistal],
  ] as const;
  // Breite/Höhe aus der tatsächlichen (anatomischen) Querschnittsform an der Messstelle.
  const crossSections: CrossSectionInfo[] = positions.map(([position, s]) => {
    const c = profile.shaftCircumference(s);
    let minW = Infinity;
    let maxW = -Infinity;
    let minU = Infinity;
    let maxU = -Infinity;
    for (let i = 0; i < 360; i++) {
      const o = profile.localOffset(s, (i / 360) * Math.PI * 2);
      minW = Math.min(minW, o.w);
      maxW = Math.max(maxW, o.w);
      minU = Math.min(minU, o.u);
      maxU = Math.max(maxU, o.u);
    }
    return { position, sMm: s, circumferenceMm: c, widthMm: maxW - minW, heightMm: maxU - minU, areaMm2: ringArea(profile, s, 256) };
  });

  const cMid = model.circumferenceMm.mid;
  return {
    visibleArcLengthMm: L,
    visibleChordMm: chordFromArc(L, theta),
    hiddenLengthMm: f,
    arcFromBoneMm: L + f,
    chordFromBoneMm: chordFromBone,
    tipDeviationMm: L * qn,
    curvatureDeg: (theta * 180) / Math.PI,
    crossSections,
    glansLengthMm: model.glansLengthMm,
    glansCircumferenceMm: coronaRimPerimeter(profile),
    volumeModelMm3: modelVolume(profile),
    volumeCylinderMm3: (L * cMid * cMid) / (4 * Math.PI),
  };
}

/** Verhältnis zur Körpergröße = Länge (laut Protokoll, wie eingegeben) / Körpergröße. */
export function heightRatio(content: ProfileContent): number | null {
  const h = content.bodyParameters.heightMm;
  if (h === undefined || !(h > 0)) return null;
  return content.measurements.lengthMm / h;
}
