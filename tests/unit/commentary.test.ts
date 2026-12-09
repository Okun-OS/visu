/**
 * „Vergleich in Worten“: richtige Zahlen und Richtung, gleiche Größe, Zustandshinweis, Determinismus,
 * alle Sprachen, französische Typografie und ein Wächter gegen wertende Wörter im verspielten Ton.
 */
import { describe, expect, it } from 'vitest';
import {
  commentary,
  COMMENTARY_TEXTS,
  COMMENTARY_UI,
  reachOnLevels,
  type CommentaryInput,
  type CommentaryKind,
  type CommentaryLevel,
  type CommentaryLevelId,
  type CommentaryLine,
  type CommentaryPerson,
  type CommentaryTone,
} from '@/domain/comparison/commentary';
import { LOCALE_TAG, type Locale } from '@/domain/i18n/locale';
import { formatLength, formatVolume } from '@/domain/units';
import { reachOn } from '@/rendering/human/bodyLevels';

const LOCALES: Locale[] = ['de', 'en', 'fr'];
const TONES: CommentaryTone[] = ['neutral', 'playful'];

/** Geschützte Leerzeichen für Textvergleiche normalisieren. */
const norm = (s: string) => s.replace(/[  ]/g, ' ');

function run(persons: CommentaryPerson[], over: Partial<CommentaryInput> = {}): CommentaryLine[] {
  const locale = over.locale ?? 'de';
  const tag = LOCALE_TAG[locale];
  return commentary({
    persons,
    baselineId: persons[0]?.id ?? '',
    tone: 'neutral',
    locale,
    seed: 0,
    formatLength: (mm) => formatLength(mm, 'cm', { locale: tag }),
    formatVolume: (mm3) => formatVolume(mm3, 'metric', { locale: tag }),
    ...over,
  });
}

const texts = (lines: CommentaryLine[], prefix: string) => lines.filter((l) => l.id.startsWith(prefix)).map((l) => norm(l.text));

/** Plausible Messpunkte relativ zur Körpergröße (nur für Tests). */
function levels(h: number, baseFrac = 0.52): CommentaryLevel[] {
  const f: [CommentaryLevelId, number][] = [
    ['crown', 1],
    ['eyes', 0.936],
    ['noseTip', 0.905],
    ['chin', 0.868],
    ['shoulder', 0.82],
    ['nipples', 0.72],
    ['navel', 0.6],
    ['penisBase', baseFrac],
    ['crotch', 0.47],
    ['knee', 0.28],
  ];
  return f.map(([id, k]) => ({ id, y: h * k }));
}

function person(id: string, alias: string, over: Partial<CommentaryPerson> = {}): CommentaryPerson {
  return { id, alias, heightMm: null, heightAssumed: false, penis: null, footLengthMm: null, footSource: null, ...over };
}

const SEEDS = Array.from({ length: 25 }, (_, i) => i);

