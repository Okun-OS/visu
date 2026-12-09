/**
 * Körper-Messpunkte (Höhen über dem Boden) aus dem **angepassten** Körpernetz einer Person – für den
 * realistischen Größenvergleich („bis wohin reicht die andere Person?“).
 *
 * Die Punkte werden je Person aus ihrer eigenen Geometrie bestimmt (Körpergröße, Beinlänge, Schulter-/
 * Hüftbreite, Gewicht/Körperbau gehen über `fitHuman` ein). Dadurch liegen z. B. Kinn und Nabel bei einer
 * Person mit langen Beinen anders als bei einer gleich großen Person mit kurzen Beinen.
 *
 * Bestimmung:
 * - Scheitel: Körpergröße; Augen: Augapfel-Mittelpunkte; Schulter: Akromion (MakeHuman-Ruler);
 *   Brustwarzen, Schritt: feste Netzpunkte; Knie: Kniegelenk der Standard-Rig (CC0).
 * - Nasenspitze: vorderster Punkt der Gesichts-Mittellinie unter den Augen.
 * - Kinn (Gnathion/Menton): stärkster Abfall des Gesichtsprofils zum Hals.
 * - Bauchnabel: tiefste Einziehung der vorderen Bauch-Mittellinie.
 * - Penisansatz: übergebene Höhe (Ansatzpunkt des Modells).
 * Rein (ohne three/DOM).
 */
import type { FittedHuman } from './humanModel';

export type BodyLevelId = 'crown' | 'eyes' | 'noseTip' | 'chin' | 'shoulder' | 'nipples' | 'navel' | 'penisBase' | 'crotch' | 'knee';

export interface BodyLevel {
  id: BodyLevelId;
  /** Höhe über dem Boden (mm). */
  y: number;
}

type Human = Pick<FittedHuman, 'positions' | 'renderVertexCount' | 'landmarks' | 'achieved'>;

/** Vorderste x-Koordinate je Höhenstreifen der Mittellinie (|z| < band), nur Vorderseite (x > xMin). */
function frontProfile(h: Human, y0: number, y1: number, step: number, band: number, xMin: number): { y: number; x: number }[] {
  const n = Math.max(1, Math.ceil((y1 - y0) / step));
  const mx = new Float64Array(n).fill(-Infinity);
  const p = h.positions;
  for (let i = 0; i < h.renderVertexCount; i++) {
    const y = p[i * 3 + 1]!;
    if (y < y0 || y >= y1) continue;
    if (Math.abs(p[i * 3 + 2]!) > band) continue;
    const x = p[i * 3]!;
    if (x <= xMin) continue;
    const k = Math.min(n - 1, Math.floor((y - y0) / step));
    if (x > mx[k]!) mx[k] = x;
  }
  const out: { y: number; x: number }[] = [];
  for (let k = 0; k < n; k++) if (Number.isFinite(mx[k]!)) out.push({ y: y0 + (k + 0.5) * step, x: mx[k]! });
  return out;
}

/** Mittlere x-Position der vorderen Mittellinie (Referenz für „vorne“). */
function midFrontX(h: Human, y: number, half: number): number {
  const p = h.positions;
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < h.renderVertexCount; i++) {
    const yy = p[i * 3 + 1]!;
    if (Math.abs(yy - y) > half || Math.abs(p[i * 3 + 2]!) > 30) continue;
    lo = Math.min(lo, p[i * 3]!);
    hi = Math.max(hi, p[i * 3]!);
  }
  return Number.isFinite(lo) ? (lo + hi) / 2 : 0;
}

