/**
 * Auflösung eines Profils zu einem vollständig bestimmten Modell.
 *
 * Hier wird festgelegt, wie ein Messwert (gemäß Protokoll) in die Modellgeometrie übersetzt wird.
 * Jede verwendete Ersatzannahme wird in `assumptions` protokolliert, nichts geschieht still.
 *
 * Geometrische Definition (ADR-0004, docs/messprotokoll.md):
 * - Die Mittellinie des sichtbaren Teils ist ein Kreisbogen der Länge `L` mit Gesamtwinkel `θ`.
 * - Spitze: p(L) = L·q mit q = (sin θ/θ, (1−cos θ)/θ) in der Krümmungsebene (θ→0: q = (1, 0)).
 * - Ein Knochen-gedrückter Messwert enthält zusätzlich das Fettpolster `f` als gerade Verlängerung
 *   der Basistangente hinter der Basisebene.
 */
import { MODEL } from './model-constants';
import type { CircumferencePosition, Profile, ProfileContent } from './schema';

export interface Assumption {
  field: string;
  label: string;
  value?: number;
  reason: string;
}

export interface ResolvedModel {
  state: Profile['measurementProtocol']['state'];
  /** Bogenlänge der Mittellinie des sichtbaren Teils (Basisebene → Spitze). */
  visibleLengthMm: number;
  /** Nicht sichtbarer Anteil (Fettpolster) bei Knochen-gedrückter Messung. */
  hiddenLengthMm: number;
  circumferenceMm: Record<CircumferencePosition, number>;
  glansLengthMm: number;
  glansCircumferenceMm: number;
  glansShape: Profile['shape']['glansShape'];
  crossSectionRatio: number;
  curvatureRad: number;
  curvatureDirectionRad: number;
  circumcised: boolean;
  foreskinCoverage: number;
  elevationRad: number;
  /** Kranz-Ausprägung 0 … 1 (Standard 0,5). */
  coronaProminence: number;
  /** Unterseitenwulst 0 … 1 (Standard 0,5). */
  ventralRidge: number;
  assumptions: Assumption[];
}

const DEG = Math.PI / 180;

/** Einheitsvektor-Komponenten der Spitze (Bogenlänge 1) in der Krümmungsebene. */
export function tipDirectionFactors(theta: number): { qx: number; qn: number } {
  if (Math.abs(theta) < 1e-9) return { qx: 1, qn: 0 };
  return { qx: Math.sin(theta) / theta, qn: (1 - Math.cos(theta)) / theta };
}

/** Sehne (gerade Strecke Basis → Spitze) eines Kreisbogens mit Länge `arc` und Winkel `theta`. */
export function chordFromArc(arc: number, theta: number): number {
  if (Math.abs(theta) < 1e-9) return arc;
  return (arc * Math.sin(theta / 2)) / (theta / 2);
}

/** Inverse von `chordFromArc` (exakt, θ < 2π). */
export function arcFromChord(chord: number, theta: number): number {
  if (Math.abs(theta) < 1e-9) return chord;
  return (chord * (theta / 2)) / Math.sin(theta / 2);
}

/**
 * Löst die sichtbare Bogenlänge L aus einer geraden Messstrecke `m`, die am Knochen (Fettpolster `f`
 * hinter der Basisebene, entlang der Basistangente) beginnt: |L·q + f·X| = m.
 * Gibt `null` zurück, wenn keine positive Lösung existiert.
 */
export function visibleArcFromBoneStraight(m: number, f: number, theta: number): number | null {
  const { qx, qn } = tipDirectionFactors(theta);
  const qq = qx * qx + qn * qn;
  const disc = f * f * qx * qx - qq * (f * f - m * m);
  if (disc < 0) return null;
  const L = (-f * qx + Math.sqrt(disc)) / qq;
  return L > 0 ? L : null;
}

/** Ergänzt fehlende Schaftumfänge nach dokumentierter Regel. Gibt `null`, wenn keiner vorhanden ist. */
export function completeCircumferences(
  m: ProfileContent['measurements'],
  assumptions: Assumption[],
): Record<CircumferencePosition, number> | null {
  const base = m.circumferenceBaseMm;
  const mid = m.circumferenceMidMm;
  const distal = m.circumferenceDistalMm;
  if (base === undefined && mid === undefined && distal === undefined) return null;

  const resolvedMid = mid ?? (base !== undefined && distal !== undefined ? (base + distal) / 2 : (base ?? distal)!);
  if (mid === undefined) {
    assumptions.push({
      field: 'measurements.circumferenceMidMm',
      label: 'Umfang Schaftmitte',
      value: resolvedMid,
      reason:
        base !== undefined && distal !== undefined
          ? 'nicht angegeben – Mittelwert aus Basis- und Distalumfang'
          : 'nicht angegeben – gleich dem einzigen angegebenen Umfang',
    });
  }
  const resolvedBase = base ?? resolvedMid;
  if (base === undefined) {
    assumptions.push({
      field: 'measurements.circumferenceBaseMm',
      label: 'Umfang Basis',
      value: resolvedBase,
      reason: 'nicht angegeben – gleich Umfang Schaftmitte',
    });
  }
  const resolvedDistal = distal ?? resolvedMid;
  if (distal === undefined) {
    assumptions.push({
      field: 'measurements.circumferenceDistalMm',
      label: 'Umfang unterhalb der Eichel',
      value: resolvedDistal,
      reason: 'nicht angegeben – gleich Umfang Schaftmitte',
    });
  }
  return { base: resolvedBase, mid: resolvedMid, distal: resolvedDistal };
}

