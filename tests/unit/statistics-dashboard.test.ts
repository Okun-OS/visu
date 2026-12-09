import { describe, expect, it } from 'vitest';
import { defaultContent, PRESETS } from '@/domain/measurement/defaults';
import type { ProfileContent } from '@/domain/measurement/schema';
import { BODY_STATS } from '@/domain/statistics/anthropometry';
import {
  approxEuShoeSize,
  bodyReading,
  BODY_METRICS,
  chartDomain,
  dashboardPersons,
  densityPoints,
  DRAFT_ID,
  empiricalReference,
  fractionBelow,
  fractionPhrase,
  fromDisplay,
  heightLengthPoints,
  histogramBars,
  layoutLabels,
  metricById,
  metricView,
  niceTicks,
  normalReference,
  PENIS_METRICS,
  penisReading,
  quantityOf,
  ranking,
  referenceDataset,
  toDisplay,
  type DashboardPerson,
  type PenisMetricDef,
} from '@/domain/statistics/dashboard';
import { datasetById } from '@/domain/statistics/datasets';

const penis = (id: string) => PENIS_METRICS.find((m) => m.id === id) as PenisMetricDef;
const body = (id: string) => BODY_METRICS.find((m) => m.id === id)!;
const person = (content: ProfileContent, name = 'Kai', id = 'p1'): DashboardPerson => ({ id, name, isDraft: false, content });
const veale = () => PRESETS.find((p) => p.id === 'ref-veale-erect')!.apply(defaultContent());

describe('Dashboard: Personenliste', () => {
  it('Entwurf zuerst, Ersatzname ohne Alias, geladenes Profil nicht doppelt', () => {
    const c = defaultContent();
    const saved = [
      { id: 'a', alias: 'Anton', content: c },
      { id: 'b', alias: 'Ben', content: c },
    ];
    const list = dashboardPersons({ alias: '  ', content: c, profileId: 'b' }, saved, 'Du');
    expect(list.map((p) => [p.id, p.name, p.isDraft])).toEqual([
      [DRAFT_ID, 'Du', true],
      ['a', 'Anton', false],
    ]);
    expect(dashboardPersons({ alias: 'Kai', content: c, profileId: null }, saved, 'Du').map((p) => p.name)).toEqual(['Kai', 'Anton', 'Ben']);
  });
});

describe('Dashboard: Penis-Kennzahlen', () => {
  it('Referenzvorlage Veale erigiert liegt beim Median (50 %)', () => {
    const m = penis('erectLength');
    const r = penisReading(person(veale()), m, referenceDataset(m, 'veale2015'))!;
    expect(r.value).toBe(131.2);
    expect(r.compatibility).toBe('compatible');
    expect(r.fractionBelow).toBeCloseTo(0.5, 6);
    expect(r.edge).toBe('none');
  });

  it('Herbenick nur für erigierte Maße; sonst gilt Veale', () => {
    expect(referenceDataset(penis('erectGirth'), 'herbenick2014').id).toBe('herbenick2014-erect-circumference');
    expect(referenceDataset(penis('flaccidLength'), 'herbenick2014').id).toBe('veale2015-flaccid-length');
    // Herbenick ist nur sekundär geprüft → höchstens eingeschränkt vergleichbar, Anteil trotzdem berechnet
    const m = penis('erectLength');
    const r = penisReading(person(veale()), m, referenceDataset(m, 'herbenick2014'))!;
    expect(r.compatibility).toBe('uncertain');
    expect(r.fractionBelow).not.toBeNull();
  });

  it('Anderer Zustand ohne eingegebene Maße → kein Wert (nichts abgeleitet)', () => {
    expect(penisReading(person(veale()), penis('flaccidLength'), referenceDataset(penis('flaccidLength'), 'veale2015'))).toBeNull();
  });

  it('Zweiter Zustand (otherState) wird für die passende Kennzahl verwendet', () => {
    const c = veale();
    c.measurements.otherState = { state: 'flaccid', lengthMm: 91.6, circumferenceMidMm: 93.1 };
    const fl = penisReading(person(c), penis('flaccidLength'), referenceDataset(penis('flaccidLength'), 'veale2015'))!;
    expect(fl.value).toBe(91.6);
    expect(fl.fractionBelow).toBeCloseTo(0.5, 6);
    const fg = penisReading(person(c), penis('flaccidGirth'), referenceDataset(penis('flaccidGirth'), 'veale2015'))!;
    expect(fg.value).toBe(93.1);
  });

  it('Nicht vergleichbares Protokoll → Wert ja, Anteil nein, mit Begründung', () => {
    const c = veale();
    c.measurementProtocol.lengthReference = 'skinSurface';
    const m = penis('erectLength');
    const r = penisReading(person(c), m, referenceDataset(m, 'veale2015'), 'en')!;
    expect(r.value).toBe(131.2);
    expect(r.compatibility).toBe('incompatible');
    expect(r.fractionBelow).toBeNull();
    expect(r.reasons.join(' ')).toMatch(/length reference/i);
  });

  it('Randbereich der Normalverteilung wird markiert', () => {
    const c = veale();
    c.measurements.lengthMm = 200;
    const m = penis('erectLength');
    expect(penisReading(person(c), m, referenceDataset(m, 'veale2015'))!.edge).toBe('tail');
  });
});