describe('Körpergröße', () => {
  const kai = person('k', 'Kai', { heightMm: 1800 });
  const ben = person('b', 'Ben', { heightMm: 1676 });

  it('nennt den richtigen Unterschied in der richtigen Richtung (alle Varianten, beide Tonlagen)', () => {
    for (const tone of TONES) {
      for (const seed of SEEDS) {
        for (const persons of [[kai, ben], [ben, kai]]) {
          const [line] = texts(run(persons, { tone, seed }), 'height:');
          expect(line).toContain('12,4 cm');
          expect(line).toMatch(/Kai ist 12,4 cm größer als Ben|Ben ist 12,4 cm kleiner als Kai|Kai überragt Ben um 12,4 cm/);
          expect(line).not.toMatch(/Ben ist 12,4 cm größer|Kai ist 12,4 cm kleiner|Ben überragt/);
        }
      }
    }
  });

  it('Englisch und Französisch: gleiche Richtung', () => {
    for (const seed of SEEDS) {
      const [en] = texts(run([kai, ben], { locale: 'en', seed }), 'height:');
      expect(en).toMatch(/Kai is 12\.4 cm taller than Ben|Ben is 12\.4 cm shorter than Kai|Kai stands 12\.4 cm taller than Ben/);
      const [fr] = texts(run([kai, ben], { locale: 'fr', seed }), 'height:');
      expect(fr).toMatch(/Kai mesure 12,4 cm de plus que Ben|Ben mesure 12,4 cm de moins que Kai|Kai dépasse Ben de 12,4 cm/);
    }
  });

  it('unter 5 mm: gleich groß, kein „größer als“', () => {
    const lines = run([kai, person('b', 'Ben', { heightMm: 1797 })]);
    const [line] = texts(lines, 'height:');
    expect(line).toBe('Kai und Ben sind praktisch gleich groß (0,3 cm Unterschied).');
    for (const seed of SEEDS) {
      const [p] = texts(run([kai, person('b', 'Ben', { heightMm: 1797 })], { tone: 'playful', seed }), 'height:');
      expect(p).toContain('0,3 cm');
      expect(p).not.toMatch(/größer als|kleiner als/);
    }
  });

  it('angenommene Körpergröße wird als Hinweis genannt', () => {
    const lines = run([kai, person('b', 'Ben', { heightMm: 1750, heightAssumed: true })]);
    expect(lines.find((l) => l.kind === 'height')!.note).toContain('Körpergröße bei Ben nicht angegeben');
  });

  it('ohne Körpergröße keine Größen- und Reichweitenzeilen', () => {
    const lines = run([person('k', 'Kai'), person('b', 'Ben', { heightMm: 1700 })]);
    expect(lines.filter((l) => l.kind === 'height' || l.kind === 'reach')).toEqual([]);
  });

  it('Gruppe ab drei Personen: Reihenfolge und Spannweite', () => {
    const lines = run([kai, ben, person('l', 'Lu', { heightMm: 1910 })]);
    expect(norm(lines.find((l) => l.id === 'group-height')!.text)).toBe('Der Größe nach: Lu, Kai und Ben. Zwischen Lu und Ben liegen 23,4 cm.');
  });
});

describe('„Reicht bis“', () => {
  it('entspricht reachOn aus dem Rendering (nächster Punkt und Abstand)', () => {
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 200; i++) {
      const h = 1500 + rnd() * 600;
      const lv = levels(h, 0.48 + rnd() * 0.08);
      const y = rnd() * h * 1.05;
      const mine = reachOnLevels(lv, y)!;
      const theirs = reachOn(lv, h, y);
      expect(mine.level).toBe(theirs.nearest);
      expect(mine.offsetMm).toBeCloseTo(theirs.offsetMm, 9);
    }
  });

  it('Scheitel der kleineren Person mit ehrlichem Abstand', () => {
    const lv: CommentaryLevel[] = [
      { id: 'crown', y: 1860 },
      { id: 'eyes', y: 1745 },
      { id: 'noseTip', y: 1690 },
      { id: 'chin', y: 1620 },
      { id: 'shoulder', y: 1530 },
    ];
    const kai = person('k', 'Kai', { heightMm: 1860, levels: lv });
    // genau auf Kinnhöhe (5 mm darüber)
    const at = texts(run([kai, person('b', 'Ben', { heightMm: 1625 })]), 'reach-crown:');
    expect(at[0]).toBe('Ben reicht bei Kai bis zum Kinn.');
    // 30 mm über dem Kinn → „knapp über“
    for (const seed of SEEDS) {
      const [near] = texts(run([kai, person('b', 'Ben', { heightMm: 1650 })], { seed }), 'reach-crown:');
      expect(near).toContain('3,0 cm');
      expect(near).toMatch(/knapp über (dem|das) Kinn/);
    }
    // 45 mm unter den Schultern? Nein: 1485 liegt 45 mm unter den Schultern (nächster Punkt)
    const [far] = texts(run([kai, person('b', 'Ben', { heightMm: 1485 })], { seed: 1 }), 'reach-crown:');
    expect(far).toMatch(/4,5 cm unter (den|die) Schultern/);
  });

  it('Penisansatz: Unterschied und Lage am anderen Körper', () => {
    const kai = person('k', 'Kai', { heightMm: 1860, levels: levels(1860, 0.52) });
    const ben = person('b', 'Ben', { heightMm: 1740, levels: levels(1740, 0.52) });
    const [line] = texts(run([kai, ben]), 'reach-base:');
    // 1860·0,52 − 1740·0,52 = 62,4 mm
    expect(line).toMatch(/^Der Penisansatz liegt bei Kai 6,2 cm höher als bei Ben – das wäre bei Ben .*Bauchnabel/);
  });
});

