/**
 * Körpergröße der Bevölkerung (Mikrozensus 2025): gewichtete Mittelwerte, Altersgruppen, Einordnung mit
 * angenommener Streuung (ANSUR II) und die daraus konstruierten Männer zum Größenvergleich.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ageGroupFor,
  ageRangeLabel,
  DEFAULT_AGE_RANGE,
  HEIGHT_SD_MM,
  heightPlacement,
  MIKROZENSUS_2025,
  placementShare,
  weightedMeanHeightMm,
} from '@/domain/statistics/population';
import { BODY_STATS } from '@/domain/statistics/anthropometry';
import { FEMALE_MEAN_MM, FEMALE_SD_MM } from '@/domain/measurement/bodyReferences';
import {
  EXAMPLE_PEOPLE,
  exampleAlias,
  exampleContent,
  findExample,
  isExampleId,
  MALE_MEAN_MM,
  MALE_RATIOS,
  REFERENCE_MEN,
  referenceMenTexts,
  VEALE_ERECT,
  VEALE_FLACCID,
} from '@/domain/measurement/examples';
import { validateProfile } from '@/domain/measurement/validation';
import { withState } from '@/domain/measurement/states';
import { fitHuman, humanSpecFromBody, parseHumanAsset, type HumanManifest } from '@/rendering/human/humanModel';

describe('Mikrozensus 2025: Tabellen und gewichtete Mittelwerte', () => {
  it('13 lückenlose Altersgruppen je Geschlecht, 18 bis offen', () => {
    for (const sex of ['male', 'female'] as const) {
      const g = MIKROZENSUS_2025[sex].groups;
      expect(g).toHaveLength(13);
      expect(g[0]!.minAge).toBe(18);
      expect(g[g.length - 1]!.maxAge).toBeNull();
      for (let i = 1; i < g.length; i++) expect(g[i]!.minAge).toBe(g[i - 1]!.maxAge);
    }
  });

  it('18–59 Jahre, nach Bevölkerung gewichtet: Männer 180,3 cm, Frauen 167,1 cm', () => {
    expect(weightedMeanHeightMm('male')).toBeCloseTo(1802.774, 2);
    expect(weightedMeanHeightMm('female')).toBeCloseTo(1670.986, 2);
    expect(DEFAULT_AGE_RANGE).toEqual({ minAge: 18, maxAge: 60 });
    // Handrechnung Männer: Σ (Mittelwert × Bevölkerung) / Σ Bevölkerung
    const g = MIKROZENSUS_2025.male.groups.slice(0, 9);
    const n = g.reduce((s, x) => s + x.populationK, 0);
    expect(n).toBe(22_195);
    expect(weightedMeanHeightMm('male')).toBeCloseTo((g.reduce((s, x) => s + x.meanCm * x.populationK, 0) / n) * 10, 9);
  });

  it('alle Altersgruppen gewichtet ≈ veröffentlichter Gesamtwert (179,1 / 165,9 cm, Rundung der Tabelle)', () => {
    expect(Math.abs(weightedMeanHeightMm('male', 18, null) / 10 - MIKROZENSUS_2025.male.totalMeanCm)).toBeLessThan(0.15);
    expect(Math.abs(weightedMeanHeightMm('female', 18, null) / 10 - MIKROZENSUS_2025.female.totalMeanCm)).toBeLessThan(0.15);
    // Teilbereich: nur ganze Gruppen; leerer Bereich wirft
    expect(weightedMeanHeightMm('male', 20, 25)).toBeCloseTo(1815, 6);
    expect(() => weightedMeanHeightMm('male', 21, 24)).toThrow();
  });

  it('Streuung: SD aus ANSUR II (Männer wie in den Körpermaßen der Statistik)', () => {
    expect(HEIGHT_SD_MM.male).toBe(BODY_STATS.stature.sd);
    expect(HEIGHT_SD_MM.female).toBe(FEMALE_SD_MM);
    // Referenzfrauen nutzen denselben Mittelwert
    expect(FEMALE_MEAN_MM).toBe(Math.round(weightedMeanHeightMm('female')));
  });

  it('Quelle in der Dokumentation mit Tabelle der Männer', () => {
    const doc = readFileSync('docs/quellen.md', 'utf8');
    expect(doc).toContain('koerpermasse-maenner.html');
    expect(doc).toMatch(/Männer zum Größenvergleich/);
    expect(doc).toContain('180,3 cm');
  });
});

describe('Altersgruppen', () => {
  it('Grenzen: Untergrenze einschließlich, Obergrenze ausschließlich; unter 18 keine Gruppe', () => {
    expect(ageGroupFor('male', 18)!.meanCm).toBe(181.1);
    expect(ageGroupFor('male', 19.9)!.meanCm).toBe(181.1);
    expect(ageGroupFor('male', 20)!.meanCm).toBe(181.5);
    expect(ageGroupFor('male', 34)!.meanCm).toBe(180.2);
    expect(ageGroupFor('female', 74)!.meanCm).toBe(164.0);
    expect(ageGroupFor('female', 75)!.meanCm).toBe(162.4);
    expect(ageGroupFor('female', 101)!.meanCm).toBe(162.4);
    expect(ageGroupFor('male', 17)).toBeNull();
    expect(ageGroupFor('male', Number.NaN)).toBeNull();
  });

  it('Bezeichnungen in ganzen Jahren, alle Sprachen', () => {
    expect(ageRangeLabel(18, 60, 'de')).toBe('18–59 Jahre');
    expect(ageRangeLabel(30, 35, 'en')).toBe('aged 30–34');
    expect(ageRangeLabel(75, null, 'de')).toBe('ab 75 Jahre');
    expect(ageRangeLabel(75, null, 'fr')).toBe('75 ans et plus');
  });
});

describe('Einordnung der Körpergröße', () => {
  it('Normalverteilungs-Näherung um den Gruppenmittelwert mit SD aus ANSUR II', () => {
    const mean = weightedMeanHeightMm('male');
    expect(heightPlacement('male', mean)!.fractionBelow).toBeCloseTo(0.5, 6);
    expect(heightPlacement('male', mean + 1.645 * 68.6)!.fractionBelow).toBeCloseTo(0.95, 3);
    expect(heightPlacement('male', mean - 1.645 * 68.6)!.fractionBelow).toBeCloseTo(0.05, 3);
    // Beispiel aus der Aufgabe: 186,0 cm → etwa 81 % (z = 0,83)
    const kai = heightPlacement('male', 1860)!;
    expect(kai.fractionBelow).toBeCloseTo(0.797, 2);
    expect(kai.group).toBe('men');
    expect(kai.byAge).toBe(false);
    expect(kai.source.de).toBe('Mikrozensus 2025, 18–59 Jahre, Selbstauskunft; Streuung angenommen');
    expect(kai.source.en).toBe('Mikrozensus 2025, aged 18–59, self-reported; spread assumed');
    expect(kai.source.fr).toBe('Mikrozensus 2025, 18–59 ans, déclaratif ; dispersion supposée');
    const anna = heightPlacement('female', 1671)!;
    expect(anna.group).toBe('women');
    expect(anna.fractionBelow).toBeCloseTo(0.5, 2);
  });

  it('mit Altersangabe die Altersgruppe (Ältere sind kleiner → gleiche Größe liegt höher)', () => {
    const young = heightPlacement('male', 1780, { ageYears: 22 })!;
    const old = heightPlacement('male', 1780, { ageYears: 80 })!;
    expect(young.byAge).toBe(true);
    expect(young.meanMm).toBe(1815);
    expect(old.meanMm).toBe(1749);
    expect(old.fractionBelow).toBeGreaterThan(young.fractionBelow);
    expect(young.fractionBelow).toBeCloseTo(0.305, 3);
    expect(old.source.de).toBe('Mikrozensus 2025, ab 75 Jahre, Selbstauskunft; Streuung angenommen');
    expect(heightPlacement('female', 1650, { ageYears: 31 })!.source.de).toContain('30–34 Jahre');
    // unter 18 → Standardbereich
    expect(heightPlacement('male', 1780, { ageYears: 16 })!.byAge).toBe(false);
    expect(heightPlacement('male', 1780, { ageYears: undefined })!.byAge).toBe(false);
  });

  it('ungültige Größe → null', () => {
    for (const h of [0, -5, Number.NaN, Infinity]) expect(heightPlacement('male', h)).toBeNull();
  });

  it('Anteil für Sätze: Richtung, ganze Prozent, ab 99 % eine Stelle, Ränder „über 99,9 %“', () => {
    expect(placementShare(0.85)).toEqual({ above: true, over: false, percent: 85, decimals: 0 });
    expect(placementShare(0.3)).toEqual({ above: false, over: false, percent: 70, decimals: 0 });
    expect(placementShare(0.993)).toEqual({ above: true, over: false, percent: 99.3, decimals: 1 });
    expect(placementShare(0.9995)).toEqual({ above: true, over: true, percent: 99.9, decimals: 1 });
    expect(placementShare(0)).toEqual({ above: false, over: true, percent: 99.9, decimals: 1 });
    for (const bad of [Number.NaN, -0.1, 1.1]) expect(placementShare(bad)).toBeNull();
  });
});

describe('Männer zum Größenvergleich', () => {
  const read = (p: string) => {
    const b = readFileSync(p);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  };
  const male = parseHumanAsset(JSON.parse(readFileSync('public/assets/human/hm08-male.json', 'utf8')) as HumanManifest, read('public/assets/human/hm08-male.bin'));

  it('Größen: Ø Mikrozensus 2025 (Männer 18–59), klein/groß = Ø ∓ 1,645 × 68,6 mm', () => {
    expect(MALE_MEAN_MM).toBe(1803);
    expect(REFERENCE_MEN.map((r) => r.heightMm)).toEqual([1690, 1803, 1916]);
    expect(REFERENCE_MEN.map((r) => r.id)).toEqual(['example:ref-male-p5', 'example:ref-male-mean', 'example:ref-male-p95']);
    // ≈ 5./95. Perzentil der angenommenen Verteilung
    expect(heightPlacement('male', REFERENCE_MEN[0]!.heightMm)!.fractionBelow).toBeCloseTo(0.05, 2);
    expect(heightPlacement('male', REFERENCE_MEN[2]!.heightMm)!.fractionBelow).toBeCloseTo(0.95, 2);
  });

  it('Kennungen, Suche und Namen in allen Sprachen; Beispielpersonen unverändert', () => {
    expect(EXAMPLE_PEOPLE).toHaveLength(10);
    for (const r of REFERENCE_MEN) {
      expect(isExampleId(r.id)).toBe(true);
      expect(findExample(r.id)).toBe(r);
      expect(EXAMPLE_PEOPLE.some((e) => e.id === r.id)).toBe(false);
    }
    expect(exampleAlias(REFERENCE_MEN[1]!, 'de')).toBe('Mann Ø (180,3 cm)');
    expect(exampleAlias(REFERENCE_MEN[0]!, 'de')).toBe('Mann, klein (169 cm)');
    expect(exampleAlias(REFERENCE_MEN[2]!, 'en')).toBe('Man, tall (191.6 cm)');
    expect(exampleAlias(REFERENCE_MEN[1]!, 'fr')).toBe('Homme moy. (180,3 cm)');
    expect(findExample('example:ref-male-xx')).toBeUndefined();
    for (const l of ['de', 'en', 'fr'] as const) {
      const t = referenceMenTexts(l);
      expect(t.group.length).toBeGreaterThan(5);
      expect(t.note).toMatch(/Mikrozensus 2025/);
      expect(t.note).toMatch(/Veale/);
    }
  });

  it('gültige Profile (Herkunft Referenz) mit Penis-Mittelwerten nach Veale 2015 und ANSUR-II-Proportionen', () => {
    for (const r of REFERENCE_MEN) {
      const c = exampleContent(r);
      expect(c.provenance).toBe('reference');
      expect(validateProfile(c).issues.filter((i) => i.severity === 'error'), r.id).toEqual([]);
      expect(c.measurements.lengthMm).toBe(VEALE_ERECT.length.mean);
      expect(c.measurements.circumferenceMidMm).toBe(VEALE_ERECT.girth.mean);
      const f = withState(c, 'flaccid')!;
      expect(f.measurements.lengthMm).toBe(VEALE_FLACCID.length.mean);
      expect(f.measurements.circumferenceMidMm).toBe(VEALE_FLACCID.girth.mean);
      expect(validateProfile(f).issues.filter((i) => i.severity === 'error')).toEqual([]);
      const b = c.bodyParameters;
      expect(b.heightMm).toBe(r.heightMm);
      expect(b.legLengthMm).toBe(Math.round(r.heightMm * MALE_RATIOS.inseam));
      expect(b.shoulderWidthMm).toBe(Math.round(r.heightMm * MALE_RATIOS.shoulder));
      expect(b.hipWidthMm).toBe(Math.round(r.heightMm * MALE_RATIOS.hip));
      expect(b.footLengthMm).toBe(Math.round(r.heightMm * MALE_RATIOS.foot));
    }
  });

  it('Körper werden exakt angepasst (Größe, Innenbein, Fuß, Breiten)', () => {
    for (const r of REFERENCE_MEN) {
      const b = exampleContent(r).bodyParameters;
      const fit = fitHuman(male, humanSpecFromBody(b));
      expect(fit.achieved.heightMm).toBeCloseTo(r.heightMm, 3);
      expect(Math.abs(fit.achieved.legLengthMm - b.legLengthMm!)).toBeLessThan(1);
      expect(Math.abs(fit.achieved.footLengthMm - b.footLengthMm!)).toBeLessThan(0.5);
      expect(fit.notes, r.id).toHaveLength(0);
    }
  });
});
