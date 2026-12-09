/**
 * Aufstellung im Vergleich (rein, ohne 3D-Bibliothek): Reihenfolge der Personen in der Reihe, Verschieben um einen
 * Platz, Sortieren, Raster für den Fußvergleich und versetzte Beschriftungen gegen Überlappung.
 *
 * Koordinaten wie in `arrangement.ts`: +X vorne, +Y oben, +Z rechts (aus Sicht der Person), Boden bei y = 0.
 */

/** Höchstzahl gleichzeitig verglichener Personen bzw. Modelle (inklusive Studio-Entwurf). */
export const MAX_COMPARE = 12;

/**
 * Gespeicherte Reihenfolge anwenden: zuerst die Kennungen in der Reihenfolge von `order`, danach alle übrigen
 * (z. B. neu hinzugekommene) in ihrer ursprünglichen Reihenfolge. Unbekannte Einträge in `order` entfallen.
 */
export function applyOrder(ids: readonly string[], order: readonly string[]): string[] {
  const present = new Set(ids);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of order) {
    if (present.has(id) && !seen.has(id)) {
      out.push(id);
      seen.add(id);
    }
  }
  for (const id of ids) if (!seen.has(id)) out.push(id);
  return out;
}

/** Eine Person um einen Platz nach links (−1) oder rechts (+1) verschieben; am Rand bleibt die Reihe unverändert. */
export function moveSlot(ids: readonly string[], id: string, dir: -1 | 1): string[] {
  const out = [...ids];
  const i = out.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= out.length) return out;
  out[i] = out[j]!;
  out[j] = id;
  return out;
}

/** Aufsteigend nach Wert sortieren (stabil: bei Gleichstand bleibt die bisherige Reihenfolge). */
export function orderByValue(entries: readonly { id: string; value: number }[]): string[] {
  return entries
    .map((e, i) => ({ ...e, i }))
    .sort((a, b) => a.value - b.value || a.i - b.i)
    .map((e) => e.id);
}

// ------------------------------------------------------------------------------- Fußvergleich --

/** Beide Füße einer Person in ihren eigenen Koordinaten (Blick nach +X). */
export interface FeetFootprint {
  /** Hinterster Punkt der Fersen (kleinstes x). */
  heelX: number;
  /** Vorderster Punkt der Zehen (größtes x). */
  toeX: number;
  /** Seitliche Ausdehnung beider Füße. */
  minZ: number;
  maxZ: number;
}

export interface FeetGridOptions {
  /** Abstand zwischen den Spalten (in Blickrichtung, mm). */
  gapXMm: number;
  /** Abstand zwischen den Reihen (quer, mm; Platz für Beschriftung und Maßband). */
  gapZMm: number;
  /** Seitenverhältnis Breite/Höhe der Ansicht von oben (Standard 1,5). */
  aspect?: number;
  /** Spaltenbreite auf ein Vielfaches runden (mm), damit Fersenlinien auf dem Raster liegen. */
  snapMm?: number;
}

export interface FeetGrid {
  /** Verschiebung je Person (ohne Drehung). */
  placements: { x: number; z: number }[];
  cols: number;
  rows: number;
  /** Zellgröße in mm (x = Spalte, z = Reihe). */
  cellX: number;
  cellZ: number;
}

/** Spaltenzahl, bei der ein Raster aus `n` Zellen eine Ansicht mit Seitenverhältnis `aspect` am besten füllt. */
export function bestColumns(n: number, cellX: number, cellZ: number, aspect = 1.5): number {
  if (n <= 1) return 1;
  let best = 1;
  let bestScale = -Infinity;
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    // Leere Spalten bringen nichts: gleiche Reihenzahl mit weniger Spalten ist immer besser
    if (cols > 1 && Math.ceil(n / (cols - 1)) === rows) continue;
    const scale = Math.min(aspect / (cols * cellX), 1 / (rows * cellZ));
    if (scale > bestScale + 1e-12) {
      bestScale = scale;
      best = cols;
    }
  }
  return best;
}

/**
 * Fußvergleich: Personen in einem Raster (zeilenweise in Reihenfolge), Fersen jeder Spalte auf einer Linie
 * (Spalte 0 bei x = 0), Füße jeder Reihe mittig auf z = Reihe · Zellhöhe. In der Draufsicht (oben = −Z)
 * liest sich das Raster von links nach rechts und von oben nach unten.
 */
export function feetGrid(feet: readonly FeetFootprint[], opts: FeetGridOptions): FeetGrid {
  if (!feet.length) return { placements: [], cols: 0, rows: 0, cellX: 0, cellZ: 0 };
  const maxLen = Math.max(...feet.map((f) => f.toeX - f.heelX));
  const maxSpan = Math.max(...feet.map((f) => f.maxZ - f.minZ));
  const snap = opts.snapMm ?? 0;
  const rawX = maxLen + opts.gapXMm;
  const cellX = snap > 0 ? Math.ceil(rawX / snap) * snap : rawX;
  const cellZ = maxSpan + opts.gapZMm;
  const cols = bestColumns(feet.length, cellX, cellZ, opts.aspect ?? 1.5);
  const rows = Math.ceil(feet.length / cols);
  const placements = feet.map((f, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    return { x: col * cellX - f.heelX, z: row * cellZ - (f.minZ + f.maxZ) / 2 };
  });
  return { placements, cols, rows, cellX, cellZ };
}

// --------------------------------------------------------------------- Versetzte Beschriftungen --

/** Beschriftung in Bildschirm-Pixeln: Mittelpunkt x, Unterkante y (nach unten wachsend), Breite und Höhe. */
export interface LabelBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Ebene je Beschriftung (0 = am Ankerpunkt, 1 = eine Beschriftungshöhe darüber …), sodass sich keine zwei
 * überlappen. Gierig von links nach rechts: jede Beschriftung erhält die niedrigste freie Ebene.
 */
export function staggerLevels(boxes: readonly LabelBox[], gapPx = 4): number[] {
  const order = boxes.map((_, i) => i).sort((a, b) => boxes[a]!.x - boxes[b]!.x || a - b);
  const levels = new Array<number>(boxes.length).fill(0);
  const placed: { left: number; right: number; top: number; bottom: number }[] = [];
  for (const i of order) {
    const b = boxes[i]!;
    const left = b.x - b.w / 2;
    const right = b.x + b.w / 2;
    for (let level = 0; level <= boxes.length; level++) {
      const bottom = b.y - level * (b.h + gapPx);
      const top = bottom - b.h;
      const clash = placed.some((p) => left < p.right + gapPx && right > p.left - gapPx && top < p.bottom + gapPx && bottom > p.top - gapPx);
      if (!clash) {
        levels[i] = level;
        placed.push({ left, right, top, bottom });
        break;
      }
    }
  }
  return levels;
}

// ------------------------------------------------------------------------ Füße aufrecht in einer Reihe --

/**
 * Füße aufrecht nebeneinander (Ferse am Boden, Zehen nach oben, Sohle zur Kamera): Mittelpunkte der Füße entlang z.
 * Platz 1 steht in der Frontansicht links (dort zeigt +z nach links), die Reihe ist um z = 0 zentriert.
 * `widths`: Fußbreite je Person (mm), `gapMm`: freier Abstand zwischen den Füßen.
 */
export function feetRow(widths: readonly number[], gapMm: number): number[] {
  if (!widths.length) return [];
  const slot = Math.max(...widths) + gapMm;
  const n = widths.length;
  return widths.map((_, i) => ((n - 1) / 2 - i) * slot);
}
