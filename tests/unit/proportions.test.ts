/**
 * Proportionen im Ganzkörper-Vergleich: Verhältnisse zur Körpergröße, Skala, Gleichstand, Sätze in allen Sprachen,
 * Kennzeichnung von Modellwerten und Einordnung der Körpergröße.
 */
import { describe, expect, it } from 'vitest';
import {
  ANSUR_PROPORTIONS,
  enteredMetrics,
  PROPORTION_METRICS,
  PROPORTION_TEXTS,
  placementText,
  proportionRatios,
  proportionSentence,
  proportionViews,
  type BodyMeasuresMm,
  type ProportionMetricId,
  type ProportionPerson,
} from '@/domain/comparison/proportions';
import { FEMALE_RATIOS } from '@/domain/measurement/bodyReferences';
import { MALE_RATIOS } from '@/domain/measurement/examples';
import { heightPlacement } from '@/domain/statistics/population';
import { LOCALE_TAG, type Locale } from '@/domain/i18n/locale';
import { formatPercent } from '@/domain/units';

const ALL_ENTERED: Record<ProportionMetricId, boolean> = { inseam: true, hipHeight: true, shoulderWidth: true, hipWidth: true, footLength: true };

function body(h: number, r: Partial<Record<ProportionMetricId, number>> = {}): BodyMeasuresMm {
  return {
    heightMm: h,
    legLengthMm: h * (r.inseam ?? 0.48),
    hipHeightMm: h * (r.hipHeight ?? 0.513),
    shoulderWidthMm: h * (r.shoulderWidth ?? 0.237),
    hipWidthMm: h * (r.hipWidth ?? 0.197),
    footLengthMm: h * (r.footLength ?? 0.154),
  };
}

const person = (id: string, alias: string, b: BodyMeasuresMm, entered = ALL_ENTERED, sex: 'male' | 'female' = 'male'): ProportionPerson => ({ id, alias, sex, body: b, entered });
const fmt = (locale: Locale) => (r: number) => formatPercent(r, 1, LOCALE_TAG[locale]);
const norm = (s: string) => s.replace(/[  ]/g, ' ');

describe('Verhältnisse und Bezugswerte', () => {
  it('Verhältnis = Maß / Körpergröße; ungültige Größe → null', () => {
    const r = proportionRatios({ heightMm: 1860, legLengthMm: 913.26, hipHeightMm: 960, shoulderWidthMm: 440, hipWidthMm: 370, footLengthMm: 285 })!;
    expect(r.inseam).toBeCloseTo(0.491, 6);
    expect(r.footLength).toBeCloseTo(285 / 1860, 12);
    expect(proportionRatios(body(0))).toBeNull();
    expect(proportionRatios(body(Number.NaN))).toBeNull();
  });

  it('ANSUR-II-Bezugswerte stimmen mit den Referenzpersonen überein', () => {
    expect(ANSUR_PROPORTIONS.male).toEqual({ inseam: 0.4815, hipHeight: 0.5128, shoulderWidth: 0.2368, hipWidth: 0.197, footLength: 0.1544 });
    expect(ANSUR_PROPORTIONS.female).toEqual({ inseam: 0.4802, hipHeight: 0.519, shoulderWidth: 0.2244, hipWidth: 0.2174, footLength: 0.1513 });
    expect(ANSUR_PROPORTIONS.male.inseam).toBe(MALE_RATIOS.inseam);
    expect(ANSUR_PROPORTIONS.male.shoulderWidth).toBe(MALE_RATIOS.shoulder);
    expect(ANSUR_PROPORTIONS.female.hipWidth).toBe(FEMALE_RATIOS.hip);
    expect(ANSUR_PROPORTIONS.female.footLength).toBe(FEMALE_RATIOS.foot);
  });

  it('angegebene Maße (Fuß auch über Schuhgröße), sonst Modellwert', () => {
    expect(enteredMetrics({ heightMm: 1800 })).toEqual({ inseam: false, hipHeight: false, shoulderWidth: false, hipWidth: false, footLength: false });
    expect(enteredMetrics({ legLengthMm: 850, shoeSize: { system: 'eu', size: 43 } })).toEqual({ inseam: true, hipHeight: false, shoulderWidth: false, hipWidth: false, footLength: true });
  });
});