describe('Dashboard: Körpermaße (ANSUR II, empirisch)', () => {
  it('Werte aus den Körperparametern, Anteil empirisch', () => {
    const c = defaultContent();
    c.bodyParameters = { heightMm: BODY_STATS.stature.percentiles[50]!, weightKg: 85.5, legLengthMm: 846, hipHeightMm: 901 };
    const p = person(c);
    expect(bodyReading(p, body('stature'))!.fractionBelow).toBeCloseTo(0.5, 2);
    expect(bodyReading(p, body('weight'))!.value).toBe(85.5);
    expect(bodyReading(p, body('inseam'))!.value).toBe(846);
    expect(bodyReading(p, body('hipHeight'))!.value).toBe(901);
    expect(bodyReading(p, body('footLength'))).toBeNull();
  });

  it('Fußlänge: gemessen vor Schuhgröße; aus Schuhgröße als Näherung markiert', () => {
    const c = defaultContent();
    c.bodyParameters = { shoeSize: { system: 'eu', size: 43 } };
    const r = bodyReading(person(c), body('footLength'))!;
    expect(r.approximate).toBe(true);
    expect(r.shoeSize).toEqual({ system: 'eu', size: 43 });
    expect(r.value).toBeCloseTo(43 * (20 / 3) - 15, 6);
    c.bodyParameters.footLengthMm = 270;
    const m = bodyReading(person(c), body('footLength'))!;
    expect(m).toMatchObject({ value: 270, approximate: false });
    expect(m.shoeSize).toBeUndefined();
  });

  it('Werte außerhalb des beobachteten Bereichs → 0 bzw. 1 und als „außerhalb“ markiert', () => {
    const c = defaultContent();
    c.bodyParameters = { heightMm: 2100 };
    const r = bodyReading(person(c), body('stature'))!;
    expect(r.fractionBelow).toBe(1);
    expect(r.edge).toBe('outside');
  });

  it('Ungefähre EU-Schuhgröße für den ANSUR-Mittelwert', () => {
    expect(approxEuShoeSize(BODY_STATS.footLength.mean)).toBe(43);
  });
});

describe('Dashboard: Ansicht, Rangfolge, Streudiagramm', () => {
  it('metricView sammelt nur Personen mit Wert, in Listenreihenfolge', () => {
    const a = veale();
    a.bodyParameters.heightMm = 1800;
    const b = defaultContent();
    b.measurements.lengthMm = 150;
    const persons = [person(a, 'A', 'a'), person(b, 'B', 'b')];
    const v = metricView(metricById('erectLength'), persons, 'veale2015');
    expect(v.dataset?.id).toBe('veale2015-erect-length');
    expect(v.dist).toMatchObject({ kind: 'normal', mean: 131.2, sd: 16.6, n: 692 });
    expect(v.readings.map((r) => r.personId)).toEqual(['a', 'b']);
    expect(ranking(v.readings).map((r) => r.name)).toEqual(['B', 'A']);
    const s = metricView(metricById('stature'), persons, 'veale2015');
    expect(s.dist.kind).toBe('empirical');
    expect(s.readings.map((r) => r.personId)).toEqual(['a']);
  });

  it('Streudiagramm nur mit Körpergröße und Länge im gewählten Zustand', () => {
    const a = veale();
    a.bodyParameters.heightMm = 1800;
    const b = veale();
    const { points, missing } = heightLengthPoints([person(a, 'A', 'a'), person(b, 'B', 'b')], 'erect');
    expect(points).toEqual([{ personId: 'a', name: 'A', isDraft: false, heightMm: 1800, lengthMm: 131.2 }]);
    expect(missing).toBe(1);
    expect(heightLengthPoints([person(a, 'A', 'a')], 'flaccid').points).toHaveLength(0);
  });

  it('Größenart und Einheiten-Umrechnung', () => {
    expect(quantityOf(metricById('weight'))).toBe('mass');
    expect(quantityOf(metricById('erectGirth'))).toBe('length');
    expect(toDisplay(1755, 'length', 'metric')).toBeCloseTo(175.5, 9);
    expect(toDisplay(254, 'length', 'imperial')).toBeCloseTo(10, 9);
    expect(toDisplay(100, 'mass', 'imperial')).toBeCloseTo(220.462, 2);
    expect(fromDisplay(toDisplay(83.2, 'mass', 'imperial'), 'mass', 'imperial')).toBeCloseTo(83.2, 9);
    expect(fromDisplay(17.5, 'length', 'metric')).toBeCloseTo(175, 9);
  });
});

