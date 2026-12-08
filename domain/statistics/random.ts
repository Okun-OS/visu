/**
 * Deterministischer Zufall für Simulationen (reproduzierbar per Seed).
 * Nicht für Kryptografie verwenden (dafür: Web Crypto).
 */

export type Rng = () => number;

/** Mulberry32 – kleiner, schneller 32-Bit-PRNG mit guter Verteilung für Simulationen. */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Seed aus Text (FNV-1a), damit Nutzer lesbare Seeds verwenden können. */
export function seedFromString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Standardnormalverteilte Zufallszahlen (Box-Muller). */
export function createNormal(rng: Rng): () => number {
  let spare: number | null = null;
  return () => {
    if (spare !== null) {
      const s = spare;
      spare = null;
      return s;
    }
    let u = 0;
    while (u <= Number.EPSILON) u = rng();
    const v = rng();
    const r = Math.sqrt(-2 * Math.log(u));
    spare = r * Math.sin(2 * Math.PI * v);
    return r * Math.cos(2 * Math.PI * v);
  };
}

/** Bivariat normalverteilte Paare mit Korrelation ρ (Cholesky). */
export function bivariateNormal(
  rng: Rng,
  mean: [number, number],
  sd: [number, number],
  rho: number,
): () => [number, number] {
  if (rho < -1 || rho > 1) throw new Error('Korrelation muss in [-1, 1] liegen');
  const n = createNormal(rng);
  const k = Math.sqrt(1 - rho * rho);
  return () => {
    const z1 = n();
    const z2 = n();
    return [mean[0] + sd[0] * z1, mean[1] + sd[1] * (rho * z1 + k * z2)];
  };
}
