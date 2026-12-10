/**
 * Proportionen im Ganzkörper-Vergleich: Körpermaße im Verhältnis zur Körpergröße (Innenbein, Hüfthöhe,
 * Schulterbreite, Hüftbreite, Fußlänge) je Person, Bezugswerte aus ANSUR II und je Messgröße ein sachlicher Satz
 * („Kai hat im Verhältnis zur Größe die längsten Beine (Innenbein 49,1 %), Ben die kürzesten (47,9 %).“), dazu die
 * Einordnung der Körpergröße in die Bevölkerung (Mikrozensus 2025, siehe `domain/statistics/population.ts`).
 *
 * - Werte kommen aus den **angepassten Körpern** (was zu sehen ist). Ohne eigene Angabe stammt ein Maß aus dem
 *   Körpermodell (Darstellungsannahme) – solche Werte werden mit „≈“ gekennzeichnet.
 * - Bezugswerte: mittlere Verhältnisse zur Körpergröße in ANSUR II (US-Armee 2012, gemessen; Männer n = 4 082,
 *   Frauen n = 1 986; selbst aus den Rohdaten berechnet, siehe docs/quellen.md).
 * - Gleichstand gilt bei gleichem angezeigtem Wert (0,1 Prozentpunkte). Keine Wertung: „die längsten Beine“
 *   beschreibt nur die Reihenfolge der Verhältnisse.
 *
 * Rein (ohne React/DOM); Zahlen formatiert der Aufrufer.
 */
import type { Locale } from '../i18n/locale';
import type { BodyParameters } from '../measurement/schema';
import { ageRangeLabel, placementShare, type HeightPlacement, type PopulationSex } from '../statistics/population';

export type ProportionMetricId = 'inseam' | 'hipHeight' | 'shoulderWidth' | 'hipWidth' | 'footLength';

export const PROPORTION_METRICS: readonly ProportionMetricId[] = ['inseam', 'hipHeight', 'shoulderWidth', 'hipWidth', 'footLength'];

/** Maße eines angepassten Körpers in mm (gleiche Felder wie `Achieved` in `rendering/human/humanModel.ts`). */
export interface BodyMeasuresMm {
  heightMm: number;
  legLengthMm: number;
  hipHeightMm: number;
  shoulderWidthMm: number;
  hipWidthMm: number;
  footLengthMm: number;
}

/** Mittlere Verhältnisse zur Körpergröße in ANSUR II (Männer n = 4 082, Frauen n = 1 986). */
export const ANSUR_PROPORTIONS: Record<PopulationSex, Record<ProportionMetricId, number>> = {
  male: { inseam: 0.4815, hipHeight: 0.5128, shoulderWidth: 0.2368, hipWidth: 0.197, footLength: 0.1544 },
  female: { inseam: 0.4802, hipHeight: 0.519, shoulderWidth: 0.2244, hipWidth: 0.2174, footLength: 0.1513 },
};

const FIELD: Record<ProportionMetricId, Exclude<keyof BodyMeasuresMm, 'heightMm'>> = {
  inseam: 'legLengthMm',
  hipHeight: 'hipHeightMm',
  shoulderWidth: 'shoulderWidthMm',
  hipWidth: 'hipWidthMm',
  footLength: 'footLengthMm',
};

/** Verhältnisse zur Körpergröße; null bei ungültiger Körpergröße. */
export function proportionRatios(b: BodyMeasuresMm): Record<ProportionMetricId, number> | null {
  if (!Number.isFinite(b.heightMm) || b.heightMm <= 0) return null;
  const out = {} as Record<ProportionMetricId, number>;
  for (const m of PROPORTION_METRICS) out[m] = b[FIELD[m]] / b.heightMm;
  return out;
}

/** Welche Maße die Person selbst angegeben hat (sonst: Wert des Körpermodells). Fuß auch über die Schuhgröße. */
export function enteredMetrics(b: BodyParameters): Record<ProportionMetricId, boolean> {
  return {
    inseam: b.legLengthMm !== undefined,
    hipHeight: b.hipHeightMm !== undefined,
    shoulderWidth: b.shoulderWidthMm !== undefined,
    hipWidth: b.hipWidthMm !== undefined,
    footLength: b.footLengthMm !== undefined || b.shoeSize !== undefined,
  };
}