describe('Dashboard: Darstellungshilfen', () => {
  it('Anteil ohne Scheingenauigkeit', () => {
    expect(fractionPhrase(0.5)).toEqual({ qualifier: 'about', percent: '50 %' });
    expect(fractionPhrase(0.977, 'en')).toEqual({ qualifier: 'about', percent: '98%' });
    expect(fractionPhrase(0.995)).toEqual({ qualifier: 'about', percent: '99,5 %' });
    expect(fractionPhrase(0.0004)).toEqual({ qualifier: 'lessThan', percent: '0,1 %' });
    expect(fractionPhrase(1)).toEqual({ qualifier: 'moreThan', percent: '99,9 %' });
  });

  it('Anteil darunter: normal bzw. empirisch', () => {
    const d = datasetById('veale2015-erect-length')!;
    expect(fractionBelow(normalReference(d), 131.2)).toBeCloseTo(0.5, 6);
    expect(fractionBelow(empiricalReference(BODY_STATS.stature), BODY_STATS.stature.percentiles[90]!)).toBeCloseTo(0.9, 2);
  });

  it('Wertebereich schließt Personenwerte ein, Dichte hat ihr Maximum am Mittelwert', () => {
    const d = normalReference(datasetById('veale2015-erect-length')!);
    const [lo, hi] = chartDomain(d, [260]);
    expect(lo).toBeLessThan(131.2 - 3 * 16.6);
    expect(hi).toBeGreaterThan(260);
    const pts = densityPoints(131.2, 16.6, 80, 182.4, 2);
    expect(pts[1]![0]).toBeCloseTo(131.2, 9);
    expect(pts[1]![1]).toBeGreaterThan(pts[0]![1]);
    const [elo, ehi] = chartDomain(empiricalReference(BODY_STATS.stature), []);
    expect(elo).toBeLessThan(1480);
    expect(ehi).toBeGreaterThan(1480 + 20 * 26);
  });

  it('Histogramm-Balken: lückenlose Klassen, Anteile summieren sich zu 1', () => {
    const bars = histogramBars(BODY_STATS.weight.histogram);
    expect(bars).toHaveLength(BODY_STATS.weight.histogram.counts.length);
    expect(bars[1]!.from).toBe(bars[0]!.to);
    expect(bars.reduce((a, b) => a + b.share, 0)).toBeCloseTo(1, 9);
  });

  it('Achsenteilung mit runden Schritten', () => {
    expect(niceTicks(8, 18.4, 6)).toEqual([8, 10, 12, 14, 16, 18]);
    expect(niceTicks(8, 18.4, 5)).toEqual([10, 12.5, 15, 17.5]);
    expect(niceTicks(5, 5)).toEqual([]);
  });

  it('Beschriftungen überlappen nicht; Priorität zuerst, am Rand eingepasst, Überzählige ohne Zeile', () => {
    const placed = layoutLabels(
      [
        { key: 'a', x: 112, width: 60, priority: 1 },
        { key: 'sel', x: 110, width: 60, priority: 0 },
        { key: 'edge', x: 2, width: 40, priority: 1 },
        { key: 'far', x: 250, width: 40, priority: 1 },
      ],
      { rows: 2, minX: 0, maxX: 300 },
    );
    const by = Object.fromEntries(placed.map((p) => [p.key, p]));
    expect(by.sel).toMatchObject({ row: 0, left: 80 });
    // a fände in Zeile 1 nur Plätze über der Führungslinie der ausgewählten Person → keine Beschriftung
    expect(by.a!.row).toBeNull();
    expect(by.edge).toMatchObject({ row: 0, left: 0 });
    expect(by.far).toMatchObject({ row: 0, left: 230 });
    expect(placed.map((p) => p.key)).toEqual(['a', 'sel', 'edge', 'far']);
  });

  it('Führungslinien: tiefere Beschriftungen weichen seitlich aus, nie über eine Linie', () => {
    const placed = layoutLabels(
      [
        { key: 'p', x: 50, width: 40, priority: 0 },
        { key: 'q', x: 200, width: 40, priority: 1 },
        { key: 's', x: 110, width: 80, priority: 2 },
        { key: 't', x: 120, width: 20, priority: 3 },
      ],
      { rows: 3, minX: 0, maxX: 300 },
    );
    // t kann nicht in Zeile 0/1 (eigene Linie liefe durch s); in Zeile 2 linksbündig neben der Linie von s
    expect(placed.map((p) => [p.row, p.left])).toEqual([
      [0, 30],
      [0, 180],
      [1, 70],
      [2, 116],
    ]);
  });
});
