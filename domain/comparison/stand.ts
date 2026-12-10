/**
 * Schuhe und Podest je Person im Ganzkörper-Vergleich (rein, ohne 3D-Bibliothek).
 *
 * Eine Person steht barfuß, in Sneakern (+30 mm Sohle), in Absatzschuhen (+80 mm) oder auf einer eigenen
 * Schuhhöhe; zusätzlich optional auf einer Stufe (170 mm, übliche Treppensteigung) oder einem Podest eigener Höhe.
 * Der ganze Körper (mit Haaren, Modell, Beschriftung und Messpunkten) wird um die Summe angehoben:
 *
 *   wirksame Höhe = Körpergröße + Schuhe + Podest
 *
 * Die Anhebung ist reine Daten (`standOffsetMm`), damit eine spätere Darstellung sie z. B. animieren kann.
 * Koordinaten wie im Vergleich: +X vorne (Blickrichtung der Person), +Y oben, +Z rechts, Boden bei y = 0, mm.
 */
import { formatLength, type LengthUnit } from '../units';

export type FootwearKind = 'barefoot' | 'sneaker' | 'heels' | 'custom';
export type PodiumKind = 'none' | 'step' | 'custom';

export const FOOTWEAR_KINDS: readonly FootwearKind[] = ['barefoot', 'sneaker', 'heels', 'custom'];
export const PODIUM_KINDS: readonly PodiumKind[] = ['none', 'step', 'custom'];

/** Sohlen- bzw. Absatzhöhe der Voreinstellungen (mm). */
export const FOOTWEAR_PRESET_MM: Readonly<Record<Exclude<FootwearKind, 'custom'>, number>> = { barefoot: 0, sneaker: 30, heels: 80 };
/** Stufe: übliche Steigung einer Treppenstufe (17 cm). */
export const STEP_MM = 170;
/** Obergrenzen für eigene Höhen (mm). */
export const MAX_FOOTWEAR_MM = 250;
export const MAX_PODIUM_MM = 1500;

export interface PersonStand {
  footwear: FootwearKind;
  /** Eigene Schuh-/Absatzhöhe (mm), gilt bei `footwear = 'custom'` (bleibt beim Umschalten erhalten). */
  footwearCustomMm?: number;
  podium: PodiumKind;
  /** Eigene Podesthöhe (mm), gilt bei `podium = 'custom'`. */
  podiumCustomMm?: number;
}

export const BAREFOOT: PersonStand = Object.freeze({ footwear: 'barefoot', podium: 'none' }) as PersonStand;

/** Höhe auf 0,1 mm gerundet und auf 0 … max begrenzt; Ungültiges zählt als 0. */
export function clampMm(v: unknown, max: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 0;
  return Math.min(max, Math.max(0, Math.round(v * 10) / 10));
}

/** Gespeicherten (oder fremden) Wert in eine gültige Einstellung überführen. */
export function sanitizeStand(raw: unknown): PersonStand {
  if (!raw || typeof raw !== 'object') return BAREFOOT;
  const r = raw as Record<string, unknown>;
  const footwear = FOOTWEAR_KINDS.includes(r.footwear as FootwearKind) ? (r.footwear as FootwearKind) : 'barefoot';
  const podium = PODIUM_KINDS.includes(r.podium as PodiumKind) ? (r.podium as PodiumKind) : 'none';
  return {
    footwear,
    podium,
    ...(r.footwearCustomMm !== undefined ? { footwearCustomMm: clampMm(r.footwearCustomMm, MAX_FOOTWEAR_MM) } : {}),
    ...(r.podiumCustomMm !== undefined ? { podiumCustomMm: clampMm(r.podiumCustomMm, MAX_PODIUM_MM) } : {}),
  };
}

/** Schuh-/Absatzhöhe (mm). */
export function footwearMm(s: PersonStand | undefined): number {
  if (!s) return 0;
  return s.footwear === 'custom' ? clampMm(s.footwearCustomMm, MAX_FOOTWEAR_MM) : (FOOTWEAR_PRESET_MM[s.footwear] ?? 0);
}

/** Podesthöhe (mm). */
export function podiumMm(s: PersonStand | undefined): number {
  if (!s) return 0;
  return s.podium === 'step' ? STEP_MM : s.podium === 'custom' ? clampMm(s.podiumCustomMm, MAX_PODIUM_MM) : 0;
}

/** Anhebung des Körpers über den Boden (mm): Schuhe + Podest. */
export function standOffsetMm(s: PersonStand | undefined): number {
  return footwearMm(s) + podiumMm(s);
}

/** Wirksame Höhe ab Boden (mm): Körpergröße + Schuhe + Podest. */
export function effectiveHeightMm(bodyMm: number, s: PersonStand | undefined): number {
  return bodyMm + standOffsetMm(s);
}