describe('Penis', () => {
  const erect = (lengthMm: number, girthMm: number | null = null, volumeMm3: number | null = null) => ({ state: 'erect' as const, lengthMm, girthMm, volumeMm3 });

  it('nennt Länge, Umfang und Volumen im gezeigten Zustand', () => {
    const [line] = texts(run([person('k', 'Kai', { penis: erect(185, 124, 226_000) })]), 'penis:');
    expect(line).toMatch(/^Kai, erigiert: 18,5 cm lang, 12,4 cm Umfang, 226 ml Volumen\. (Länge|Dicke|Volumen): /);
  });

  it('Alltagsvergleich mit echten Maßen', () => {
    const one = (mm: number) => texts(run([person('k', 'Kai', { penis: erect(mm) })]), 'penis:')[0];
    expect(one(185)).toBe('Kai, erigiert: 18,5 cm lang. Länge: etwas kürzer als ein 20-cm-Lineal.');
    expect(one(156)).toBe('Kai, erigiert: 15,6 cm lang. Länge: etwa so lang wie ein Dollarschein (15,6 cm).');
    expect(one(86)).toBe('Kai, erigiert: 8,6 cm lang. Länge: etwa so lang wie eine Bankkarte (8,6 cm).');
    // Volumen: 371 ml liegt 41 ml über einer 330-ml-Dose
    const vol = SEEDS.map((seed) => texts(run([person('k', 'Kai', { penis: erect(185, null, 371_000) })], { seed }), 'penis:')[0]!).find((t) => t.includes('Volumen:'));
    expect(vol).toContain('Volumen: 41 ml mehr als eine Getränkedose (330 ml).');
  });

  it('paarweiser Unterschied in richtiger Richtung, mit Umfang', () => {
    const lines = run([person('b', 'Ben', { penis: erect(164, 118) }), person('k', 'Kai', { penis: erect(185, 124) })]);
    expect(texts(lines, 'penis-pair:')[0]).toBe('Bei Kai ist der Penis erigiert 2,1 cm länger als bei Ben (18,5 cm gegenüber 16,4 cm). Beim Umfang hat Kai 0,6 cm mehr.');
    for (const seed of SEEDS) {
      const [p] = texts(run([person('b', 'Ben', { penis: erect(164) }), person('k', 'Kai', { penis: erect(185) })], { tone: 'playful', seed }), 'penis-pair:');
      expect(p).toContain('2,1 cm');
      expect(p).not.toMatch(/Bei Ben ist der Penis \S+ 2,1 cm länger/);
    }
  });

  it('unterschiedliche Zustände werden nicht als gleich verglichen', () => {
    for (const tone of TONES) {
      for (const seed of SEEDS) {
        const lines = run([person('k', 'Kai', { penis: erect(185) }), person('b', 'Ben', { penis: { state: 'flaccid', lengthMm: 92, girthMm: null, volumeMm3: null } })], { tone, seed });
        const [line] = texts(lines, 'penis-pair:');
        expect(line).toContain('erigiert');
        expect(line).toContain('schlaff');
        expect(line).toContain('18,5 cm');
        expect(line).toContain('9,2 cm');
        expect(line).not.toMatch(/länger als|kürzer als/);
        expect(line).toMatch(/kein direkter Längenvergleich|nicht direkt vergleichen|fairen Vergleich/);
      }
    }
    const en = run([person('k', 'Kai', { penis: erect(185) }), person('b', 'Ben', { penis: { state: 'stretched', lengthMm: 130, girthMm: null, volumeMm3: null } })], { locale: 'en' });
    expect(texts(en, 'penis-pair:')[0]).toBe('Kai is shown erect (18.5 cm), Ben stretched (13.0 cm) – different states, so no direct length comparison.');
  });

  it('Gruppe: Summe mit Zustand und Vergleich', () => {
    const lines = run([person('a', 'A', { penis: erect(150) }), person('b', 'B', { penis: erect(160) }), person('c', 'C', { penis: erect(170) })]);
    expect(norm(lines.find((l) => l.id === 'group-sum')!.text)).toBe('Zusammengerechnet (erigiert): 48,0 cm – so lang wie 1,6 Lineale à 30 cm.');
  });

  it('knappstes Paar nur ohne Bezugsperson und nur im gleichen Zustand', () => {
    const lines = run([person('a', 'A', { penis: erect(150) }), person('b', 'B', { penis: erect(170) }), person('c', 'C', { penis: erect(171) })]);
    expect(norm(lines.find((l) => l.id === 'group-closest')!.text)).toBe('Am nächsten beieinander (erigiert): B und C mit 0,1 cm Unterschied.');
    const withBase = run([person('a', 'A', { penis: erect(150) }), person('b', 'B', { penis: erect(151) }), person('c', 'C', { penis: erect(180) })]);
    expect(withBase.find((l) => l.id === 'group-closest')).toBeUndefined();
  });
});

