/**
 * Abgeleitete Kennzahlen eines aufgelösten Modells (Messübersicht).
 *
 * Alle Werte sind modellbasiert. Volumen und Verhältnisse sind Schätzungen und keine Messungen.
 */
import type { ResolvedModel } from '../measurement/resolve';
import { chordFromArc, tipDirectionFactors } from '../measurement/resolve';
import type { ProfileContent } from '../measurement/schema';
import { ellipseAxesFromPerimeter } from './math';
import { createModelProfile, coronaRimPerimeter, type ModelProfile, unitEllipseOffset } from './profile';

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

/** Fläche eines Rings mit äquivalentem Umfang C(α) (Polygon-Integration in lokalen Koordinaten). */
export function ringArea(profile: ModelProfile, s: number, samples = 128): number {
  let area = 0;
  let prevW = 0;
  let prevU = 0;
  let firstW = 0;
  let firstU = 0;
  for (let i = 0; i < samples; i++) {
    const a = (i / samples) * Math.PI * 2;
    const c = profile.equivalentCircumference(s, a) / profile.unitPerimeter;
    const o = unitEllipseOffset(a, profile.ratio);
    const w = c * o.w;
    const u = c * o.u;
    if (i === 0) {
      firstW = w;
      firstU = u;
    } else {
      area += prevW * u - w * prevU;
    }
    prevW = w;
    prevU = u;
  }
  area += prevW * firstU - firstW * prevU;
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
  const crossSections: CrossSectionInfo[] = positions.map(([position, s]) => {
    const c = profile.shaftCircumference(s);
    const { a, b } = ellipseAxesFromPerimeter(c, model.crossSectionRatio);
    return { position, sMm: s, circumferenceMm: c, widthMm: 2 * a, heightMm: 2 * b, areaMm2: Math.PI * a * b };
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
