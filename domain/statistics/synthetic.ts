/**
 * Synthetische Modelle und Populationen (klar als Simulation gekennzeichnet).
 */
import { defaultContent } from '../measurement/defaults';
import type { ProfileContent } from '../measurement/schema';
import { datasetById, type ReferenceDataset } from './datasets';
import { bivariateNormal, mulberry32 } from './random';

export interface PopulationSpec {
  lengthDatasetId: string;
  circumferenceDatasetId: string;
  size: number;
  seed: number;
  /** Korrelation Länge/Umfang – **Annahme**, in den Quellen nicht belegt. */
  correlation: number;
}

export interface SyntheticSample {
  lengthMm: number;
  circumferenceMm: number;
}

function requireDataset(id: string): ReferenceDataset {
  const d = datasetById(id);
  if (!d) throw new Error(`Unbekannter Datensatz: ${id}`);
  return d;
}

/** Werte ≤ 0 sind physikalisch unmöglich und werden neu gezogen (dokumentierte Trunkierung). */
export function simulatePopulation(spec: PopulationSpec): SyntheticSample[] {
  const dl = requireDataset(spec.lengthDatasetId).distribution;
  const dc = requireDataset(spec.circumferenceDatasetId).distribution;
  const draw = bivariateNormal(mulberry32(spec.seed), [dl.meanMm, dc.meanMm], [dl.sdMm, dc.sdMm], spec.correlation);
  const out: SyntheticSample[] = [];
  let guard = 0;
  while (out.length < spec.size && guard < spec.size * 100) {
    guard++;
    const [l, c] = draw();
    if (l > 10 && c > 15) out.push({ lengthMm: l, circumferenceMm: c });
  }
  return out;
}

const STATE_DATASETS = {
  erect: ['veale2015-erect-length', 'veale2015-erect-circumference'],
  flaccid: ['veale2015-flaccid-length', 'veale2015-flaccid-circumference'],
  stretched: ['veale2015-stretched-length', 'veale2015-flaccid-circumference'],
} as const;

/**
 * Zufälliges synthetisches Modell auf Basis klinischer Referenzverteilungen (Veale et al. 2015).
 * Formparameter werden gleichverteilt aus dokumentierten Bereichen gezogen.
 */
export function randomSyntheticContent(seed: number, base: ProfileContent = defaultContent()): ProfileContent {
  const rng = mulberry32(seed);
  const state = base.measurementProtocol.state;
  const [lid, cid] = STATE_DATASETS[state];
  const [sample] = simulatePopulation({ lengthDatasetId: lid, circumferenceDatasetId: cid, size: 1, seed: seed ^ 0x9e3779b9, correlation: 0 });
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)]!;
  const between = (lo: number, hi: number) => lo + rng() * (hi - lo);
  const mid = sample!.circumferenceMm;
  const c = structuredClone(base);
  c.measurements = {
    lengthMm: Math.round(sample!.lengthMm * 10) / 10,
    circumferenceBaseMm: Math.round(mid * between(1.0, 1.08) * 10) / 10,
    circumferenceMidMm: Math.round(mid * 10) / 10,
    circumferenceDistalMm: Math.round(mid * between(0.92, 1.0) * 10) / 10,
  };
  c.shape = {
    ...c.shape,
    glansShape: pick(['rounded', 'conical', 'bulbous'] as const),
    glansScale: Math.round(between(0.85, 1.15) * 100) / 100,
    crossSectionRatio: Math.round(between(0.95, 1.15) * 100) / 100,
    curvatureDeg: Math.round(rng() < 0.5 ? 0 : between(0, 25)),
    curvatureDirectionDeg: pick([0, 0, 90, 270, 180]),
  };
  c.provenance = 'synthetic';
  return c;
}
