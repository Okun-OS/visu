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
import { placementSource } from '@/domain/statistics/population';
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

  it('nennt Länge, Umfang und Volumen im gezeigten Zustand – zuerst die Zahlen, danach der Alltagsvergleich', () => {
    const lines = run([person('k', 'Kai', { penis: erect(185, 124, 226_000) })]);
    expect(texts(lines, 'penis:')).toEqual(['Kai, erigiert: 18,5 cm lang, 12,4 cm Umfang, 226 ml Volumen.']);
    expect(texts(lines, 'penis-object:')[0]).toMatch(/^Alltagsvergleich bei Kai \(erigiert\) – (Länge|Dicke|Volumen): /);
    expect(lines.findIndex((l) => l.id === 'penis:k')).toBeLessThan(lines.findIndex((l) => l.id === 'penis-object:k'));
    for (const seed of SEEDS) {
      const [p] = texts(run([person('k', 'Kai', { penis: erect(185, 124, 226_000) })], { tone: 'playful', seed }), 'penis:');
      expect(p).toMatch(/Kai.*erigiert.*: 18,5 cm lang, 12,4 cm Umfang, 226 ml Volumen\.$/);
    }
  });

  it('Alltagsvergleich mit echten Maßen', () => {
    const one = (mm: number) => texts(run([person('k', 'Kai', { penis: erect(mm) })]), 'penis-object:')[0];
    expect(one(185)).toBe('Alltagsvergleich bei Kai (erigiert) – Länge: etwas kürzer als ein 20-cm-Lineal.');
    expect(one(156)).toBe('Alltagsvergleich bei Kai (erigiert) – Länge: etwa so lang wie ein Dollarschein (15,6 cm).');
    expect(one(86)).toBe('Alltagsvergleich bei Kai (erigiert) – Länge: etwa so lang wie eine Bankkarte (8,6 cm).');
    // Volumen: 371 ml liegt 41 ml über einer 330-ml-Dose
    const vol = SEEDS.map((seed) => texts(run([person('k', 'Kai', { penis: erect(185, null, 371_000) })], { seed }), 'penis-object:')[0]!).find((t) => t.includes('Volumen:'));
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

// ------------------------------------------------------------------------------ Penis: direkte Aussagen --

type PenisIn = NonNullable<CommentaryPerson['penis']>;
const pen = (state: PenisIn['state'], lengthMm: number, over: Partial<PenisIn> = {}): PenisIn => ({ state, lengthMm, girthMm: null, volumeMm3: null, ...over });
const one = (lines: CommentaryLine[], id: string) => {
  const l = lines.find((x) => x.id === id);
  return l ? norm(l.text) : undefined;
};

describe('Penis: paarweise direkt', () => {
  const ben = person('b', 'Ben', { penis: pen('erect', 164, { girthMm: 118, volumeMm3: 182_000 }) });
  const kai = person('k', 'Kai', { penis: pen('erect', 185, { girthMm: 124, volumeMm3: 226_000 }) });

  it('sachlich: Länge, Umfang und Volumen mit Richtung', () => {
    expect(one(run([ben, kai]), 'penis-pair:b:k')).toBe(
      'Bei Kai ist der Penis erigiert 2,1 cm länger als bei Ben (18,5 cm gegenüber 16,4 cm). Beim Umfang hat Kai 0,6 cm mehr. Beim Volumen hat Kai 44 ml mehr.',
    );
    const thickBen = person('b', 'Ben', { penis: pen('erect', 164, { girthMm: 130 }) });
    expect(one(run([thickBen, kai]), 'penis-pair:b:k')).toBe('Bei Kai ist der Penis erigiert 2,1 cm länger als bei Ben (18,5 cm gegenüber 16,4 cm). Beim Umfang hat Ben 0,6 cm mehr.');
  });

  it('verspielt: „den Längeren“ und „fehlen“ immer in der richtigen Richtung, mit Umfang', () => {
    const seen = new Set<string>();
    for (const persons of [[ben, kai], [kai, ben]]) {
      for (const seed of SEEDS) {
        const text = texts(run(persons, { tone: 'playful', seed }), 'penis-pair:')[0]!;
        expect(text).toContain('2,1 cm');
        expect(text).not.toMatch(/Ben hat erigiert den Längeren|Kai fehlen|[Bb]ei Ben ist der Penis (\S+ )?2,1 cm länger/);
        if (text.includes('den Längeren')) {
          expect(text).toBe('Kai hat erigiert den Längeren: 2,1 cm mehr (18,5 cm gegenüber 16,4 cm). Beim Umfang hat Kai 0,6 cm mehr.');
          seen.add('longer');
        }
        if (text.includes('fehlen')) {
          expect(text).toBe('Ben fehlen erigiert 2,1 cm bis zu Kai (16,4 cm gegenüber 18,5 cm). Beim Umfang hat Kai 0,6 cm mehr.');
          seen.add('missing');
        }
      }
    }
    expect([...seen].sort()).toEqual(['longer', 'missing']);
  });

  it('gleich lang, aber anderer Umfang: Gleichstand mit Umfangsunterschied', () => {
    const a = person('k', 'Kai', { penis: pen('erect', 185, { girthMm: 124 }) });
    const b = person('b', 'Ben', { penis: pen('erect', 185.4, { girthMm: 116 }) });
    expect(one(run([a, b]), 'penis-pair:k:b')).toBe('Bei Kai und Ben ist der Penis erigiert gleich lang (18,5 cm). Beim Umfang hat Kai 0,8 cm mehr.');
    for (const seed of SEEDS) {
      expect(one(run([a, b], { tone: 'playful', seed }), 'penis-pair:k:b')).toBe('Gleichstand bei der Länge (erigiert, 18,5 cm), aber Kai hat 0,8 cm mehr Umfang.');
    }
    const en = run([a, b], { tone: 'playful', locale: 'en' });
    expect(one(en, 'penis-pair:k:b')).toBe('Dead heat on length (erect, 18.5 cm), but Kai has 0.8 cm more girth.');
  });
});

describe('Penis: Reihenfolge in der Runde', () => {
  const e = (len: number, girthMm: number | null = null, volumeMm3: number | null = null) => pen('erect', len, { girthMm, volumeMm3 });

  it('längster und kürzester mit Werten und Spanne (sachlich, alle Sprachen)', () => {
    const persons = [person('b', 'Ben', { penis: e(106) }), person('k', 'Kai', { penis: e(185) }), person('l', 'Lu', { penis: e(164) })];
    const lines = run(persons);
    expect(one(lines, 'group-rank-length')).toBe('Länge (erigiert): am längsten Kai mit 18,5 cm, am kürzesten Ben mit 10,6 cm – 7,9 cm Unterschied.');
    const rank = lines.find((l) => l.id === 'group-rank-length')!;
    expect(rank.kind).toBe('group');
    expect(rank.note).toBeUndefined();
    expect(one(run(persons, { locale: 'en' }), 'group-rank-length')).toBe('Length (erect): longest Kai with 18.5 cm, shortest Ben with 10.6 cm – 7.9 cm difference.');
    expect(one(run(persons, { locale: 'fr' }), 'group-rank-length')).toBe(
      'Longueur (en érection) : le plus long, Kai avec 18,5 cm ; le plus court, Ben avec 10,6 cm – 7,9 cm d’écart.',
    );
    for (const seed of SEEDS) {
      const p = one(run(persons, { tone: 'playful', seed }), 'group-rank-length')!;
      expect(p).toContain('am längsten Kai mit 18,5 cm');
      expect(p).toContain('am kürzesten Ben mit 10,6 cm');
    }
  });

  it('Gleichstand: gleicher angezeigter Wert → „gleichauf“, alle gleich → eine Zeile ohne Reihenfolge', () => {
    const tie = [person('k', 'Kai', { penis: e(185) }), person('b', 'Ben', { penis: e(106) }), person('l', 'Lu', { penis: e(185.2) }), person('o', 'Olaf', { penis: e(105.8) })];
    expect(one(run(tie), 'group-rank-length')).toBe(
      'Länge (erigiert): am längsten Kai und Lu gleichauf mit je 18,5 cm, am kürzesten Ben und Olaf gleichauf mit je 10,6 cm – 7,9 cm Unterschied.',
    );
    expect(one(run(tie, { locale: 'en' }), 'group-rank-length')).toContain('longest Kai and Lu, tied at 18.5 cm');
    expect(one(run(tie, { locale: 'fr' }), 'group-rank-length')).toContain('le plus long, Kai et Lu ex æquo avec 18,5 cm');
    const same = [person('a', 'A', { penis: e(150) }), person('b', 'B', { penis: e(150.3) }), person('c', 'C', { penis: e(149.8) })];
    expect(one(run(same), 'group-rank-length')).toBe('Länge (erigiert): alle gleichauf mit je 15,0 cm.');
    expect(one(run(same, { tone: 'playful' }), 'group-rank-length')).toBe('Länge (erigiert): alle gleichauf mit je 15,0 cm.');
  });

  it('größter Umfang und größtes Volumen, nur mit mindestens drei bekannten Werten', () => {
    const persons = [person('k', 'Kai', { penis: e(185, 124, 226_000) }), person('b', 'Ben', { penis: e(164, 118, 182_000) }), person('l', 'Lu', { penis: e(170, 121, null) })];
    const lines = run(persons);
    expect(one(lines, 'group-rank-girth')).toBe('Größter Umfang (erigiert): Kai mit 12,4 cm – Spanne in der Runde: 0,6 cm.');
    expect(one(lines, 'group-rank-volume')).toBeUndefined();
    const four = [...persons, person('o', 'Olaf', { penis: e(150, 130, 200_000) })];
    const l4 = run(four);
    expect(one(l4, 'group-rank-girth')).toBe('Größter Umfang (erigiert): Olaf mit 13,0 cm – Spanne in der Runde: 1,2 cm.');
    expect(one(l4, 'group-rank-volume')).toBe('Größtes Volumen (erigiert; 3 von 4 Personen): Kai mit 226 ml – Spanne in der Runde: 44 ml.');
    expect(l4.find((l) => l.id === 'group-rank-volume')!.personIds.sort()).toEqual(['b', 'k', 'o']);
  });

  it('gemischte Zustände: nur im häufigsten Zustand, mit Zustand und Hinweis; unter drei keine Reihenfolge', () => {
    const mixed = [
      person('k', 'Kai', { penis: e(185) }),
      person('a', 'Anna', { penis: pen('flaccid', 60) }),
      person('b', 'Ben', { penis: e(106) }),
      person('y', 'Yann', { penis: pen('flaccid', 200) }),
      person('l', 'Lu', { penis: e(164) }),
    ];
    const lines = run(mixed);
    const rank = lines.find((l) => l.id === 'group-rank-length')!;
    expect(norm(rank.text)).toBe('Länge (erigiert; 3 von 5 Personen): am längsten Kai mit 18,5 cm, am kürzesten Ben mit 10,6 cm – 7,9 cm Unterschied.');
    expect(rank.note).toBe('Gereiht wird nur im Zustand erigiert; unterschiedliche Zustände werden nicht miteinander verglichen.');
    expect(rank.personIds.sort()).toEqual(['b', 'k', 'l']);
    for (const tone of TONES) {
      for (const seed of SEEDS) {
        const t = one(run(mixed, { tone, seed }), 'group-rank-length')!;
        expect(t).not.toMatch(/Anna|Yann|6,0 cm|20,0 cm/);
        expect(t).toContain('erigiert');
      }
    }
    // Häufigster Zustand ist schlaff
    const flaccid = [person('a', 'A', { penis: pen('flaccid', 90) }), person('b', 'B', { penis: pen('flaccid', 80) }), person('c', 'C', { penis: pen('flaccid', 100) }), person('d', 'D', { penis: e(150) })];
    expect(one(run(flaccid), 'group-rank-length')).toBe('Länge (schlaff; 3 von 4 Personen): am längsten C mit 10,0 cm, am kürzesten B mit 8,0 cm – 2,0 cm Unterschied.');
    // Gleich häufig: Zustand der Bezugsperson, sonst erigiert
    const even = [
      person('a', 'A', { penis: pen('flaccid', 90) }),
      person('b', 'B', { penis: pen('flaccid', 80) }),
      person('c', 'C', { penis: pen('flaccid', 100) }),
      person('d', 'D', { penis: e(150) }),
      person('e', 'E', { penis: e(160) }),
      person('f', 'F', { penis: e(170) }),
      person('n', 'N'),
    ];
    expect(one(run(even, { baselineId: 'b' }), 'group-rank-length')).toMatch(/^Länge \(schlaff; 3 von 6 Personen\)/);
    expect(one(run(even, { baselineId: 'n' }), 'group-rank-length')).toMatch(/^Länge \(erigiert; 3 von 6 Personen\)/);
    // Zwei und zwei: keine Reihenfolge
    const few = [person('a', 'A', { penis: e(150) }), person('b', 'B', { penis: e(160) }), person('c', 'C', { penis: pen('flaccid', 90) }), person('d', 'D', { penis: pen('flaccid', 80) })];
    expect(run(few).filter((l) => l.id.startsWith('group-rank-'))).toEqual([]);
  });
});

describe('Penis: Zuwachs schlaff → erigiert (Grower/Shower)', () => {
  const grow = (flaccid: number, erectLen: number, over: Partial<CommentaryPerson> = {}) =>
    person('b', 'Ben', { penis: pen('flaccid', flaccid, { other: { state: 'erect', lengthMm: erectLen, girthMm: null } }), ...over });

  it('sachlich: beide Längen und +x % (auch umgekehrt gespeichert), Umfang wenn bekannt', () => {
    expect(one(run([grow(92, 164)]), 'penis-growth:b')).toBe('Ben: schlaff 9,2 cm, erigiert 16,4 cm – plus 78 % (7,2 cm mehr).');
    const reversed = person('b', 'Ben', { penis: pen('erect', 164, { girthMm: 118, other: { state: 'flaccid', lengthMm: 92, girthMm: 98 } }) });
    expect(one(run([reversed]), 'penis-growth:b')).toBe('Ben: schlaff 9,2 cm, erigiert 16,4 cm – plus 78 % (7,2 cm mehr). Umfang: schlaff 9,8 cm, erigiert 11,8 cm (plus 20 %).');
    expect(one(run([grow(92, 164)], { locale: 'en' }), 'penis-growth:b')).toBe('Ben: 9.2 cm flaccid, 16.4 cm erect – plus 78% (7.2 cm more).');
    expect(one(run([grow(92, 164)], { locale: 'fr' }), 'penis-growth:b')).toBe('Ben : 9,2 cm au repos, 16,4 cm en érection – soit +78 % (7,2 cm de plus).');
    // Prozentzeichen mit geschütztem Leerzeichen (de, fr)
    expect(run([grow(92, 164)]).find((l) => l.id === 'penis-growth:b')!.text).toContain('78 %');
  });

  it('verspielt: Schwellen ab +60 % Grower, bis +25 % Shower, dazwischen nur die Zahl (am angezeigten Wert)', () => {
    const cases: [number, number, string, 'grower' | 'shower' | 'none'][] = [
      [100, 160, '60 %', 'grower'],
      [100, 159.6, '60 %', 'grower'],
      [100, 159, '59 %', 'none'],
      [92, 164, '78 %', 'grower'],
      [100, 143, '43 %', 'none'],
      [100, 126, '26 %', 'none'],
      [100, 125, '25 %', 'shower'],
      [100, 101, '1 %', 'shower'],
    ];
    for (const [f, er, pct, cls] of cases) {
      for (const locale of LOCALES) {
        for (const seed of SEEDS) {
          const t = one(run([grow(f, er)], { tone: 'playful', seed, locale }), 'penis-growth:b')!;
          expect(t, t).toContain(locale === 'en' ? pct.replace(' ', '') : pct);
          expect(/grower/i.test(t), t).toBe(cls === 'grower');
          expect(/shower/i.test(t), t).toBe(cls === 'shower');
        }
      }
    }
    for (const seed of SEEDS) expect(one(run([grow(92, 164)], { seed }), 'penis-growth:b')).not.toMatch(/grower|shower/i);
  });

  it('nur mit schlaff und erigiert, nur bei Zuwachs', () => {
    const stretched = person('b', 'Ben', { penis: pen('flaccid', 92, { other: { state: 'stretched', lengthMm: 140, girthMm: null } }) });
    expect(one(run([stretched]), 'penis-growth:b')).toBeUndefined();
    const sameState = person('b', 'Ben', { penis: pen('erect', 164, { other: { state: 'erect', lengthMm: 92, girthMm: null } }) });
    expect(one(run([sameState]), 'penis-growth:b')).toBeUndefined();
    expect(one(run([grow(120, 110)]), 'penis-growth:b')).toBeUndefined();
    expect(one(run([grow(92, Number.NaN)]), 'penis-growth:b')).toBeUndefined();
    expect(one(run([person('b', 'Ben', { penis: pen('flaccid', 92) })]), 'penis-growth:b')).toBeUndefined();
  });

  it('Reihenfolge wechselt: schlaff länger bei der einen, erigiert bei der anderen Person', () => {
    const kai = person('k', 'Kai', { penis: pen('erect', 185, { other: { state: 'flaccid', lengthMm: 81, girthMm: null } }) });
    const ben = person('b', 'Ben', { penis: pen('erect', 164, { other: { state: 'flaccid', lengthMm: 92, girthMm: null } }) });
    const flip = 'Die Reihenfolge dreht sich mit dem Zustand: Schlaff ist der Penis bei Ben länger (9,2 cm gegenüber 8,1 cm), erigiert bei Kai (18,5 cm gegenüber 16,4 cm).';
    expect(one(run([kai, ben]), 'penis-flip:k:b')).toBe(flip);
    // auch, wenn Ben gerade schlaff gezeigt wird, und mit Ben als Bezugsperson
    const benFlaccid = person('b', 'Ben', { penis: pen('flaccid', 92, { other: { state: 'erect', lengthMm: 164, girthMm: null } }) });
    expect(one(run([kai, benFlaccid]), 'penis-flip:k:b')).toBe(flip);
    expect(one(run([ben, kai]), 'penis-flip:b:k')).toBe(flip);
    expect(one(run([kai, ben], { locale: 'en' }), 'penis-flip:k:b')).toBe(
      'The order flips with the state: flaccid, Ben’s penis is longer (9.2 cm vs. 8.1 cm); erect, Kai’s is (18.5 cm vs. 16.4 cm).',
    );
    for (const seed of SEEDS) {
      const t = one(run([kai, ben], { tone: 'playful', seed }), 'penis-flip:k:b')!;
      expect(t).toMatch(/schlaff vorne Ben \(9,2 cm gegenüber 8,1 cm\), erigiert vorne Kai \(18,5 cm gegenüber 16,4 cm\)|Hängend hat Ben die Nase vorn \(9,2 cm gegenüber 8,1 cm\), erigiert Kai \(18,5 cm gegenüber 16,4 cm\)/);
    }
    // gleiche Reihenfolge, Gleichstand in einem Zustand oder nur eine Person mit beiden Zuständen: keine Zeile
    const benSameOrder = person('b', 'Ben', { penis: pen('erect', 164, { other: { state: 'flaccid', lengthMm: 75, girthMm: null } }) });
    const benTie = person('b', 'Ben', { penis: pen('erect', 164, { other: { state: 'flaccid', lengthMm: 81.5, girthMm: null } }) });
    const benOnlyErect = person('b', 'Ben', { penis: pen('erect', 164) });
    for (const b of [benSameOrder, benTie, benOnlyErect]) expect(run([kai, b]).find((l) => l.id.startsWith('penis-flip:'))).toBeUndefined();
  });
});

describe('Penis: Einordnung in eine Referenzstudie', () => {
  const SRC = 'Veale et al. 2015, klinisch gemessen';
  const placed = (fractionBelow: number, source = SRC) => person('k', 'Kai', { penis: pen('erect', 185, { placement: { fractionBelow, source } }) });

  it('Richtung und Rundung (ganze Prozent, ab 99 % eine Nachkommastelle, Extreme „über 99,9 %“)', () => {
    const cases: [number, string][] = [
      [0.89, 'länger als bei etwa 89 %'],
      [0.5, 'länger als bei etwa 50 %'],
      [0.3, 'kürzer als bei etwa 70 %'],
      [0.02, 'kürzer als bei etwa 98 %'],
      [0.993, 'länger als bei etwa 99,3 %'],
      [0.005, 'kürzer als bei etwa 99,5 %'],
      [0.999, 'länger als bei etwa 99,9 %'],
      [0.9995, 'länger als bei über 99,9 %'],
      [1, 'länger als bei über 99,9 %'],
      [0.0004, 'kürzer als bei über 99,9 %'],
      [0, 'kürzer als bei über 99,9 %'],
    ];
    for (const [f, cmp] of cases) {
      expect(one(run([placed(f)]), 'penis-placement:k')).toBe(`Kai, 18,5 cm erigiert: ${cmp} der Männer in der Referenzgruppe (${SRC}).`);
    }
    expect(run([placed(0.89)]).find((l) => l.id === 'penis-placement:k')!.text).toContain('89 %');
  });

  it('alle Sprachen und verspielt mit Zahl und Quelle', () => {
    expect(one(run([placed(0.89, 'Veale et al. 2015, clinically measured')], { locale: 'en' }), 'penis-placement:k')).toBe(
      'Kai, 18.5 cm erect: longer than about 89% of men in the reference group (Veale et al. 2015, clinically measured).',
    );
    expect(one(run([placed(0.0004, 'Veale et al. 2015, clinically measured')], { locale: 'en' }), 'penis-placement:k')).toBe(
      'Kai, 18.5 cm erect: shorter than over 99.9% of men in the reference group (Veale et al. 2015, clinically measured).',
    );
    expect(one(run([placed(0.89, 'Veale et al. 2015, mesure clinique')], { locale: 'fr' }), 'penis-placement:k')).toBe(
      'Kai, 18,5 cm en érection : un pénis plus long que celui d’environ 89 % des hommes du groupe de référence (Veale et al. 2015, mesure clinique).',
    );
    for (const seed of SEEDS) {
      const t = one(run([placed(0.3)], { tone: 'playful', seed }), 'penis-placement:k')!;
      expect(t).toContain('kürzer als bei etwa 70 % der Männer in der Referenzgruppe');
      expect(t).toContain('18,5 cm');
      expect(t).toContain(`(${SRC})`);
    }
  });

  it('ungültiger Anteil oder fehlende Quelle: keine Zeile; Reihenfolge der Penis-Zeilen', () => {
    for (const bad of [Number.NaN, -0.1, 1.2, Infinity]) expect(one(run([placed(bad)]), 'penis-placement:k')).toBeUndefined();
    expect(one(run([placed(0.5, '  ')]), 'penis-placement:k')).toBeUndefined();
    // Direkte Aussagen vor den Alltagsvergleichen
    const kai = person('k', 'Kai', { penis: pen('erect', 185, { girthMm: 124, other: { state: 'flaccid', lengthMm: 81, girthMm: null }, placement: { fractionBelow: 0.9, source: SRC } }) });
    const ben = person('b', 'Ben', { penis: pen('erect', 164, { girthMm: 118, other: { state: 'flaccid', lengthMm: 92, girthMm: null }, placement: { fractionBelow: 0.8, source: SRC } }) });
    for (const tone of TONES) {
      const order = run([kai, ben], { tone }).filter((l) => l.kind === 'penis').map((l) => l.id.split(':')[0]);
      expect(order).toEqual(['penis', 'penis', 'penis-pair', 'penis-placement', 'penis-placement', 'penis-growth', 'penis-growth', 'penis-flip', 'penis-object', 'penis-object']);
    }
  });
});

describe('Körpergröße: Einordnung in die Bevölkerung (Mikrozensus 2025)', () => {
  const SRC = 'Mikrozensus 2025, 18–59 Jahre, Selbstauskunft; Streuung angenommen';
  const placed = (fractionBelow: number, group: 'men' | 'women' = 'men', over: Partial<CommentaryPerson> = {}) =>
    person('k', 'Kai', { heightMm: 1860, heightPlacement: { fractionBelow, source: SRC, group }, ...over });

  it('sachlich: Größe, Richtung, Anteil, Gruppe und Quelle; Rundung und Ränder wie beim Penis', () => {
    expect(one(run([placed(0.85)]), 'height-placement:k')).toBe(`Kai ist mit 186,0 cm größer als etwa 85 % der Männer in Deutschland (${SRC}).`);
    const cases: [number, string][] = [
      [0.5, 'größer als etwa 50 %'],
      [0.3, 'kleiner als etwa 70 %'],
      [0.993, 'größer als etwa 99,3 %'],
      [0.9995, 'größer als über 99,9 %'],
      [0, 'kleiner als über 99,9 %'],
    ];
    for (const [f, cmp] of cases) expect(one(run([placed(f)]), 'height-placement:k')).toBe(`Kai ist mit 186,0 cm ${cmp} der Männer in Deutschland (${SRC}).`);
    expect(one(run([placed(0.95, 'women')]), 'height-placement:k')).toBe(`Kai ist mit 186,0 cm größer als etwa 95 % der Frauen in Deutschland (${SRC}).`);
    // Prozent mit geschütztem Leerzeichen
    expect(run([placed(0.85)]).find((l) => l.id === 'height-placement:k')!.text).toContain('85 %');
  });

  it('alle Sprachen (Französisch mit Angleichung an die Gruppe und Elision) und verspielt mit Zahl und Quelle', () => {
    const en = placementSource(18, 60).en;
    const fr = placementSource(18, 60).fr;
    expect(one(run([person('k', 'Kai', { heightMm: 1860, heightPlacement: { fractionBelow: 0.85, source: en, group: 'men' } })], { locale: 'en' }), 'height-placement:k')).toBe(
      'Kai, at 186.0 cm, is taller than about 85% of men in Germany (Mikrozensus 2025, aged 18–59, self-reported; spread assumed).',
    );
    const frLine = run([person('a', 'Anna', { heightMm: 1565, heightPlacement: { fractionBelow: 0.05, source: fr, group: 'women' } })], { locale: 'fr' }).find((l) => l.id === 'height-placement:a')!.text;
    expect(norm(frLine)).toBe('Anna, avec 156,5 cm, est plus petite qu’environ 95 % des femmes en Allemagne (Mikrozensus 2025, 18–59 ans, déclaratif ; dispersion supposée).');
    expect(frLine).not.toMatch(/ [:;!?]/);
    expect(norm(one(run([person('k', 'Kai', { heightMm: 2150, heightPlacement: { fractionBelow: 1, source: fr, group: 'men' } })], { locale: 'fr' }), 'height-placement:k')!)).toContain(
      'est plus grand que plus de 99,9 % des hommes en Allemagne',
    );
    for (const seed of SEEDS) {
      const t = one(run([placed(0.3)], { tone: 'playful', seed }), 'height-placement:k')!;
      expect(t).toContain('kleiner als etwa 70 % der Männer in Deutschland');
      expect(t).toContain('186,0 cm');
      expect(t).toContain(`(${SRC})`);
    }
  });

  it('ohne Körpergröße, mit angenommener Größe, ungültigem Anteil, ohne Quelle oder Gruppe: keine Zeile', () => {
    expect(one(run([placed(0.8, 'men', { heightMm: null })]), 'height-placement:k')).toBeUndefined();
    expect(one(run([placed(0.8, 'men', { heightAssumed: true })]), 'height-placement:k')).toBeUndefined();
    for (const bad of [Number.NaN, -0.1, 1.2, Infinity]) expect(one(run([placed(bad)]), 'height-placement:k')).toBeUndefined();
    expect(one(run([person('k', 'Kai', { heightMm: 1860, heightPlacement: { fractionBelow: 0.5, source: '  ', group: 'men' } })]), 'height-placement:k')).toBeUndefined();
    expect(
      one(run([person('k', 'Kai', { heightMm: 1860, heightPlacement: { fractionBelow: 0.5, source: SRC, group: 'kids' as unknown as 'men' } })]), 'height-placement:k'),
    ).toBeUndefined();
  });

  it('Reihenfolge: nach Körpergröße und „reicht bis“, vor dem Penis; ohne Angabe unverändert (abwärtskompatibel)', () => {
    const kai = person('k', 'Kai', { heightMm: 1860, levels: levels(1860), heightPlacement: { fractionBelow: 0.8, source: SRC, group: 'men' }, penis: pen('erect', 150) });
    const ben = person('b', 'Ben', { heightMm: 1740, levels: levels(1740), heightPlacement: { fractionBelow: 0.3, source: SRC, group: 'men' }, penis: pen('erect', 140) });
    const ids = run([kai, ben]).map((l) => l.id.split(':')[0]!);
    const firstPlacement = ids.indexOf('height-placement');
    const lastReach = Math.max(...ids.map((x, i) => (x.startsWith('reach') ? i : -1)));
    expect(lastReach).toBeGreaterThan(0);
    expect(lastReach).toBeLessThan(firstPlacement);
    expect(ids.lastIndexOf('height')).toBeLessThan(firstPlacement);
    expect(ids.indexOf('penis')).toBeGreaterThan(ids.lastIndexOf('height-placement'));
    expect(ids.filter((x) => x === 'height-placement')).toHaveLength(2);
    const plain = run([person('k', 'Kai', { heightMm: 1860, levels: levels(1860), penis: pen('erect', 150) }), person('b', 'Ben', { heightMm: 1740, levels: levels(1740), penis: pen('erect', 140) })]);
    expect(plain.some((l) => l.id.startsWith('height-placement'))).toBe(false);
    expect(run([kai, ben]).filter((l) => !l.id.startsWith('height-placement')).map((l) => l.id)).toEqual(plain.map((l) => l.id));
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
    person('k', 'Kai', {
      heightMm: 1862,
      penis: { state: 'erect', lengthMm: 185, girthMm: 124, volumeMm3: 226_000, other: { state: 'flaccid', lengthMm: 81, girthMm: 95 }, placement: { fractionBelow: 0.993, source: 'Veale et al. 2015' } },
      footLengthMm: 281,
      footSource: 'measured',
      levels: levels(1862),
    }),
    person('b', 'Ben', { heightMm: 1738, penis: { state: 'erect', lengthMm: 164, girthMm: 118, volumeMm3: 182_000 }, footLengthMm: 266, footSource: 'shoeSize', levels: levels(1738) }),
    person('a', 'Anna', {
      heightMm: 1700,
      heightAssumed: true,
      penis: { state: 'flaccid', lengthMm: 92, girthMm: 95, volumeMm3: 66_000, other: { state: 'erect', lengthMm: 150, girthMm: 120 }, placement: { fractionBelow: 0.62, source: 'Veale et al. 2015' } },
      footLengthMm: 262,
      footSource: 'model',
      levels: levels(1700),
    }),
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
    // direkte Penis-Sätze: weiterhin keine Größenurteile
    'bestückt', 'gut gebaut', 'kümmerlich', 'gigant', 'xxl', 'prachtexemplar', 'mittelmaß',
  ],
  en: [
    'better', 'best', 'worse', 'worst', 'impressive', 'disappointing', 'winner', 'loser', 'wins', 'loses', 'tiny', 'huge', 'puny', 'small', 'big', 'normal', 'abnormal', 'average',
    'percentile', 'percent', 'manly', 'masculin', 'viril', 'perform', 'attractive', 'sexy', 'health', 'unhealthy', 'shame', 'embarrass', 'monster', 'beast', 'inadequate', 'envy', 'proud',
    'pathetic', 'cute', 'mini(?!\\p{L})',
    'endowed', 'hung', 'giant', 'massive', 'measly', 'mediocre',
  ],
  fr: [
    'meilleur', 'mieux', 'pire', 'impressionn', 'décevant', 'gagnant', 'perdant', 'gagne', 'perd', 'minuscule', 'énorme', 'riquiqui', 'trop petit', 'trop grand', 'normal', 'anormal',
    'moyenne', 'percentile', 'centile', 'pourcent', 'viril', 'masculin', 'performan', 'attirant', 'séduisant', 'sexy', 'santé', 'honte', 'gênant', 'monstre', 'ridicule', 'mignon', 'fier',
    'jalou', 'mini(?!\\p{L})',
    'membré', 'bien monté', 'gigantesque', 'chétif', 'médiocre',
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
    // Eine Alternation je Sprache (gleiche Bedeutung wie je Wort ein Muster, aber deutlich schneller)
    const patterns = Object.fromEntries(LOCALES.map((l) => [l, new RegExp(`(^|[^\\p{L}])(${FORBIDDEN[l].join('|')})`, 'iu')])) as Record<Locale, RegExp>;
    const check = (locale: Locale, tone: CommentaryTone, text: string) => {
      const m = patterns[locale].exec(text);
      expect(m, `${locale}/${tone}: „${text}“ enthält „${m?.[2]}“`).toBeNull();
    };
    let count = 0;
    /** Neue direkte Zeilen kommen in den Zufallsdaten tatsächlich vor. */
    const kinds = new Set<string>();
    for (let i = 0; i < 250; i++) {
      const n = 1 + Math.floor(rnd() * 5);
      const persons = Array.from({ length: n }, (_, k) => {
        const h = rnd() < 0.1 ? null : between(1450, 2150);
        // gelegentlich fast gleiche Werte (Fotofinish, gleiche Größe)
        const len = rnd() < 0.2 ? 150 + rnd() * 2 : between(40, 260);
        // zweiter Zustand (gelegentlich gleicher Zustand oder kürzer) und Einordnung inkl. Extremen und ungültiger Werte
        const other = rnd() < 0.5 ? { state: states[Math.floor(rnd() * 3)]!, lengthMm: between(40, 260), girthMm: rnd() < 0.3 ? null : between(60, 180) } : undefined;
        const fr = rnd();
        const fraction = fr < 0.1 ? rnd() * 0.002 : fr < 0.2 ? 1 - rnd() * 0.002 : fr < 0.25 ? [Number.NaN, -0.2, 1.5][Math.floor(rnd() * 3)]! : rnd();
        const placement = rnd() < 0.5 ? { fractionBelow: fraction, source: 'Veale et al. 2015' } : undefined;
        // Einordnung der Körpergröße (Männer/Frauen, inkl. Extremen und ungültiger Werte)
        const hf = rnd();
        const heightFraction = hf < 0.1 ? rnd() * 0.002 : hf < 0.2 ? 1 - rnd() * 0.002 : hf < 0.25 ? [Number.NaN, -0.2, 1.5][Math.floor(rnd() * 3)]! : rnd();
        const heightPlacement = rnd() < 0.6 ? { fractionBelow: heightFraction, source: 'Mikrozensus 2025', group: rnd() < 0.7 ? ('men' as const) : ('women' as const) } : undefined;
        return person(`p${k}`, names[(i + k) % names.length]!, {
          ...(heightPlacement ? { heightPlacement } : {}),
          heightMm: h,
          heightAssumed: rnd() < 0.2,
          penis:
            rnd() < 0.1
              ? null
              : {
                  state: states[Math.floor(rnd() * 3)]!,
                  lengthMm: len,
                  girthMm: rnd() < 0.2 ? null : between(60, 180),
                  volumeMm3: rnd() < 0.2 ? null : between(15_000, 500_000),
                  ...(other ? { other } : {}),
                  ...(placement ? { placement } : {}),
                },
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
            kinds.add(l.id.split(':')[0]!);
            check(locale, tone, l.text);
            if (tone === 'playful') expect(l.text, l.text).toMatch(/\d/);
            expect(l.text).not.toMatch(/undefined|NaN|Infinity/);
            if (l.note) check(locale, tone, l.note);
          }
        }
      }
    }
    expect(count).toBeGreaterThan(2000);
    for (const k of ['height-placement', 'penis', 'penis-pair', 'penis-placement', 'penis-growth', 'penis-flip', 'penis-object', 'group-rank-length', 'group-rank-girth', 'group-rank-volume']) {
      expect(kinds, k).toContain(k);
    }
  }, 30_000);
});