describe('Ansicht je Messgröße', () => {
  const kai = person('k', 'Kai', body(1860, { inseam: 0.4913 }));
  const ben = person('b', 'Ben', body(1740, { inseam: 0.4791 }));
  const lu = person('l', 'Lu', body(1800, { inseam: 0.4849 }));

  it('fünf Messgrößen in fester Reihenfolge, Werte in Eingabereihenfolge, größter/kleinster Wert', () => {
    const views = proportionViews([kai, ben, lu]);
    expect(views.map((v) => v.metric)).toEqual([...PROPORTION_METRICS]);
    const inseam = views[0]!;
    expect(inseam.values.map((v) => v.id)).toEqual(['k', 'b', 'l']);
    expect(inseam.top.map((v) => v.id)).toEqual(['k']);
    expect(inseam.bottom.map((v) => v.id)).toEqual(['b']);
    expect(inseam.allSame).toBe(false);
    expect(inseam.refs).toEqual({ male: 0.4815, female: 0.4802 });
  });

  it('Skala: ganze Prozentpunkte, enthält Werte und Bezugsstriche, mindestens 4 Punkte breit', () => {
    for (const v of proportionViews([kai, ben, lu])) {
      const [lo, hi] = v.domain;
      expect(hi - lo).toBeGreaterThanOrEqual(0.04 - 1e-9);
      expect(Math.round(lo * 100)).toBeCloseTo(lo * 100, 9);
      expect(Math.round(hi * 100)).toBeCloseTo(hi * 100, 9);
      for (const x of [...v.values.map((y) => y.ratio), v.refs.male, v.refs.female]) {
        expect(x).toBeGreaterThan(lo);
        expect(x).toBeLessThan(hi);
      }
    }
  });

  it('Gleichstand bei gleichem angezeigtem Wert (0,1 Prozentpunkte); alle gleich', () => {
    const a = person('a', 'Anna', body(1700, { inseam: 0.48501 }));
    const b = person('b', 'Ben', body(1800, { inseam: 0.48504 }));
    const c = person('c', 'Cem', body(1750, { inseam: 0.47 }));
    const v = proportionViews([a, b, c])[0]!;
    expect(v.top.map((x) => x.id)).toEqual(['a', 'b']);
    const same = proportionViews([a, b])[0]!;
    expect(same.allSame).toBe(true);
    expect(norm(proportionSentence(same, 'de', fmt('de')))).toBe('Innenbein: bei allen 48,5 % der Körpergröße.');
    expect(norm(proportionSentence(v, 'de', fmt('de')))).toBe('Anna und Ben haben im Verhältnis zur Größe die längsten Beine (Innenbein je 48,5 %), Cem die kürzesten (47,0 %).');
  });

  it('Personen ohne gültige Körpergröße fehlen; ohne Personen leere Sätze', () => {
    const views = proportionViews([kai, person('x', 'X', body(0))]);
    expect(views[0]!.values.map((v) => v.id)).toEqual(['k']);
    expect(proportionSentence(proportionViews([])[0]!, 'de', fmt('de'))).toBe('');
  });
});