export type ResolveResult =
  | { ok: true; model: ResolvedModel }
  | { ok: false; reason: string; field: string };

/**
 * Löst ein Profil in Modellparameter auf. Führt **keine** Plausibilitätsprüfung durch
 * (siehe `validateProfile`). Scheitert nur, wenn eine Geometrie mathematisch unmöglich ist.
 */
export function resolveModel(p: ProfileContent): ResolveResult {
  const assumptions: Assumption[] = [];
  const { measurements: m, shape, measurementProtocol: proto, bodyParameters: body } = p;
  const theta = Math.max(0, shape.curvatureDeg) * DEG;

  // --- Fettpolster ------------------------------------------------------------------------------
  let fat = 0;
  if (proto.lengthReference === 'bonePressed') {
    if (body.pubicFatPadMm === undefined) {
      assumptions.push({
        field: 'bodyParameters.pubicFatPadMm',
        label: 'Fettpolster',
        value: 0,
        reason:
          'Knochen-gedrückte Messung ohne Angabe des Fettpolsters – als 0 mm angenommen; sichtbare Länge = Messwert',
      });
    } else {
      fat = Math.max(0, body.pubicFatPadMm);
    }
  }

  if (proto.lengthReference === 'unknown') {
    assumptions.push({
      field: 'measurementProtocol.lengthReference',
      label: 'Längenbezug',
      reason: 'unbekannt – als Messung ab Hautoberfläche behandelt (kein Fettpolster abgezogen)',
    });
  }
  if (proto.lengthPath === 'unknown' && theta > 0) {
    assumptions.push({
      field: 'measurementProtocol.lengthPath',
      label: 'Längenpfad',
      reason: 'unbekannt – als gerade Strecke (Sehne) behandelt',
    });
  }

  // --- Länge ------------------------------------------------------------------------------------
  let L: number | null;
  if (proto.lengthPath === 'alongCurvature') {
    L = m.lengthMm - fat;
  } else if (fat > 0) {
    L = visibleArcFromBoneStraight(m.lengthMm, fat, theta);
  } else {
    L = arcFromChord(m.lengthMm, theta);
  }
  if (L === null || !(L > 0)) {
    return {
      ok: false,
      field: 'measurements.lengthMm',
      reason: 'Die Länge ist kleiner oder gleich dem Fettpolster – kein sichtbarer Anteil darstellbar.',
    };
  }

  // --- Umfänge ----------------------------------------------------------------------------------
  const circ = completeCircumferences(m, assumptions);
  if (!circ) {
    return { ok: false, field: 'measurements', reason: 'Mindestens ein Umfang ist erforderlich.' };
  }

  // --- Eichel -----------------------------------------------------------------------------------
  const scale = shape.glansScale;
  const glansLength = m.glansLengthMm ?? MODEL.defaultGlansLengthRatio * L * scale;
  if (m.glansLengthMm === undefined) {
    assumptions.push({
      field: 'measurements.glansLengthMm',
      label: 'Eichellänge',
      value: glansLength,
      reason: `nicht angegeben – Modellannahme ${Math.round(MODEL.defaultGlansLengthRatio * scale * 100)} % der sichtbaren Länge`,
    });
  }
  const glansCirc = m.glansCircumferenceMm ?? MODEL.defaultGlansCircumferenceRatio * circ.distal * scale;
  if (m.glansCircumferenceMm === undefined) {
    assumptions.push({
      field: 'measurements.glansCircumferenceMm',
      label: 'Eichelumfang',
      value: glansCirc,
      reason: `nicht angegeben – Modellannahme ${Math.round(MODEL.defaultGlansCircumferenceRatio * scale * 100)} % des Distalumfangs`,
    });
  }
  if (!(glansLength < L)) {
    return {
      ok: false,
      field: 'measurements.glansLengthMm',
      reason: 'Die Eichellänge muss kleiner als die sichtbare Länge sein.',
    };
  }

  return {
    ok: true,
    model: {
      state: proto.state,
      visibleLengthMm: L,
      hiddenLengthMm: fat,
      circumferenceMm: circ,
      glansLengthMm: glansLength,
      glansCircumferenceMm: glansCirc,
      glansShape: shape.glansShape,
      crossSectionRatio: shape.crossSectionRatio,
      curvatureRad: theta,
      curvatureDirectionRad: (((shape.curvatureDirectionDeg % 360) + 360) % 360) * DEG,
      circumcised: shape.circumcision === 'circumcised',
      foreskinCoverage: shape.circumcision === 'circumcised' ? 0 : shape.foreskinCoverage,
      elevationRad: shape.elevationDeg * DEG,
      coronaProminence: shape.coronaProminence ?? 0.5,
      ventralRidge: shape.ventralRidge ?? 0.5,
      assumptions,
    },
  };
}