export interface ProportionPerson {
  id: string;
  alias: string;
  sex: PopulationSex;
  body: BodyMeasuresMm;
  entered: Record<ProportionMetricId, boolean>;
}

export interface ProportionValue {
  id: string;
  alias: string;
  ratio: number;
  /** Auf 0,001 gerundet (= 0,1 Prozentpunkte, wie angezeigt) – Grundlage für Gleichstand. */
  shown: number;
  /** true = ohne eigene Angabe, Wert des Körpermodells. */
  model: boolean;
}

export interface ProportionView {
  metric: ProportionMetricId;
  /** In Reihenfolge der Eingabe. */
  values: ProportionValue[];
  /** Bezugswerte ANSUR II. */
  refs: Record<PopulationSex, number>;
  /** Skala (Verhältnis), ganze Prozentpunkte, mindestens 4 Prozentpunkte breit. */
  domain: [number, number];
  /** Größter und kleinster angezeigter Wert (mehrere = gleichauf); leer ohne Werte. */
  top: ProportionValue[];
  bottom: ProportionValue[];
  /** Alle (mindestens zwei) zeigen denselben Wert. */
  allSame: boolean;
}

const MIN_SPAN = 0.04;
const PAD = 0.006;

function domainFor(xs: readonly number[]): [number, number] {
  let lo = Math.floor((Math.min(...xs) - PAD) * 100) / 100;
  let hi = Math.ceil((Math.max(...xs) + PAD) * 100) / 100;
  const missing = MIN_SPAN - (hi - lo);
  if (missing > 1e-9) {
    const half = Math.ceil((missing / 2) * 100) / 100;
    lo -= half;
    hi += half;
  }
  return [Math.round(lo * 100) / 100, Math.round(hi * 100) / 100];
}

/** Ansicht je Messgröße: Werte, Bezugswerte, Skala und Extreme. Personen mit ungültiger Größe fehlen. */
export function proportionViews(persons: readonly ProportionPerson[]): ProportionView[] {
  const rows = persons.flatMap((p) => {
    const r = proportionRatios(p.body);
    return r ? [{ p, r }] : [];
  });
  return PROPORTION_METRICS.map((metric): ProportionView => {
    const values = rows
      .filter(({ r }) => Number.isFinite(r[metric]) && r[metric] > 0)
      .map(({ p, r }): ProportionValue => ({ id: p.id, alias: p.alias, ratio: r[metric], shown: Math.round(r[metric] * 1000) / 1000, model: !p.entered[metric] }));
    const refs = { male: ANSUR_PROPORTIONS.male[metric], female: ANSUR_PROPORTIONS.female[metric] };
    const max = values.length ? Math.max(...values.map((v) => v.shown)) : NaN;
    const min = values.length ? Math.min(...values.map((v) => v.shown)) : NaN;
    return {
      metric,
      values,
      refs,
      domain: domainFor([...values.map((v) => v.ratio), refs.male, refs.female]),
      top: values.filter((v) => v.shown === max),
      bottom: values.filter((v) => v.shown === min),
      allSame: values.length > 1 && max === min,
    };
  });
}

// ------------------------------------------------------------------------------------------- Texte --

interface MetricText {
  /** Kurzname im Satz („Innenbein“). */
  label: string;
  /** Überschrift („Innenbein / Körpergröße“). */
  title: string;
  /** Größter Wert („die längsten Beine“). */
  most: string;
  /** Kleinster Wert, verkürzt („die kürzesten“). */
  least: string;
}

export interface ProportionTexts {
  title: string;
  intro: string;
  metric: Record<ProportionMetricId, MetricText>;
  /** Satz für den größten Wert; `vals` bereits formatiert, mehrere Namen = gleichauf. */
  top: (names: string[], m: MetricText, val: string) => string;
  /** Anschluss für den kleinsten Wert (mit führendem Komma). */
  bottom: (names: string[], m: MetricText, val: string) => string;
  allSame: (m: MetricText, val: string) => string;
  single: (name: string, m: MetricText, val: string) => string;
  refMale: string;
  refFemale: string;
  /** Wert aus dem Körpermodell (Zeichen „≈“). */
  modelNote: string;
  refsNote: string;
  scale: (lo: string, hi: string) => string;
  tableToggle: string;
  tableCaption: string;
  person: string;
  /** Zeilen der Bezugswerte in der Tabelle. */
  refRowMale: string;
  refRowFemale: string;
  placementTitle: string;
  /** „186,0 cm – größer als etwa 85 % der Männer in Deutschland (18–59 Jahre)“. */
  placement: (h: string, above: boolean, over: boolean, pct: string, group: 'men' | 'women', ages: string) => string;
  placementNone: (names: string) => string;
  placementNote: string;
  /** Aufzählung von Namen („Kai, Ben und Lu“). */
  list: (names: string[]) => string;
  /** Trenner zwischen Name und Einordnung („: “, Französisch mit geschütztem Leerzeichen). */
  nameSep: string;
}