/** Höhe beim Gehen (mm): Körpergröße + Schuhe, ohne Podest (z. B. für „passt durch die Tür“). */
export function walkingHeightMm(bodyMm: number, s: PersonStand | undefined): number {
  return bodyMm + footwearMm(s);
}

/** Bestandteile der Anhebung in Anzeige-Reihenfolge (nur > 0). */
export function standParts(s: PersonStand | undefined): ({ kind: 'footwear'; footwear: Exclude<FootwearKind, 'barefoot'>; mm: number } | { kind: 'podium'; mm: number })[] {
  const out: ({ kind: 'footwear'; footwear: Exclude<FootwearKind, 'barefoot'>; mm: number } | { kind: 'podium'; mm: number })[] = [];
  const fw = footwearMm(s);
  if (s && fw > 0 && s.footwear !== 'barefoot') out.push({ kind: 'footwear', footwear: s.footwear, mm: fw });
  const pd = podiumMm(s);
  if (pd > 0) out.push({ kind: 'podium', mm: pd });
  return out;
}

/** Kurzform eines Zuschlags: in cm ohne Nachkommastelle bei ganzen Zentimetern („8 cm“, „2,5 cm“). */
export function formatStandAdd(mm: number, unit: LengthUnit): string {
  if (unit === 'cm') return formatLength(mm, unit, { decimals: Math.abs(mm / 10 - Math.round(mm / 10)) < 1e-9 ? 0 : 1 });
  return formatLength(mm, unit, { decimals: unit === 'in' ? 1 : 0 });
}

// --------------------------------------------------------------------------------------- Augenhöhe --

export interface EyeLevelInput {
  id: string;
  /** Augenhöhe des Körpers über seiner Standfläche (mm, aus `bodyLevels` 'eyes'). */
  eyeMm: number;
  stand: PersonStand | undefined;
}

export interface EyeLevelResult {
  /** Neue Einstellungen für a und b (Schuhe bleiben, Podest neu). */
  stands: [PersonStand, PersonStand];
  /** Person, die das Podest bekommt (null: Augen schon auf gleicher Höhe). */
  lowerId: string | null;
  /** Podesthöhe für `lowerId` (mm, auf 0,1 mm). */
  podiumMm: number;
  /** Gemeinsame Augenhöhe ab Boden danach (mm). */
  eyeMm: number;
  /** Augen danach auf gleicher Höhe (false nur, wenn das Podest an die Obergrenze stößt). */
  matched: boolean;
}

/**
 * „Auf Augenhöhe bringen“: Augenhöhe beider mit ihren Schuhen (ohne Podest); die Person mit den tieferen Augen
 * bekommt ein Podest um genau die Differenz (auf 0,1 mm), die andere steht auf dem Boden. Wiederholbar mit demselben
 * Ergebnis. Unter 1 mm Differenz: beide ohne Podest.
 */
export function eyeLevelPodiums(a: EyeLevelInput, b: EyeLevelInput): EyeLevelResult {
  const sa = a.stand ?? BAREFOOT;
  const sb = b.stand ?? BAREFOOT;
  const ea = a.eyeMm + footwearMm(sa);
  const eb = b.eyeMm + footwearMm(sb);
  const diff = Math.round(Math.abs(ea - eb) * 10) / 10;
  const floor = (s: PersonStand): PersonStand => ({ ...s, podium: 'none' });
  if (diff < 1) return { stands: [floor(sa), floor(sb)], lowerId: null, podiumMm: 0, eyeMm: Math.max(ea, eb), matched: true };
  const podium = Math.min(MAX_PODIUM_MM, diff);
  const raise = (s: PersonStand): PersonStand => ({ ...s, podium: 'custom', podiumCustomMm: podium });
  const aLower = ea < eb;
  return {
    stands: aLower ? [raise(sa), floor(sb)] : [floor(sa), raise(sb)],
    lowerId: aLower ? a.id : b.id,
    podiumMm: podium,
    eyeMm: Math.max(ea, eb),
    matched: podium === diff,
  };
}

// ------------------------------------------------------------------------------ Sohlen und Podest --

/** Fuß (Ferse/Zehenspitze, Breite quer) in Körperkoordinaten – wie `FittedHuman.landmarks.feet`. */
export interface FootShape {
  heel: readonly [number, number, number];
  toe: readonly [number, number, number];
  minZ: number;
  maxZ: number;
}

export interface Feet {
  L: FootShape;
  R: FootShape;
}

/** Quader in Körperkoordinaten (mm). */
export interface Block {
  min: [number, number, number];
  max: [number, number, number];
}