describe('Füße', () => {
  it('Unterschied, EU-Größen und Hinweis auf Schuhgröße/Modell', () => {
    const lines = run([person('k', 'Kai', { footLengthMm: 280, footSource: 'measured' }), person('b', 'Ben', { footLengthMm: 260, footSource: 'shoeSize' })]);
    const feet = lines.find((l) => l.kind === 'feet')!;
    expect(norm(feet.text)).toBe('Bei Kai sind die Füße 2,0 cm länger als bei Ben – rechnerisch 3,0 EU-Schuhgrößen.');
    expect(feet.note).toBe('Fußlänge bei Ben aus der Schuhgröße genähert.');
    const model = run([person('k', 'Kai', { footLengthMm: 270, footSource: 'model' }), person('b', 'Ben', { footLengthMm: 271, footSource: 'model' })], { locale: 'en' });
    const f = model.find((l) => l.kind === 'feet')!;
    expect(norm(f.text)).toBe('Kai and Ben have practically the same foot length (0.1 cm difference).');
    expect(f.note).toBe('Foot length for Kai and Ben is a model assumption.');
  });
});

// ------------------------------------------------------------------ vollständige Eingaben, Wächter --

function rich(): CommentaryPerson[] {
  return [
    person('k', 'Kai', { heightMm: 1862, penis: { state: 'erect', lengthMm: 185, girthMm: 124, volumeMm3: 226_000 }, footLengthMm: 281, footSource: 'measured', levels: levels(1862) }),
    person('b', 'Ben', { heightMm: 1738, penis: { state: 'erect', lengthMm: 164, girthMm: 118, volumeMm3: 182_000 }, footLengthMm: 266, footSource: 'shoeSize', levels: levels(1738) }),
    person('a', 'Anna', { heightMm: 1700, heightAssumed: true, penis: { state: 'flaccid', lengthMm: 92, girthMm: 95, volumeMm3: 66_000 }, footLengthMm: 262, footSource: 'model', levels: levels(1700) }),
    person('l', 'Lu', { heightMm: 1866, penis: { state: 'erect', lengthMm: 186, girthMm: 121, volumeMm3: 215_000 }, footLengthMm: 280, footSource: 'measured', levels: levels(1866, 0.515) }),
  ];
}