export function bodyLevels(h: Human, penisBaseY: number): BodyLevel[] {
  const H = h.achieved.heightMm;
  const L = h.landmarks;
  const eyeY = (L.eyes[0]!.center[1] + L.eyes[1]!.center[1]) / 2;
  const out: BodyLevel[] = [
    { id: 'crown', y: L.headTopY },
    { id: 'eyes', y: eyeY },
  ];

  // Gesicht: Profil nur vor der Kopfmitte
  const headMid = midFrontX(h, eyeY, 10);
  const face = frontProfile(h, eyeY - 0.13 * H, eyeY, 3, 7, headMid);
  const nose = face.filter((f) => f.y >= eyeY - 0.045 * H && f.y <= eyeY - 0.005 * H).reduce<{ y: number; x: number } | null>((a, b) => (!a || b.x > a.x ? b : a), null);
  if (nose) out.push({ id: 'noseTip', y: nose.y });
  // Kinn: stärkster Abfall des Profils (über ~6 mm) im Bereich unter dem Mund. Obere Hülle (Maximum mit den
  // Nachbarstreifen), damit einzelne Netzlücken an Lippen/Mundwinkeln keinen Abfall vortäuschen.
  const hull = face.map((f, i) => ({ y: f.y, x: Math.max(f.x, face[i - 1]?.x ?? -Infinity, face[i + 1]?.x ?? -Infinity) }));
  const chinZone = hull.filter((f) => f.y >= eyeY - 0.1 * H && f.y <= eyeY - 0.045 * H).sort((a, b) => b.y - a.y);
  let chin: number | null = null;
  let best = 0;
  for (let i = 0; i + 2 < chinZone.length; i++) {
    const drop = chinZone[i]!.x - chinZone[i + 2]!.x;
    if (chinZone[i]!.y - chinZone[i + 2]!.y > 12) continue; // Lücke im Profil
    if (drop > best) {
      best = drop;
      chin = (chinZone[i]!.y + chinZone[i + 2]!.y) / 2;
    }
  }
  if (chin !== null) out.push({ id: 'chin', y: chin });

  out.push({ id: 'shoulder', y: (L.acromionA[1] + L.acromionB[1]) / 2 });
  out.push({ id: 'nipples', y: (L.nippleL[1] + L.nippleR[1]) / 2 });

  // Bauchnabel: tiefste Einziehung gegenüber der Umgebung (Hülle aus breiterem Streifen)
  const pub = L.pubicHigh[1];
  const nip = (L.nippleL[1] + L.nippleR[1]) / 2;
  const trunkMid = midFrontX(h, (pub + nip) / 2, 20);
  const env = frontProfile(h, pub, nip, 5, 25, trunkMid);
  const envAt = (y0: number, y1: number) => {
    const xs = env.filter((e) => e.y >= y0 && e.y <= y1).map((e) => e.x);
    return xs.length ? Math.max(...xs) : null;
  };
  const p = h.positions;
  let navel: number | null = null;
  let deepest = 0;
  for (let i = 0; i < h.renderVertexCount; i++) {
    const y = p[i * 3 + 1]!;
    if (y < pub + 0.3 * (nip - pub) || y > pub + 0.7 * (nip - pub)) continue;
    if (Math.abs(p[i * 3 + 2]!) > 6 || p[i * 3]! <= trunkMid) continue;
    const above = envAt(y + 15, y + 40);
    const below = envAt(y - 40, y - 15);
    if (above === null || below === null) continue;
    const depth = (above + below) / 2 - p[i * 3]!;
    if (depth > deepest) {
      deepest = depth;
      navel = y;
    }
  }
  if (navel !== null) out.push({ id: 'navel', y: navel });

  out.push({ id: 'penisBase', y: penisBaseY });
  out.push({ id: 'crotch', y: L.crotch[1] });
  if (L.knee) out.push({ id: 'knee', y: L.knee[1] });
  return out.sort((a, b) => b.y - a.y);
}

export interface Reach {
  /** Nächstgelegener Messpunkt der anderen Person. */
  nearest: BodyLevelId;
  /** Abstand zum nächstgelegenen Punkt (mm, positiv = darüber). */
  offsetMm: number;
  /** Messpunkte direkt darüber/darunter (falls vorhanden). */
  above: BodyLevel | null;
  below: BodyLevel | null;
  /** Anteil der Körpergröße der anderen Person (0..1+). */
  fractionOfHeight: number;
}

/** Wo liegt die Höhe `y` am Körper mit den Messpunkten `levels` (Körpergröße `heightMm`)? */
export function reachOn(levels: readonly BodyLevel[], heightMm: number, y: number): Reach {
  let above: BodyLevel | null = null;
  let below: BodyLevel | null = null;
  for (const l of levels) {
    if (l.y >= y && (!above || l.y < above.y)) above = l;
    if (l.y < y && (!below || l.y > below.y)) below = l;
  }
  const nearest = [above, below].filter((x): x is BodyLevel => !!x).sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y))[0]!;
  return { nearest: nearest.id, offsetMm: y - nearest.y, above, below, fractionOfHeight: y / heightMm };
}