const deList = (n: string[]) => (n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} und ${n[n.length - 1]}`);
const enList = (n: string[]) => (n.length < 2 ? n.join('') : n.length === 2 ? `${n[0]} and ${n[1]}` : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`);
const frList = (n: string[]) => (n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} et ${n[n.length - 1]}`);
const NBSP = ' ';
const NNBSP = ' ';

const de: ProportionTexts = {
  title: 'Proportionen und Einordnung',
  intro: 'Körpermaße im Verhältnis zur Körpergröße, gemessen an den gezeigten Körpern. Striche: Mittelwerte in ANSUR II.',
  metric: {
    inseam: { label: 'Innenbein', title: 'Innenbeinlänge / Körpergröße', most: 'die längsten Beine', least: 'die kürzesten' },
    hipHeight: { label: 'Hüfthöhe', title: 'Hüfthöhe / Körpergröße', most: 'die höchste Hüfte', least: 'die niedrigste' },
    shoulderWidth: { label: 'Schulterbreite', title: 'Schulterbreite / Körpergröße', most: 'die breitesten Schultern', least: 'die schmalsten' },
    hipWidth: { label: 'Hüftbreite', title: 'Hüftbreite / Körpergröße', most: 'die breiteste Hüfte', least: 'die schmalste' },
    footLength: { label: 'Fußlänge', title: 'Fußlänge / Körpergröße', most: 'die längsten Füße', least: 'die kürzesten' },
  },
  top: (names, m, val) =>
    names.length === 1 ? `${names[0]} hat im Verhältnis zur Größe ${m.most} (${m.label} ${val})` : `${deList(names)} haben im Verhältnis zur Größe ${m.most} (${m.label} je ${val})`,
  bottom: (names, m, val) => (names.length === 1 ? `, ${names[0]} ${m.least} (${val})` : `, ${deList(names)} ${m.least} (je ${val})`),
  allSame: (m, val) => `${m.label}: bei allen ${val} der Körpergröße.`,
  single: (name, m, val) => `${name}: ${m.label} ${val} der Körpergröße.`,
  refMale: 'Mittelwert Männer (ANSUR II)',
  refFemale: 'Mittelwert Frauen (ANSUR II)',
  modelNote: '≈ ohne eigene Angabe: Wert des angepassten Körpermodells (Darstellungsannahme).',
  refsNote: 'ANSUR II: US-Armee 2012, gemessen; Männer n = 4 082, Frauen n = 1 986 (mittlere Verhältnisse, selbst aus den Rohdaten berechnet).',
  scale: (lo, hi) => `Skala ${lo} bis ${hi}`,
  tableToggle: 'Als Tabelle',
  tableCaption: 'Körpermaße im Verhältnis zur Körpergröße',
  person: 'Person',
  refRowMale: 'Mittelwert Männer, ANSUR II',
  refRowFemale: 'Mittelwert Frauen, ANSUR II',
  placementTitle: 'Einordnung der Körpergröße',
  placement: (h, above, over, pct, group, ages) =>
    `${h} – ${above ? 'größer' : 'kleiner'} als ${over ? 'über' : 'etwa'} ${pct} der ${group === 'men' ? 'Männer' : 'Frauen'} in Deutschland (${ages})`,
  placementNone: (names) => `Ohne angegebene Körpergröße keine Einordnung: ${names}.`,
  placementNote:
    'Mikrozensus 2025 (Statistisches Bundesamt, Erstergebnisse; Selbstauskunft): mittlere Körpergröße je Altersgruppe, ohne eigene Altersangabe 18–59 Jahre (Beispiel- und Referenzpersonen immer). Der Mikrozensus veröffentlicht keine Streuung – angenommen ist die Standardabweichung aus ANSUR II (Männer 6,86 cm, Frauen 6,42 cm) bei Normalverteilung.',
  list: deList,
  nameSep: ': ',
};

const en: ProportionTexts = {
  title: 'Proportions and context',
  intro: 'Body measurements relative to height, measured on the bodies shown. Ticks: means in ANSUR II.',
  metric: {
    inseam: { label: 'inside leg', title: 'Inside leg / height', most: 'the longest legs', least: 'the shortest' },
    hipHeight: { label: 'hip height', title: 'Hip height / height', most: 'the highest hips', least: 'the lowest' },
    shoulderWidth: { label: 'shoulder width', title: 'Shoulder width / height', most: 'the broadest shoulders', least: 'the narrowest' },
    hipWidth: { label: 'hip width', title: 'Hip width / height', most: 'the widest hips', least: 'the narrowest' },
    footLength: { label: 'foot length', title: 'Foot length / height', most: 'the longest feet', least: 'the shortest' },
  },
  top: (names, m, val) =>
    names.length === 1 ? `${names[0]} has ${m.most} relative to height (${m.label} ${val})` : `${enList(names)} have ${m.most} relative to height (${m.label} ${val} each)`,
  bottom: (names, m, val) => (names.length === 1 ? `, ${names[0]} ${m.least} (${val})` : `, ${enList(names)} ${m.least} (${val} each)`),
  allSame: (m, val) => `${m.label.charAt(0).toUpperCase()}${m.label.slice(1)}: ${val} of height for everyone.`,
  single: (name, m, val) => `${name}: ${m.label} ${val} of height.`,
  refMale: 'Mean, men (ANSUR II)',
  refFemale: 'Mean, women (ANSUR II)',
  modelNote: '≈ not entered: value of the fitted body model (display assumption).',
  refsNote: 'ANSUR II: US Army 2012, measured; men n = 4,082, women n = 1,986 (mean ratios, computed from the raw data).',
  scale: (lo, hi) => `Scale ${lo} to ${hi}`,
  tableToggle: 'As a table',
  tableCaption: 'Body measurements relative to height',
  person: 'Person',
  refRowMale: 'Mean, men, ANSUR II',
  refRowFemale: 'Mean, women, ANSUR II',
  placementTitle: 'Height in context',
  placement: (h, above, over, pct, group, ages) =>
    `${h} – ${above ? 'taller' : 'shorter'} than ${over ? 'over' : 'about'} ${pct} of ${group === 'men' ? 'men' : 'women'} in Germany (${ages})`,
  placementNone: (names) => `No height entered, so no placement: ${names}.`,
  placementNote:
    'Mikrozensus 2025 (Federal Statistical Office of Germany, first results; self-reported): mean height per age group, aged 18–59 without an age entry (always for example and reference persons). The Mikrozensus publishes no spread – the standard deviation from ANSUR II is assumed (men 6.86 cm, women 6.42 cm) with a normal distribution.',
  list: enList,
  nameSep: ': ',
};

const fr: ProportionTexts = {
  title: 'Proportions et repères',
  intro: `Mesures du corps rapportées à la taille, relevées sur les corps affichés. Traits${NBSP}: moyennes d’ANSUR II.`,
  metric: {
    inseam: { label: 'entrejambe', title: 'Entrejambe / taille', most: 'les jambes les plus longues', least: 'les plus courtes' },
    hipHeight: { label: 'hauteur de hanche', title: 'Hauteur de hanche / taille', most: 'les hanches les plus hautes', least: 'les plus basses' },
    shoulderWidth: { label: 'largeur d’épaules', title: 'Largeur d’épaules / taille', most: 'les épaules les plus larges', least: 'les plus étroites' },
    hipWidth: { label: 'largeur de hanches', title: 'Largeur de hanches / taille', most: 'les hanches les plus larges', least: 'les plus étroites' },
    footLength: { label: 'longueur de pied', title: 'Longueur de pied / taille', most: 'les pieds les plus longs', least: 'les plus courts' },
  },
  top: (names, m, val) =>
    names.length === 1
      ? `${names[0]} a, par rapport à la taille, ${m.most} (${m.label} ${val})`
      : `${frList(names)} ont, par rapport à la taille, ${m.most} (${m.label} ${val} dans chaque cas)`,
  bottom: (names, m, val) => (names.length === 1 ? `, ${names[0]} ${m.least} (${val})` : `, ${frList(names)} ${m.least} (${val} dans chaque cas)`),
  allSame: (m, val) => `${m.label.charAt(0).toUpperCase()}${m.label.slice(1)}${NBSP}: ${val} de la taille pour tout le monde.`,
  single: (name, m, val) => `${name}${NBSP}: ${m.label} ${val} de la taille.`,
  refMale: 'Moyenne hommes (ANSUR II)',
  refFemale: 'Moyenne femmes (ANSUR II)',
  modelNote: `≈ non saisi${NBSP}: valeur du modèle de corps ajusté (hypothèse de représentation).`,
  refsNote: `ANSUR II${NBSP}: armée américaine 2012, mesures${NNBSP}; hommes n = 4 082, femmes n = 1 986 (rapports moyens calculés à partir des données brutes).`,
  scale: (lo, hi) => `Échelle de ${lo} à ${hi}`,
  tableToggle: 'Sous forme de tableau',
  tableCaption: 'Mesures du corps rapportées à la taille',
  person: 'Personne',
  refRowMale: 'Moyenne hommes, ANSUR II',
  refRowFemale: 'Moyenne femmes, ANSUR II',
  placementTitle: 'La taille en perspective',
  placement: (h, above, over, pct, group, ages) => {
    const w = group === 'women';
    const adj = above ? (w ? 'grande' : 'grand') : w ? 'petite' : 'petit';
    return `${h} – plus ${adj} ${over ? 'que plus de' : 'qu’environ'} ${pct} des ${w ? 'femmes' : 'hommes'} en Allemagne (${ages})`;
  },
  placementNone: (names) => `Taille non saisie, donc pas de repère${NBSP}: ${names}.`,
  placementNote: `Mikrozensus 2025 (Office fédéral de la statistique, premiers résultats${NNBSP}; déclaratif)${NBSP}: taille moyenne par tranche d’âge, 18–59 ans sans âge saisi (toujours pour les personnes d’exemple et de référence). Le Mikrozensus ne publie pas de dispersion – on suppose l’écart type d’ANSUR II (hommes 6,86 cm, femmes 6,42 cm) avec une loi normale.`,
  list: frList,
  nameSep: `${NBSP}: `,
};

export const PROPORTION_TEXTS: Record<Locale, ProportionTexts> = { de, en, fr };

/** Wert mit Kennzeichnung „≈“ für Modellwerte. */
function valueText(v: ProportionValue, fmt: (ratio: number) => string): string {
  return `${v.model ? '≈ ' : ''}${fmt(v.ratio)}`;
}

/**
 * Sachlicher Satz zu einer Messgröße: bei einer Person der Wert, bei mehreren größter und kleinster Wert (Gleichstand
 * bei gleichem angezeigtem Wert), alle gleich → eine Zeile. `fmt` formatiert ein Verhältnis als Prozent. Ohne Werte leer.
 */
export function proportionSentence(view: ProportionView, locale: Locale, fmt: (ratio: number) => string): string {
  const t = PROPORTION_TEXTS[locale];
  const m = t.metric[view.metric];
  const first = view.values[0];
  if (!first) return '';
  if (view.values.length === 1) return t.single(first.alias, m, valueText(first, fmt));
  if (view.allSame) return t.allSame(m, fmt(first.ratio));
  const val = (vs: ProportionValue[]) => (vs.some((v) => v.model) && !vs.every((v) => v.model) ? fmt(vs[0]!.ratio) : valueText(vs[0]!, fmt));
  return `${t.top(view.top.map((v) => v.alias), m, val(view.top))}${t.bottom(view.bottom.map((v) => v.alias), m, val(view.bottom))}.`;
}

/**
 * Einordnung der Körpergröße für die Liste („186,0 cm – größer als etwa 85 % der Männer in Deutschland
 * (18–59 Jahre)“). `fmtPct` formatiert eine Prozentzahl mit Nachkommastellen; ungültig → null.
 */
export function placementText(p: HeightPlacement, height: string, locale: Locale, fmtPct: (percent: number, decimals: number) => string): string | null {
  const s = placementShare(p.fractionBelow);
  if (!s) return null;
  return PROPORTION_TEXTS[locale].placement(height, s.above, s.over, fmtPct(s.percent, s.decimals), p.group, ageRangeLabel(p.minAge, p.maxAge, locale));
}