describe('Determinismus und Sprachen', () => {
  it('gleicher Seed → gleiche Sätze; anderer Seed → andere Formulierungen, gleiche Zeilen', () => {
    const a = run(rich(), { tone: 'playful', seed: 3 });
    expect(run(rich(), { tone: 'playful', seed: 3 })).toEqual(a);
    const variants = new Set(SEEDS.map((seed) => run(rich(), { tone: 'playful', seed }).map((l) => l.text).join('\n')));
    expect(variants.size).toBeGreaterThan(10);
    for (const seed of SEEDS) expect(run(rich(), { tone: 'playful', seed }).map((l) => l.id)).toEqual(a.map((l) => l.id));
  });

  it.each(LOCALES)('%s: jede Art in beiden Tonlagen, ohne Lücken', (locale) => {
    for (const tone of TONES) {
      const lines = run(rich(), { locale, tone, seed: 1 });
      const kinds = new Set<CommentaryKind>(lines.map((l) => l.kind));
      expect([...kinds].sort()).toEqual(['feet', 'group', 'height', 'penis', 'reach']);
      for (const l of lines) {
        expect(l.text.trim().length).toBeGreaterThan(10);
        expect(l.text).not.toMatch(/undefined|NaN|null|\$\{|\s{2}/);
        expect(!!l.emoji).toBe(tone === 'playful');
      }
    }
  });

  it('Französisch: Elision und geschützte Leerzeichen vor : ; ! ?', () => {
    for (const tone of TONES) {
      for (const seed of SEEDS) {
        for (const l of run(rich(), { locale: 'fr', tone, seed })) {
          expect(l.text, l.text).not.toMatch(/ [:;!?]/);
          expect(l.text, l.text).not.toMatch(/(^|[^\p{L}])(de|que) Anna/u);
          for (const m of l.text.matchAll(/[;!?]/g)) expect(l.text[m.index! - 1]).toBe(' ');
          for (const m of l.text.matchAll(/:/g)) expect(l.text[m.index! - 1]).toBe(' ');
        }
      }
    }
    expect(run(rich(), { locale: 'fr' }).some((l) => l.text.includes('d’Anna') || l.text.includes('qu’Anna'))).toBe(true);
  });

  it('Texte und Beschriftungen haben in allen Sprachen denselben Aufbau', () => {
    const shape = (o: unknown): unknown =>
      Array.isArray(o) ? o.length : typeof o === 'object' && o ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, shape(v)])) : typeof o;
    expect(shape(COMMENTARY_TEXTS.en)).toEqual(shape(COMMENTARY_TEXTS.de));
    expect(shape(COMMENTARY_TEXTS.fr)).toEqual(shape(COMMENTARY_TEXTS.de));
    for (const l of LOCALES) for (const v of Object.values(COMMENTARY_UI[l])) expect((typeof v === 'function' ? v(3) : v).trim().length).toBeGreaterThan(1);
  });
});