export interface SoleBlock extends Block {
  /** Sohle (bei Absatzschuhen dünne Sohle unter dem ganzen Fuß) oder Absatz unter der Ferse. */
  part: 'sole' | 'heel';
}

/** Rand des Podests um die Füße (mm): vorne, hinten (knapp für „Rücken an Rücken“), seitlich. */
export const PODIUM_MARGIN_MM = { front: 60, back: 30, side: 50 } as const;
/** Überstand der Sohle über den Fuß (mm). */
const SOLE_MARGIN = { back: 5, front: 8, side: 4 } as const;
/** Absatzschuhe: Dicke der Sohle unter dem Vorfuß, Länge des Absatzes (Anteil der Fußlänge), Breite (Anteil). */
const HEEL_SOLE_MM = 12;
const HEEL_LENGTH_SHARE = 0.26;
const HEEL_WIDTH_SHARE = 0.6;

/** Umriss beider Füße (Körperkoordinaten). */
export function feetBox(feet: Feet): { minX: number; maxX: number; minZ: number; maxZ: number } {
  return {
    minX: Math.min(feet.L.heel[0], feet.R.heel[0]),
    maxX: Math.max(feet.L.toe[0], feet.R.toe[0]),
    minZ: Math.min(feet.L.minZ, feet.R.minZ),
    maxZ: Math.max(feet.L.maxZ, feet.R.maxZ),
  };
}

/** Podest: Quader vom Boden bis zur Podesthöhe, Füße plus Rand. Ohne Podest `null`. */
export function podiumBlock(feet: Feet, heightMm: number): Block | null {
  if (!(heightMm > 0)) return null;
  const f = feetBox(feet);
  return {
    min: [f.minX - PODIUM_MARGIN_MM.back, 0, f.minZ - PODIUM_MARGIN_MM.side],
    max: [f.maxX + PODIUM_MARGIN_MM.front, heightMm, f.maxZ + PODIUM_MARGIN_MM.side],
  };
}

/**
 * Sohlen unter beiden Füßen (auf dem Podest, falls vorhanden). Sneaker und eigene Höhe: ein Sohlenblock je Fuß.
 * Absatzschuhe (ab 30 mm): dünne Sohle direkt unter dem ganzen Fuß und ein hoher Absatz unter der Ferse.
 */
export function soleBlocks(feet: Feet, stand: PersonStand | undefined): SoleBlock[] {
  const h = footwearMm(stand);
  if (!(h > 0)) return [];
  const base = podiumMm(stand);
  const top = base + h;
  const out: SoleBlock[] = [];
  for (const f of [feet.L, feet.R]) {
    const x0 = f.heel[0] - SOLE_MARGIN.back;
    const x1 = f.toe[0] + SOLE_MARGIN.front;
    const z0 = f.minZ - SOLE_MARGIN.side;
    const z1 = f.maxZ + SOLE_MARGIN.side;
    if (stand?.footwear === 'heels' && h >= 30) {
      const len = f.toe[0] - f.heel[0];
      const zc = (f.minZ + f.maxZ) / 2;
      const hw = ((f.maxZ - f.minZ) * HEEL_WIDTH_SHARE) / 2;
      out.push({ part: 'sole', min: [x0, top - HEEL_SOLE_MM, z0], max: [x1, top, z1] });
      out.push({ part: 'heel', min: [f.heel[0] - 2, base, zc - hw], max: [f.heel[0] + len * HEEL_LENGTH_SHARE, top - HEEL_SOLE_MM, zc + hw] });
    } else {
      out.push({ part: 'sole', min: [x0, base, z0], max: [x1, top, z1] });
    }
  }
  return out;
}

/** Alle Quader unter der Person (Podest und Sohlen). */
export function standBlocks(feet: Feet, stand: PersonStand | undefined): Block[] {
  const p = podiumBlock(feet, podiumMm(stand));
  return [...(p ? [p] : []), ...soleBlocks(feet, stand)];
}

/** Belegter Bereich am Boden in Blickrichtung (x, Körperkoordinaten): Füße, Sohlen und Podest. */
export function groundSpanX(feet: Feet, stand: PersonStand | undefined): { minX: number; maxX: number } {
  const f = feetBox(feet);
  let minX = f.minX;
  let maxX = f.maxX;
  for (const b of standBlocks(feet, stand)) {
    minX = Math.min(minX, b.min[0]);
    maxX = Math.max(maxX, b.max[0]);
  }
  return { minX, maxX };
}

/** Größter seitlicher Abstand der Sohlen/des Podests von der Körpermitte (0 ohne). */
export function standHalfWidthZ(feet: Feet, stand: PersonStand | undefined): number {
  let w = 0;
  for (const b of standBlocks(feet, stand)) w = Math.max(w, -b.min[2], b.max[2]);
  return w;
}
