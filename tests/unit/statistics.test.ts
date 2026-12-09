import { describe, expect, it } from 'vitest';
import { defaultContent } from '@/domain/measurement/defaults';
import { DATASETS, datasetById, datasetLabel, SOURCES } from '@/domain/statistics/datasets';
import { empiricalCdf, mean, median, normalCdf, normalQuantile, pearson, quantile, sampleSd, summarize } from '@/domain/statistics/descriptive';
import { bivariateNormal, mulberry32, seedFromString } from '@/domain/statistics/random';
import { collectionStatistics, datasetCompatibility, formatFraction, nomogram, placement } from '@/domain/statistics/reference';
import { randomSyntheticContent, simulatePopulation } from '@/domain/statistics/synthetic';
import { validateProfile } from '@/domain/measurement/validation';

describe('Deskriptive Statistik', () => {
  it('Mittelwert, Median, SD, Quantile (Typ 7)', () => {
    const xs = [1, 2, 3, 4, 10];
    expect(mean(xs)).toBe(4);
    expect(median(xs)).toBe(3);
    expect(sampleSd([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2.13809, 5);
    expect(quantile([1, 2, 3, 4], 0.25)).toBeCloseTo(1.75, 12);
    expect(empiricalCdf(xs, 3)).toBe(0.6);
    expect(Number.isNaN(mean([]))).toBe(true);
    expect(summarize(xs)).toMatchObject({ n: 5, min: 1, max: 10 });
  });

  it('Normalverteilung: CDF und Quantil sind zueinander invers', () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 7);
    expect(normalCdf(1.959964)).toBeCloseTo(0.975, 6);
    for (const p of [0.001, 0.025, 0.2, 0.5, 0.8, 0.975, 0.999]) {
      expect(normalCdf(normalQuantile(p))).toBeCloseTo(p, 6);
    }
    expect(normalQuantile(0.975, 131.2, 16.6)).toBeCloseTo(131.2 + 1.959964 * 16.6, 3);
  });
});

describe('Zufall & Simulation (reproduzierbar)', () => {
  it('gleicher Seed → identische Folge', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 100; i++) expect(a()).toBe(b());
    expect(seedFromString('abc')).toBe(seedFromString('abc'));
  });

  it('Simulierte Population trifft Mittelwert/SD der Quelle und die vorgegebene Korrelation', () => {
    const pop = simulatePopulation({ lengthDatasetId: 'veale2015-erect-length', circumferenceDatasetId: 'veale2015-erect-circumference', size: 20000, seed: 7, correlation: 0.4 });
    const L = pop.map((p) => p.lengthMm);
    const C = pop.map((p) => p.circumferenceMm);
    expect(mean(L)).toBeCloseTo(131.2, 0);
    expect(sampleSd(L)).toBeCloseTo(16.6, 0);
    expect(mean(C)).toBeCloseTo(116.6, 0);
    expect(pearson(L, C)).toBeCloseTo(0.4, 1);
    const again = simulatePopulation({ lengthDatasetId: 'veale2015-erect-length', circumferenceDatasetId: 'veale2015-erect-circumference', size: 20000, seed: 7, correlation: 0.4 });
    expect(again).toEqual(pop);
  });

  it('Bivariate Normalverteilung lehnt ungültige Korrelation ab', () => {
    expect(() => bivariateNormal(mulberry32(1), [0, 0], [1, 1], 1.5)).toThrow();
  });

  it('Zufallsmodell ist synthetisch gekennzeichnet und gültig', () => {
    for (let s = 1; s < 50; s++) {
      const c = randomSyntheticContent(s);
      expect(c.provenance).toBe('synthetic');
      expect(validateProfile(c).hasErrors).toBe(false);
    }
  });
});