describe('Sätze', () => {
  const kai = person('k', 'Kai', body(1860, { inseam: 0.4913, hipHeight: 0.52, shoulderWidth: 0.241, hipWidth: 0.195, footLength: 0.156 }));
  const ben = person('b', 'Ben', body(1740, { inseam: 0.4791, hipHeight: 0.508, shoulderWidth: 0.22, hipWidth: 0.21, footLength: 0.15 }));

  it('Deutsch: größter und kleinster Wert je Messgröße mit exakten Zahlen', () => {
    const s = proportionViews([kai, ben]).map((v) => norm(proportionSentence(v, 'de', fmt('de'))));
    expect(s).toEqual([
      'Kai hat im Verhältnis zur Größe die längsten Beine (Innenbein 49,1 %), Ben die kürzesten (47,9 %).',
      'Kai hat im Verhältnis zur Größe die höchste Hüfte (Hüfthöhe 52,0 %), Ben die niedrigste (50,8 %).',
      'Kai hat im Verhältnis zur Größe die breitesten Schultern (Schulterbreite 24,1 %), Ben die schmalsten (22,0 %).',
      'Ben hat im Verhältnis zur Größe die breiteste Hüfte (Hüftbreite 21,0 %), Kai die schmalste (19,5 %).',
      'Kai hat im Verhältnis zur Größe die längsten Füße (Fußlänge 15,6 %), Ben die kürzesten (15,0 %).',
    ]);
  });

  it('Englisch und Französisch', () => {
    const v = proportionViews([kai, ben])[0]!;
    expect(norm(proportionSentence(v, 'en', fmt('en')))).toBe('Kai has the longest legs relative to height (inside leg 49.1%), Ben the shortest (47.9%).');
    expect(norm(proportionSentence(v, 'fr', fmt('fr')))).toBe('Kai a, par rapport à la taille, les jambes les plus longues (entrejambe 49,1 %), Ben les plus courtes (47,9 %).');
  });

  it('eine Person: nur der Wert; Modellwerte mit „≈“', () => {
    const solo = person('k', 'Kai', body(1860, { inseam: 0.4913 }), { ...ALL_ENTERED, inseam: false });
    const v = proportionViews([solo])[0]!;
    expect(v.values[0]!.model).toBe(true);
    expect(norm(proportionSentence(v, 'de', fmt('de')))).toBe('Kai: Innenbein ≈ 49,1 % der Körpergröße.');
    const pair = proportionViews([solo, ben])[0]!;
    expect(norm(proportionSentence(pair, 'de', fmt('de')))).toBe('Kai hat im Verhältnis zur Größe die längsten Beine (Innenbein ≈ 49,1 %), Ben die kürzesten (47,9 %).');
  });

  it('keine wertenden Wörter in den Texten', () => {
    const forbidden = /(^|[^\p{L}])(besser|beste|schlechter|normal|durchschnitt|ideal|perfekt|zu klein|zu groß|better|best|worse|average|ideal|perfect|meilleur|pire|normal|idéal|parfait)/iu;
    for (const l of ['de', 'en', 'fr'] as const) {
      for (const v of proportionViews([kai, ben, person('l', 'Lu', body(1800))])) expect(proportionSentence(v, l, fmt(l))).not.toMatch(forbidden);
    }
  });

  it('Texte haben in allen Sprachen denselben Aufbau', () => {
    const shape = (o: unknown): unknown =>
      Array.isArray(o) ? o.length : typeof o === 'object' && o ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, shape(v)])) : typeof o;
    expect(shape(PROPORTION_TEXTS.en)).toEqual(shape(PROPORTION_TEXTS.de));
    expect(shape(PROPORTION_TEXTS.fr)).toEqual(shape(PROPORTION_TEXTS.de));
  });
});

describe('Einordnung der Körpergröße (Liste)', () => {
  const pct = (locale: Locale) => (n: number, d: number) => formatPercent(n / 100, d, LOCALE_TAG[locale]);

  it('Richtung, Gruppe und Altersbereich in allen Sprachen', () => {
    const kai = heightPlacement('male', 1860)!;
    expect(norm(placementText(kai, '186,0 cm', 'de', pct('de'))!)).toBe('186,0 cm – größer als etwa 80 % der Männer in Deutschland (18–59 Jahre)');
    expect(norm(placementText(kai, '186.0 cm', 'en', pct('en'))!)).toBe('186.0 cm – taller than about 80% of men in Germany (aged 18–59)');
    expect(norm(placementText(kai, '186,0 cm', 'fr', pct('fr'))!)).toBe('186,0 cm – plus grand qu’environ 80 % des hommes en Allemagne (18–59 ans)');
    const anna = heightPlacement('female', 1565)!;
    expect(norm(placementText(anna, '156,5 cm', 'de', pct('de'))!)).toBe('156,5 cm – kleiner als etwa 95 % der Frauen in Deutschland (18–59 Jahre)');
    expect(norm(placementText(anna, '156,5 cm', 'fr', pct('fr'))!)).toBe('156,5 cm – plus petite qu’environ 95 % des femmes en Allemagne (18–59 ans)');
    const tall = heightPlacement('male', 2150, { ageYears: 80 })!;
    expect(norm(placementText(tall, '215,0 cm', 'de', pct('de'))!)).toBe('215,0 cm – größer als über 99,9 % der Männer in Deutschland (ab 75 Jahre)');
  });
});
