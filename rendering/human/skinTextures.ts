/**
 * Auswahl der Körper-Hauttextur (MakeHuman-Community, CC0; ADR-0015) und Farbfaktor für den gewählten Hautton.
 *
 * Rein (ohne three/DOM): Die Textur mit der ähnlichsten Helligkeit wird gewählt, der Farbfaktor ist
 * „Ziel ÷ mittlere Texturfarbe“ im linearen Farbraum. Der Hautton bleibt damit die Wahl der Person,
 * die Textur liefert nur Struktur (Poren, Relief, natürliche Farbschwankung). Maße bleiben unberührt.
 */

export interface SkinTextureEntry {
  id: string;
  albedo: string;
  normal: string;
  /** Mittlere Hautfarbe (sRGB 0..1) auf Brust/Bauch der Textur. */
  meanSrgb: [number, number, number];
  sources: { kind: string; asset: string; file: string; author: string; license: string; source: string }[];
}

export interface SkinTextureManifest {
  pack: string;
  url: string;
  skins: SkinTextureEntry[];
}

export function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function hexToLinear(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const v = h.length === 3 ? h.split('').map((x) => x + x) : [h.slice(0, 2), h.slice(2, 4), h.slice(4, 6)];
  return v.map((x) => srgbToLinear(parseInt(x, 16) / 255)) as [number, number, number];
}

/** Relative Leuchtdichte (Rec. 709) einer linearen Farbe. */
export function luminance(c: readonly [number, number, number]): number {
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

/** Grenzen des Farbfaktors: Darüber hinaus würde die Textur ausbrennen bzw. absaufen. */
export const TINT_RANGE: [number, number] = [0.2, 2.5];

export function pickSkinTexture(targetHex: string, skins: readonly SkinTextureEntry[]): { skin: SkinTextureEntry; tint: [number, number, number] } | null {
  if (!skins.length) return null;
  const target = hexToLinear(targetHex);
  const lt = Math.max(luminance(target), 1e-4);
  let best = skins[0]!;
  let bestD = Infinity;
  for (const s of skins) {
    const m = s.meanSrgb.map(srgbToLinear) as [number, number, number];
    const d = Math.abs(Math.log(lt / Math.max(luminance(m), 1e-4)));
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  const mean = best.meanSrgb.map(srgbToLinear);
  const tint = target.map((t, i) => Math.min(TINT_RANGE[1], Math.max(TINT_RANGE[0], t / Math.max(mean[i]!, 1e-4)))) as [number, number, number];
  return { skin: best, tint };
}