describe('Referenzdaten', () => {
  it('Jeder Datensatz hat Quelle, Protokoll, Population, Limitationen', () => {
    for (const d of DATASETS) {
      expect(SOURCES[d.source]).toBeDefined();
      expect(d.sampleSize).toBeGreaterThan(0);
      for (const l of ['de', 'en', 'fr'] as const) {
        expect(d.population[l].length).toBeGreaterThan(20);
        expect(d.protocol.description[l].length).toBeGreaterThan(10);
        expect(d.title[l].length).toBeGreaterThan(5);
        for (const lim of d.limitations) expect(lim[l].length).toBeGreaterThan(10);
      }
      expect(d.limitations.length).toBeGreaterThan(0);
      expect(d.distribution.sdMm).toBeGreaterThan(0);
      // Rückwärtskompatibel: `label` ist die deutsche Bezeichnung
      expect(d.label).toBe(d.title.de);
      expect(datasetLabel(d)).toBe(d.label);
    }
    expect(datasetLabel(datasetById('veale2015-erect-length')!, 'en')).toBe('Erect length (clinical)');
  });

  it('Werte entsprechen den zitierten Publikationen (Veale 2015, Herbenick 2014)', () => {
    expect(datasetById('veale2015-erect-length')?.distribution).toMatchObject({ meanMm: 131.2, sdMm: 16.6 });
    expect(datasetById('veale2015-erect-length')?.sampleSize).toBe(692);
    expect(datasetById('veale2015-flaccid-length')?.distribution).toMatchObject({ meanMm: 91.6, sdMm: 15.7 });
    expect(datasetById('veale2015-stretched-length')?.distribution).toMatchObject({ meanMm: 132.4, sdMm: 18.9 });
    expect(datasetById('veale2015-flaccid-circumference')?.distribution).toMatchObject({ meanMm: 93.1, sdMm: 9.0 });
    expect(datasetById('veale2015-erect-circumference')?.distribution).toMatchObject({ meanMm: 116.6, sdMm: 11.0 });
    expect(datasetById('herbenick2014-erect-length')?.distribution).toMatchObject({ meanMm: 141.5, sdMm: 26.6 });
    expect(datasetById('herbenick2014-erect-length')?.verification).toBe('secondary');
  });

  it('Kompatibilität: gleiches Protokoll kompatibel, anderer Zustand inkompatibel', () => {
    const d = datasetById('veale2015-erect-length')!;
    const proto = { ...defaultContent().measurementProtocol, measuredBy: 'clinician' as const };
    expect(datasetCompatibility(d, proto, 0).compatibility).toBe('compatible');
    expect(datasetCompatibility(d, { ...proto, state: 'flaccid' }, 0).compatibility).toBe('incompatible');
    expect(datasetCompatibility(d, { ...proto, lengthReference: 'skinSurface' }, 0).compatibility).toBe('incompatible');
    expect(datasetCompatibility(d, { ...proto, measuredBy: 'self' }, 0).compatibility).toBe('uncertain');
    expect(datasetCompatibility(d, proto, 20).compatibility).toBe('uncertain');
    const circ = datasetById('veale2015-erect-circumference')!;
    expect(datasetCompatibility(circ, { ...proto, primaryCircumference: 'distal' }, 0).compatibility).toBe('incompatible');
    expect(datasetCompatibility(datasetById('herbenick2014-erect-length')!, { ...proto, measuredBy: 'self' }, 0).compatibility).toBe('uncertain');
  });

  it('Begründungen: Deutsch als Standard, Englisch/Französisch über locale', () => {
    const d = datasetById('veale2015-erect-length')!;
    const proto = { ...defaultContent().measurementProtocol, measuredBy: 'self' as const, state: 'flaccid' as const };
    const de = datasetCompatibility(d, proto, 0);
    expect(de.reasons[0]).toBe('Anderer Zustand (erigiert/schlaff/gestreckt).');
    expect(de.reasons[1]).toBe('Referenz: Messung durch Fachpersonal; dein Wert: Selbstmessung.');
    const en = datasetCompatibility(d, proto, 0, 'en');
    expect(en.compatibility).toBe(de.compatibility);
    expect(en.reasons).toHaveLength(de.reasons.length);
    expect(en.reasons[0]).toBe('Different state (erect/flaccid/stretched).');
    expect(en.reasons[1]).toBe('Reference: measured by health professionals; your value: self-measured.');
    expect(datasetCompatibility(d, proto, 0, 'fr').reasons[0]).toBe('État différent (en érection/au repos/étiré).');
  });

  it('Einordnung: Mittelwert entspricht 50 %, Ränder ohne Scheingenauigkeit', () => {
    const d = datasetById('veale2015-erect-length')!;
    expect(placement(131.2, d).fractionBelow).toBeCloseTo(0.5, 6);
    expect(placement(131.2 + 16.6, d).z).toBeCloseTo(1, 9);
    expect(placement(250, d).inTail).toBe(true);
    expect(formatFraction(0.00001)).toBe('< 0,1 %');
    expect(formatFraction(0.99999)).toBe('> 99,9 %');
    expect(formatFraction(0.5)).toBe('50,0 %');
    expect(formatFraction(0.00001, 'en')).toBe('< 0.1%');
    expect(formatFraction(0.99999, 'en')).toBe('> 99.9%');
    expect(formatFraction(0.5, 'en')).toBe('50.0%');
    expect(formatFraction(0.00001, 'fr')).toBe('< 0,1 %');
    expect(formatFraction(0.5, 'fr')).toBe('50,0 %');
    const nomo = nomogram(d);
    expect(nomo.find((x) => x.p === 0.5)?.valueMm).toBeCloseTo(131.2, 6);
  });

  it('Sammlungsstatistik trennt nach Herkunft und Zustand und nutzt keine Annahmewerte', () => {
    const a = defaultContent();
    a.provenance = 'selfReported';
    const b = structuredClone(a);
    b.measurements.lengthMm = 150;
    b.bodyParameters.heightMm = 1800;
    const s = defaultContent();
    s.provenance = 'synthetic';
    s.measurements = { lengthMm: 100 }; // kein Umfang angegeben
    const groups = collectionStatistics([a, b, s]);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatchObject({ provenance: 'selfReported', n: 2 });
    expect(groups[0]!.length.mean).toBeCloseTo(140.6, 9);
    expect(groups[0]!.heightRatio?.n).toBe(1);
    expect(groups[1]).toMatchObject({ provenance: 'synthetic', n: 1, circumference: null });
  });
});