/** Wertende oder unpassende Wörter (Wortanfang, ohne Groß-/Kleinschreibung; „mini“ nur als ganzes Wort bzw. „Mini-…“). */
const FORBIDDEN: Record<Locale, string[]> = {
  de: [
    'besser', 'beste', 'schlechter', 'beeindruck', 'enttäusch', 'gewinn', 'verlier', 'sieger', 'niederlage', 'winzig', 'riesig', 'mickrig', 'zu klein', 'zu groß', 'normal', 'abnormal',
    'durchschnitt', 'perzentil', 'prozent', 'männlich', 'potenz', 'potent', 'attraktiv', 'sexy', 'gesund', 'krank', 'peinlich', 'schäm', 'neid', 'monster', 'zwerg', 'würstchen', 'hengst',
    'stolz', 'leistung', 'versag', 'lächerlich', 'süß', 'mini(?!\\p{L})',
  ],
  en: [
    'better', 'best', 'worse', 'worst', 'impressive', 'disappointing', 'winner', 'loser', 'wins', 'loses', 'tiny', 'huge', 'puny', 'small', 'big', 'normal', 'abnormal', 'average',
    'percentile', 'percent', 'manly', 'masculin', 'viril', 'perform', 'attractive', 'sexy', 'health', 'unhealthy', 'shame', 'embarrass', 'monster', 'beast', 'inadequate', 'envy', 'proud',
    'pathetic', 'cute', 'mini(?!\\p{L})',
  ],
  fr: [
    'meilleur', 'mieux', 'pire', 'impressionn', 'décevant', 'gagnant', 'perdant', 'gagne', 'perd', 'minuscule', 'énorme', 'riquiqui', 'trop petit', 'trop grand', 'normal', 'anormal',
    'moyenne', 'percentile', 'centile', 'pourcent', 'viril', 'masculin', 'performan', 'attirant', 'séduisant', 'sexy', 'santé', 'honte', 'gênant', 'monstre', 'ridicule', 'mignon', 'fier',
    'jalou', 'mini(?!\\p{L})',
  ],
};

describe('Wächter: keine Wertung von Körpern', () => {
  it('zufällige Eingaben in allen Sprachen und Tonlagen: keine verbotenen Wörter, immer eine Zahl', () => {
    let s = 12345;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const between = (a: number, b: number) => a + rnd() * (b - a);
    const names = ['Kai', 'Ben', 'Anna', 'Lu', 'Olaf', 'Emil', 'Yann', 'Hugo'];
    const states = ['erect', 'flaccid', 'stretched'] as const;
    const sources = ['measured', 'shoeSize', 'model', null] as const;
    const patterns = Object.fromEntries(
      LOCALES.map((l) => [l, FORBIDDEN[l].map((w) => new RegExp(`(^|[^\\p{L}])${w}`, 'iu'))]),
    ) as Record<Locale, RegExp[]>;
    let count = 0;
    for (let i = 0; i < 250; i++) {
      const n = 1 + Math.floor(rnd() * 5);
      const persons = Array.from({ length: n }, (_, k) => {
        const h = rnd() < 0.1 ? null : between(1450, 2150);
        // gelegentlich fast gleiche Werte (Fotofinish, gleiche Größe)
        const len = rnd() < 0.2 ? 150 + rnd() * 2 : between(40, 260);
        return person(`p${k}`, names[(i + k) % names.length]!, {
          heightMm: h,
          heightAssumed: rnd() < 0.2,
          penis: rnd() < 0.1 ? null : { state: states[Math.floor(rnd() * 3)]!, lengthMm: len, girthMm: rnd() < 0.2 ? null : between(60, 180), volumeMm3: rnd() < 0.2 ? null : between(15_000, 500_000) },
          footLengthMm: rnd() < 0.2 ? null : between(220, 320),
          footSource: sources[Math.floor(rnd() * 4)]!,
          ...(h && rnd() < 0.8 ? { levels: levels(h, between(0.48, 0.56)) } : {}),
        });
      });
      for (const locale of LOCALES) {
        for (const tone of TONES) {
          const lines = run(persons, { locale, tone, seed: i, baselineId: persons[Math.floor(rnd() * n)]!.id });
          for (const l of lines) {
            count++;
            for (const re of patterns[locale]) expect(re.test(l.text), `${locale}/${tone}: „${l.text}“ enthält ${re}`).toBe(false);
            if (tone === 'playful') expect(l.text, l.text).toMatch(/\d/);
            expect(l.text).not.toMatch(/undefined|NaN|Infinity/);
          }
        }
      }
    }
    expect(count).toBeGreaterThan(2000);
  });
});
