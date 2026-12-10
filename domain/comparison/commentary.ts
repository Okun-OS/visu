/**
 * „Vergleich in Worten“: kurze Sätze zum Vergleich mehrerer Personen (Körpergröße, „reicht bis“,
 * Penis im gezeigten Zustand, Füße, Gruppen-Fakten) – sachlich oder verspielt.
 *
 * Grundsätze:
 * - **Zahlen sind exakt** (aus den übergebenen Werten, formatiert vom Aufrufer); verspielte Sätze enthalten
 *   immer dieselben Zahlen wie sachliche.
 * - **Direkt, aber ohne Wertung von Körpern**: Beim Penis stehen die nackten Zahlen vorn (Maße je Person,
 *   Unterschied zur Bezugsperson, Reihenfolge in der Runde, Zuwachs schlaff → erigiert, Einordnung in eine
 *   Referenzstudie); Alltagsvergleiche folgen danach. Kein besser/schlechter, keine Sieger, keine Aussagen über
 *   Normalität, Leistung, Attraktivität, Männlichkeit oder Gesundheit, keine Witze auf Kosten kleinerer Maße.
 *   Bevölkerungsangaben nur als Einordnung in eine benannte Referenzstudie, die der Aufrufer bei kompatiblem
 *   Messprotokoll liefert (`CommentaryPenis.placement`), bzw. – für die Körpergröße – in eine Bevölkerungsgruppe
 *   (`CommentaryPerson.heightPlacement`, z. B. Mikrozensus 2025), immer mit Quelle. Der Humor gilt der Situation
 *   (Augenkontakt, Umarmung, Selfie, Schuhe tauschen, Maßband, Alltagsgegenstände).
 * - **Nur was die Daten tragen**: fehlende Werte → keine Zeile; Annahmen (Körpergröße, Schuhgröße,
 *   Modell) werden als Hinweis genannt; unterschiedliche Zustände werden nie als gleich verglichen.
 * - **Deterministisch**: Die Formulierung wird aus `seed` und den Kennungen gewählt (stabil über
 *   Renderdurchläufe; ein anderer Seed „würfelt neu“).
 * - Alle Texte in Deutsch (Quellsprache), Englisch und Französisch; deutsche Sätze vermeiden den
 *   Genitiv am Namen („bei Kai“, „von Ben“), damit jeder Alias passt. Französisch mit geschützten
 *   Leerzeichen vor : ; ! ? und Elision („d’Anna“, „qu’une“).
 *
 * Referenzmaße: Längen und Durchmesser aus `references.ts` (festgelegte Maße). Zusätzlich hier eine kleine,
 * dokumentierte Liste von Alltagsbehältern mit **Nennvolumen** und zwei Sporthöhen nach Regelwerk.
 *
 * Rein (ohne React/three/DOM); die Höhen-Logik („reicht bis“) entspricht `reachOn` aus
 * `rendering/human/bodyLevels.ts`, ist hier aber strukturell nachgebildet (Domänenschicht).
 */
import { LOCALE_TAG, type Locale } from '../i18n/locale';
import { formatNumber } from '../units';
import { REFERENCE_OBJECTS } from './references';

// ---------------------------------------------------------------------------------------------- Typen --

export type CommentaryTone = 'neutral' | 'playful';
export type CommentaryKind = 'height' | 'reach' | 'penis' | 'feet' | 'group';
export type CommentaryPenisState = 'erect' | 'flaccid' | 'stretched';
/** Messpunkte am angepassten Körper (gleiche Kennungen wie `BodyLevelId` in `rendering/human/bodyLevels.ts`). */
export type CommentaryLevelId = 'crown' | 'eyes' | 'noseTip' | 'chin' | 'shoulder' | 'nipples' | 'navel' | 'penisBase' | 'crotch' | 'knee';

export interface CommentaryLevel {
  id: CommentaryLevelId;
  /** Höhe über dem Boden in mm. */
  y: number;
}

export interface CommentaryPenis {
  /** Zustand, der gerade gezeigt wird. */
  state: CommentaryPenisState;
  lengthMm: number;
  /** Umfang (Schaftmitte) in mm; null, falls unbekannt. */
  girthMm: number | null;
  /** Volumen in mm³; null, falls unbekannt. */
  volumeMm3: number | null;
  /**
   * Optional: der andere gespeicherte Zustand derselben Person (z. B. schlaff, wenn erigiert gezeigt wird) –
   * für den Zuwachs schlaff → erigiert („Grower/Shower“) und den Reihenfolgewechsel im Paar. Gleicher Zustand
   * wie `state` oder ungültige Länge → ignoriert.
   */
  other?: CommentaryPenisOther;
  /**
   * Optional: Einordnung der gezeigten Länge (`lengthMm` im Zustand `state`) in eine Referenzstudie. Nur vom
   * Aufrufer zu setzen, wenn das Messprotokoll zur Studie passt; Werte außerhalb 0…1 oder ohne Quelle → keine Zeile.
   */
  placement?: CommentaryPlacement;
}

/** Zweiter gespeicherter Zustand einer Person (ohne Volumen). */
export interface CommentaryPenisOther {
  state: CommentaryPenisState;
  lengthMm: number;
  /** Umfang (Schaftmitte) in mm; null, falls unbekannt. */
  girthMm: number | null;
}

/** Einordnung in eine Referenzstudie. */
export interface CommentaryPlacement {
  /** Anteil der Referenzgruppe mit kürzerer Länge im selben Zustand (0…1). */
  fractionBelow: number;
  /** Quelle mit Protokoll, wird wörtlich angezeigt (in der Sprache der Oberfläche), z. B. „Veale et al. 2015, klinisch gemessen“. */
  source: string;
}

export interface CommentaryPerson {
  id: string;
  alias: string;
  /** Körpergröße in mm; null, falls unbekannt. */
  heightMm: number | null;
  /** true = Standardwert verwendet (Körpergröße nicht angegeben). */
  heightAssumed: boolean;
  /** Penis im gerade gezeigten Zustand; null, falls nicht vorhanden. */
  penis: CommentaryPenis | null;
  footLengthMm: number | null;
  footSource: 'measured' | 'shoeSize' | 'model' | null;
  /** Messpunkte (Höhen über dem Boden, mm) des angepassten Körpers dieser Person – für „reicht bis“. */
  levels?: readonly CommentaryLevel[];
  /**
   * Optional: Einordnung der Körpergröße (`heightMm`) in die Bevölkerung (z. B. Mikrozensus 2025). Nur bei
   * angegebener Körpergröße; Werte außerhalb 0…1, ohne Quelle oder bei angenommener Größe → keine Zeile.
   */
  heightPlacement?: CommentaryHeightPlacement;
}

/** Einordnung der Körpergröße in eine Bevölkerungsgruppe. */
export interface CommentaryHeightPlacement {
  /** Anteil der Gruppe mit kleinerer Körpergröße (0…1). */
  fractionBelow: number;
  /** Quelle mit Annahmen, wird wörtlich angezeigt, z. B. „Mikrozensus 2025, 18–59 Jahre, Selbstauskunft; Streuung angenommen“. */
  source: string;
  /** Bezugsgruppe: Männer oder Frauen in Deutschland. */
  group: 'men' | 'women';
}

export interface CommentaryInput {
  persons: readonly CommentaryPerson[];
  /** Bezugsperson für paarweise Vergleiche (fehlt sie, gilt die erste Person). */
  baselineId: string;
  tone: CommentaryTone;
  locale: Locale;
  /** Länge mit Einheit, z. B. „12,4 cm“. */
  formatLength: (mm: number) => string;
  /** Optional für lange Strecken (Summen, Türme), z. B. „1,12 m“; sonst `formatLength`. */
  formatLongLength?: (mm: number) => string;
  /** Volumen mit Einheit, z. B. „226 ml“. */
  formatVolume: (mm3: number) => string;
  /** Würfel für die Formulierung (gleicher Seed → gleiche Sätze). */
  seed: number;
}

export interface CommentaryLine {
  /** Stabile Kennung (Art + beteiligte Personen), geeignet als React-Key. */
  id: string;
  kind: CommentaryKind;
  text: string;
  /** Nur im verspielten Ton. */
  emoji?: string;
  /** Zusatzhinweis (Annahmen, Näherungen) – leise unter dem Satz anzeigen. */
  note?: string;
  personIds: string[];
}

// ------------------------------------------------------------------------------------------ Schwellen --

/** Körpergrößen-Unterschied unter 5 mm gilt als „gleich groß“. */
export const SAME_HEIGHT_MM = 5;
/** Abstand ≤ 15 mm zu einem Messpunkt gilt als „auf Höhe“ (wie im Größenverhältnis des Vergleichs). */
export const AT_LEVEL_MM = 15;
/** Bis 30 mm: „knapp über/unter“. */
export const NEAR_LEVEL_MM = 30;
/** Längenunterschied unter 1 mm gilt als „gleich lang“. */
export const SAME_LENGTH_MM = 1;
/** Unter 3 mm: „Fotofinish“. */
export const PHOTO_FINISH_MM = 3;
/** Volumen-Unterschied unter 1 ml (1000 mm³) gilt als „praktisch gleich“. */
const SAME_VOLUME_MM3 = 1000;
/**
 * Zuwachs der Länge schlaff → erigiert (erigiert / schlaff − 1, auf ganze Prozent gerundet wie angezeigt):
 * ab +60 % heißt es im verspielten Ton „Grower“, bis +25 % „Shower“, dazwischen steht nur die Zahl. Sachlich
 * nie Umgangssprache. Bezugspunkt der Schwellen: Veale et al. 2015 (BJU Int 115:978–986, bis 15 521 Männer,
 * klinisch gemessen) mit Mittelwerten 9,16 cm schlaff und 13,12 cm erigiert, also etwa +43 %; die Schwellen
 * liegen deutlich darüber bzw. darunter.
 */
export const GROWER_MIN_PCT = 60;
export const SHOWER_MAX_PCT = 25;
/**
 * Einordnung in eine Referenzstudie: unter 0,1 % bzw. über 99,9 % → „über 99,9 %“; sonst ganze Prozent,
 * ab 99 % eine Nachkommastelle. Die Richtung („länger als“/„kürzer als“) folgt der größeren Hälfte.
 */
export const PLACEMENT_EXTREME = 0.001;
/** Fußlängen-Unterschied unter 2 mm gilt als „gleich lang“. */
export const SAME_FOOT_MM = 2;
/** Eine EU-Schuhgröße (Pariser Stich) = 2/3 cm Leistenlänge. */
const EU_SIZE_MM = 20 / 3;
/** Größenklassen für die Situationskomik beim Körpergrößen-Unterschied (mm). */
const HEIGHT_TIERS = { small: 25, medium: 100, large: 200 } as const;

// ------------------------------------------------------------------------------------- Referenzmaße --

function refDim(id: string, index: number): number {
  const v = REFERENCE_OBJECTS.find((o) => o.id === id)?.dimensionsMm[index];
  if (v === undefined) throw new Error(`Referenzobjekt ${id}[${index}] fehlt`);
  return v;
}

/** Längen (größte Abmessung bzw. Länge des Gegenstands) aus `references.ts`. */
const LENGTH_REFS = [
  { key: 'battery-aa', v: refDim('battery-aa', 1), sized: true },
  { key: 'card-id1', v: refDim('card-id1', 0), sized: true },
  { key: 'cd', v: refDim('cd', 0), sized: true },
  { key: 'banknote-eur10', v: refDim('banknote-eur10', 0), sized: true },
  { key: 'banknote-usd', v: refDim('banknote-usd', 0), sized: true },
  { key: 'ruler-200', v: refDim('ruler-200', 0), sized: false },
  { key: 'ruler-300', v: refDim('ruler-300', 0), sized: false },
  { key: 'a3', v: refDim('a3', 0), sized: true },
] as const;
type LengthRefKey = (typeof LENGTH_REFS)[number]['key'];

/** Kleine Strecken für Längenunterschiede („ungefähr der Durchmesser einer 1-Euro-Münze“). */
const DIFF_REFS = [
  { key: 'microsd', v: refDim('microsd', 0) },
  { key: 'coin-eur001', v: refDim('coin-eur001', 0) },
  { key: 'coin-eur1', v: refDim('coin-eur1', 0) },
  { key: 'coin-eur2', v: refDim('coin-eur2', 0) },
  { key: 'sdcard', v: refDim('sdcard', 0) },
  { key: 'pingpong', v: refDim('pingpong', 0) },
  { key: 'battery-aaa', v: refDim('battery-aaa', 1) },
  { key: 'battery-aa', v: refDim('battery-aa', 1) },
  { key: 'card-short', v: refDim('card-id1', 1) },
  { key: 'card-long', v: refDim('card-id1', 0) },
] as const;
type DiffRefKey = (typeof DIFF_REFS)[number]['key'];
/** Ein Unterschied wird nur mit einem Gegenstand verglichen, wenn er höchstens 12 % davon abweicht. */
const DIFF_REF_TOLERANCE = 0.12;

/** Durchmesser (Kugeln, AA-Batterie) aus `references.ts` – für den umfangsäquivalenten Durchmesser. */
const DIAMETER_REFS = [
  { key: 'battery-aa', v: refDim('battery-aa', 0) },
  { key: 'pingpong', v: refDim('pingpong', 0) },
  { key: 'golfball', v: refDim('golfball', 0) },
  { key: 'billiard', v: refDim('billiard', 0) },
  { key: 'tennisball', v: refDim('tennisball', 0) },
] as const;
type DiameterRefKey = (typeof DIAMETER_REFS)[number]['key'];

/**
 * Alltagsbehälter mit **Nennvolumen** (Aufdruck bzw. Eichstrich) in ml – keine Messungen, keine Statistik.
 * - shot2/shot4: Schnapsglas mit Eichstrich 2 cl / 4 cl.
 * - travel: 100 ml – Höchstinhalt je Flüssigkeitsbehälter im Handgepäck (EU-Durchführungsverordnung 2015/1998).
 * - glass: Ausschankglas 0,2 l; can250/can330: Getränkedosen 250 ml / 330 ml; bottle500/bottle1000: 0,5 l / 1 l.
 */
export const VOLUME_REFERENCES = [
  { key: 'shot2', ml: 20 },
  { key: 'shot4', ml: 40 },
  { key: 'travel', ml: 100 },
  { key: 'glass', ml: 200 },
  { key: 'can250', ml: 250 },
  { key: 'can330', ml: 330 },
  { key: 'bottle500', ml: 500 },
  { key: 'bottle1000', ml: 1000 },
] as const;
type VolumeRefKey = (typeof VOLUME_REFERENCES)[number]['key'];
const VOLUME_REFS = VOLUME_REFERENCES.map((r) => ({ key: r.key, v: r.ml * 1000 }));

/**
 * Höhen nach Regelwerk (für den rechnerischen „Menschenturm“):
 * Basketballkorb 3,05 m (FIBA Official Basketball Rules, Ringoberkante), Fußballtor 2,44 m (IFAB-Regel 1, lichte Höhe).
 */
export const HEIGHT_REFERENCES = { hoopMm: 3050, goalMm: 2440 } as const;

// ------------------------------------------------------------------------------------------ Vergleich --

/** Verhältnis zum Referenzwert: etwa gleich, etwas mehr/weniger (≤ 10 %), oder mit genanntem Unterschied. */
export type Relation = 'about' | 'slightlyMore' | 'slightlyLess' | 'more' | 'less';

interface Cmp<K extends string> {
  key: K;
  rel: Relation;
  /** Betrag des Unterschieds (gleiche Einheit wie die Eingabe). */
  diff: number;
  /** Referenzwert (gleiche Einheit wie die Eingabe). */
  ref: number;
}

/** Nächstgelegener Referenzwert (logarithmisch, also relativ) und Verhältnis dazu. */
function compareTo<K extends string>(x: number, refs: readonly { key: K; v: number }[], aboutTol: (ref: number) => number): Cmp<K> {
  let best = refs[0]!;
  let score = Infinity;
  for (const r of refs) {
    const s = Math.abs(Math.log(x / r.v));
    if (s < score) {
      score = s;
      best = r;
    }
  }
  const diff = x - best.v;
  const ad = Math.abs(diff);
  const rel: Relation = ad <= aboutTol(best.v) ? 'about' : ad <= 0.1 * best.v ? (diff > 0 ? 'slightlyMore' : 'slightlyLess') : diff > 0 ? 'more' : 'less';
  return { key: best.key, rel, diff: ad, ref: best.v };
}

const lengthTol = (ref: number) => Math.max(3, 0.03 * ref);
const diameterTol = (ref: number) => Math.max(1.5, 0.04 * ref);
const volumeTol = (ref: number) => Math.max(3000, 0.05 * ref);

// ---------------------------------------------------------------------------------------- Messpunkte --

interface Reach {
  level: CommentaryLevelId;
  /** Abstand zum nächstgelegenen Messpunkt (mm, positiv = darüber). */
  offsetMm: number;
}

/** Wo liegt die Höhe `y` am Körper mit den Messpunkten `levels`? (wie `reachOn` im Rendering) */
export function reachOnLevels(levels: readonly CommentaryLevel[], y: number, exclude?: CommentaryLevelId): Reach | null {
  let above: CommentaryLevel | null = null;
  let below: CommentaryLevel | null = null;
  for (const l of levels) {
    if (l.id === exclude || !Number.isFinite(l.y)) continue;
    if (l.y >= y && (!above || l.y < above.y)) above = l;
    if (l.y < y && (!below || l.y > below.y)) below = l;
  }
  const nearest = [above, below].filter((x): x is CommentaryLevel => !!x).sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y))[0];
  return nearest ? { level: nearest.id, offsetMm: y - nearest.y } : null;
}

/** Aufbereitete Lage für die Texte. */
export interface ReachPhrase {
  level: CommentaryLevelId;
  /** at: ≤ 15 mm, near: ≤ 30 mm, far: darüber. */
  band: 'at' | 'near' | 'far';
  above: boolean;
  /** Formatierter Abstand. */
  d: string;
}

function levelY(p: CommentaryPerson, id: CommentaryLevelId): number | null {
  const y = p.levels?.find((l) => l.id === id)?.y;
  return y !== undefined && Number.isFinite(y) ? y : null;
}

// --------------------------------------------------------------------------------------------- Texte --

type Fn<P> = (p: P) => string;
type RelFn = (rel: Relation, np: string, d: string, size: string | null) => string;

interface PairP {
  a: string;
  b: string;
  d: string;
}
interface TallP {
  tall: string;
  short: string;
  d: string;
}
interface CrownP {
  tall: string;
  short: string;
  /** Unterschied der Körpergröße. */
  d: string;
  r: ReachPhrase;
}
interface EyesP {
  high: string;
  low: string;
  d: string;
  r: ReachPhrase;
}
interface BaseP {
  hi: string;
  lo: string;
  d: string;
  r: ReachPhrase;
}
interface PenisP {
  a: string;
  state: string;
  len: string;
  girth: string;
  vol: string;
  /** Gerenderter Vergleich (je nach Art). */
  cmp: string;
  /** Umfangsäquivalenter Durchmesser. */
  dia: string;
  /** Anzahl (Batterien, Schnapsgläser). */
  n: string;
  /** Pointe passend zum Gegenstand (nur verspielt, darf leer sein). */
  suffix: string;
  /** Maße als Aufzählung („18,5 cm lang, 12,4 cm Umfang, 226 ml Volumen“). */
  facts: string;
}
interface PenisPairP {
  long: string;
  short: string;
  state: string;
  d: string;
  lenLong: string;
  lenShort: string;
  /** Vergleichsgegenstand für den Unterschied (gerendert). */
  ref: string;
  /** Angehängter Umfangssatz (mit führendem Leerzeichen) oder leer. */
  extra: string;
}
interface TieGirthP {
  state: string;
  len: string;
  thick: string;
  dg: string;
}
interface PlaceP {
  a: string;
  state: string;
  len: string;
  /** Gerenderte Einordnung („länger als bei etwa 89 % der Männer in der Referenzgruppe“). */
  cmp: string;
  source: string;
}
interface HeightPlaceP {
  a: string;
  /** Körpergröße mit Einheit. */
  h: string;
  /** Gerenderte Einordnung („größer als etwa 85 % der Männer in Deutschland“). */
  cmp: string;
  source: string;
}
interface GrowP {
  a: string;
  flaccid: string;
  erect: string;
  /** Zuwachs in Prozent mit Zeichen („78 %“). */
  pct: string;
  d: string;
}
interface FlipP {
  /** Schlaff länger bei … */
  fl: string;
  /** Erigiert länger bei … */
  er: string;
  flHi: string;
  flLo: string;
  erHi: string;
  erLo: string;
}
interface RankP {
  /** Zustand (ggf. mit „3 von 5 Personen“). */
  state: string;
  /** Gerendert: wer mit welchem Wert (bei Gleichstand mehrere). */
  top: string;
  bottom: string;
  /** Spanne zwischen größtem und kleinstem Wert. */
  d: string;
}
interface RankSameP {
  metric: string;
  state: string;
  val: string;
}
interface PhotoP {
  a: string;
  b: string;
  state: string;
  d: string;
  /** Wer minimal länger ist; null bei Gleichstand. */
  long: string | null;
}
interface MismatchP {
  a: string;
  b: string;
  stA: string;
  stB: string;
  lenA: string;
  lenB: string;
}
interface FeetP {
  long: string;
  short: string;
  d: string;
  n: string;
}
interface GroupHeightP {
  order: string;
  tallest: string;
  shortest: string;
  d: string;
}
interface SumP {
  sum: string;
  states: string;
  cmp: string;
}
interface TowerP {
  sum: string;
  cmp: string;
  n: string;
  goal: string;
}
interface VolSumP {
  vol: string;
  state: string;
  cmp: string;
}
interface ClosestP {
  a: string;
  b: string;
  state: string;
  d: string;
}

/** Baut eine Vergleichsfunktion aus Wortbausteinen (Unterschied vor „more“/„less“). */
function relWords(w: Record<Relation, string>): RelFn {
  return (rel, np, d, size) => `${rel === 'more' || rel === 'less' ? `${d} ` : ''}${w[rel]} ${np}${size ? ` (${size})` : ''}`;
}

// ----------------------------------------------------------------------------------------- Deutsch --

const DE_PART: Record<CommentaryLevelId, { at: string; dat: string; acc: string; to: string }> = {
  crown: { at: 'auf Scheitelhöhe', dat: 'dem Scheitel', acc: 'den Scheitel', to: 'zum Scheitel' },
  eyes: { at: 'auf Augenhöhe', dat: 'den Augen', acc: 'die Augen', to: 'zu den Augen' },
  noseTip: { at: 'auf Höhe der Nasenspitze', dat: 'der Nasenspitze', acc: 'die Nasenspitze', to: 'zur Nasenspitze' },
  chin: { at: 'auf Kinnhöhe', dat: 'dem Kinn', acc: 'das Kinn', to: 'zum Kinn' },
  shoulder: { at: 'auf Schulterhöhe', dat: 'den Schultern', acc: 'die Schultern', to: 'zu den Schultern' },
  nipples: { at: 'auf Höhe der Brustwarzen', dat: 'den Brustwarzen', acc: 'die Brustwarzen', to: 'zu den Brustwarzen' },
  navel: { at: 'auf Höhe des Bauchnabels', dat: 'dem Bauchnabel', acc: 'den Bauchnabel', to: 'zum Bauchnabel' },
  penisBase: { at: 'auf Höhe des Penisansatzes', dat: 'dem Penisansatz', acc: 'den Penisansatz', to: 'zum Penisansatz' },
  crotch: { at: 'auf Schritthöhe', dat: 'dem Schritt', acc: 'den Schritt', to: 'zum Schritt' },
  knee: { at: 'auf Kniehöhe', dat: 'den Knien', acc: 'die Knie', to: 'zu den Knien' },
};

/** Lage am Körper von `o` („bei Kai knapp unter dem Kinn (2,1 cm)“). */
function deLoc(r: ReachPhrase, o: string): string {
  const p = DE_PART[r.level];
  const prep = r.above ? 'über' : 'unter';
  return r.band === 'at' ? `bei ${o} ${p.at}` : r.band === 'near' ? `bei ${o} knapp ${prep} ${p.dat} (${r.d})` : `bei ${o} ${r.d} ${prep} ${p.dat}`;
}
/** Richtung „bis …“ ohne Person („bis knapp über die Schultern (2,1 cm darüber)“). */
function deDirBare(r: ReachPhrase): string {
  const p = DE_PART[r.level];
  const prep = r.above ? 'über' : 'unter';
  return r.band === 'at' ? `bis ${p.to}` : r.band === 'near' ? `bis knapp ${prep} ${p.acc} (${r.d} ${r.above ? 'darüber' : 'darunter'})` : `bis ${r.d} ${prep} ${p.acc}`;
}
/** Richtung „bis …“ am Körper von `o` („bei Kai bis zum Kinn“). */
function deDir(r: ReachPhrase, o: string): string {
  return `bei ${o} ${deDirBare(r)}`;
}

const deList = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} und ${names[names.length - 1]}`);

const de = {
  state: { erect: 'erigiert', flaccid: 'schlaff', stretched: 'gestreckt' } as Record<CommentaryPenisState, string>,
  mixedStates: 'gemischte Zustände',
  list: deList,
  /** Prozentangabe (geschütztes Leerzeichen setzt `finishText`). */
  pct: (n: string) => `${n} %`,
  loc: deLoc,
  dir: deDir,
  np: {
    len: {
      'battery-aa': 'eine AA-Batterie',
      'card-id1': 'eine Bankkarte',
      cd: 'der Durchmesser einer CD',
      'banknote-eur10': 'ein 10-Euro-Schein',
      'banknote-usd': 'ein Dollarschein',
      'ruler-200': 'ein 20-cm-Lineal',
      'ruler-300': 'ein 30-cm-Lineal',
      a3: 'die lange Seite eines A3-Blatts',
    } as Record<LengthRefKey, string>,
    diff: {
      microsd: 'die Länge einer microSD-Karte',
      'coin-eur001': 'der Durchmesser einer 1-Cent-Münze',
      'coin-eur1': 'der Durchmesser einer 1-Euro-Münze',
      'coin-eur2': 'der Durchmesser einer 2-Euro-Münze',
      sdcard: 'die Länge einer SD-Karte',
      pingpong: 'der Durchmesser eines Tischtennisballs',
      'battery-aaa': 'die Länge einer AAA-Batterie',
      'battery-aa': 'die Länge einer AA-Batterie',
      'card-short': 'die Breite einer Bankkarte',
      'card-long': 'die Länge einer Bankkarte',
    } as Record<DiffRefKey, string>,
    dia: {
      'battery-aa': 'eine AA-Batterie',
      pingpong: 'ein Tischtennisball',
      golfball: 'ein Golfball',
      billiard: 'eine Billardkugel',
      tennisball: 'ein Tennisball',
    } as Record<DiameterRefKey, string>,
    vol: {
      shot2: 'ein Schnapsglas (2 cl)',
      shot4: 'ein doppelter Schnaps (4 cl)',
      travel: 'ein 100-ml-Reisefläschchen',
      glass: 'ein 0,2-l-Glas',
      can250: 'eine 250-ml-Dose',
      can330: 'eine Getränkedose (330 ml)',
      bottle500: 'eine Halbliterflasche',
      bottle1000: 'eine Literflasche',
    } as Record<VolumeRefKey, string>,
    hoop: 'ein Basketballkorb',
  },
  rel: {
    len: relWords({ about: 'etwa so lang wie', slightlyMore: 'etwas länger als', slightlyLess: 'etwas kürzer als', more: 'länger als', less: 'kürzer als' }),
    dia: relWords({ about: 'etwa so dick wie', slightlyMore: 'etwas dicker als', slightlyLess: 'etwas dünner als', more: 'dicker als', less: 'dünner als' }),
    vol: relWords({ about: 'etwa so viel wie', slightlyMore: 'etwas mehr als', slightlyLess: 'etwas weniger als', more: 'mehr als', less: 'weniger als' }),
    tower: relWords({ about: 'etwa so hoch wie', slightlyMore: 'etwas höher als', slightlyLess: 'etwas niedriger als', more: 'höher als', less: 'niedriger als' }),
  } as Record<'len' | 'dia' | 'vol' | 'tower', RelFn>,
  count: {
    aa: (n: string) => `${n} AA-Batterien hintereinander`,
    shots: (n: string) => `${n} Schnapsgläser à 2 cl`,
    rulers: (n: string) => `so lang wie ${n} Lineale à 30 cm`,
  },
  diaSuffix: { 'battery-aa': ' Voll geladen.', pingpong: ' Aufschlag!', golfball: ' Fore!', billiard: ' Volle Kugel!', tennisball: ' Aufschlag!' } as Record<DiameterRefKey, string>,
  note: {
    heightAssumed: (names: string) => `Körpergröße bei ${names} nicht angegeben – Standardwert angenommen.`,
    footShoe: (names: string) => `Fußlänge bei ${names} aus der Schuhgröße genähert.`,
    footModel: (names: string) => `Fußlänge bei ${names} als Modellannahme.`,
  },

  height: {
    neutral: [
      (p: TallP) => `${p.tall} ist ${p.d} größer als ${p.short}.`,
      (p: TallP) => `${p.short} ist ${p.d} kleiner als ${p.tall}.`,
      (p: TallP) => `${p.tall} überragt ${p.short} um ${p.d}.`,
    ],
    sameNeutral: [(p: PairP) => `${p.a} und ${p.b} sind praktisch gleich groß (${p.d} Unterschied).`],
    same: [
      (p: PairP) => `Auf Augenhöhe – ganz wörtlich: Zwischen ${p.a} und ${p.b} liegen gerade mal ${p.d}.`,
      (p: PairP) => `Rücken an Rücken bräuchte es ein Lineal als Schiedsrichter: ${p.a} und ${p.b} trennen nur ${p.d}.`,
      (p: PairP) => `Gleichstand beim Messen: ${p.a} und ${p.b} sind praktisch gleich groß (${p.d} Unterschied).`,
    ],
    small: [
      (p: TallP) => `Fast auf Augenhöhe: ${p.tall} ist nur ${p.d} größer als ${p.short} – das merkt man höchstens beim Rücken-an-Rücken-Messen.`,
      (p: TallP) => `${p.tall} ist ${p.d} größer als ${p.short} – beim Umarmen trifft man sich praktisch Wange an Wange.`,
      (p: TallP) => `Nur ${p.d} zwischen ${p.tall} und ${p.short} (${p.tall} ist größer) – fürs gemeinsame Foto muss sich niemand strecken.`,
    ],
    medium: [
      (p: TallP) => `${p.tall} ist ${p.d} größer als ${p.short} – für Augenkontakt geht ${p.short} kurz auf die Zehenspitzen, oder ${p.tall} nickt einfach ein bisschen.`,
      (p: TallP) => `${p.tall} ist ${p.d} größer als ${p.short} – beim gemeinsamen Selfie übernimmt ${p.tall} das Handy.`,
      (p: TallP) => `${p.tall} ist ${p.d} größer als ${p.short}. Regenschirm teilen? Den hält dann wohl ${p.tall}.`,
    ],
    large: [
      (p: TallP) => `${p.tall} ist ${p.d} größer als ${p.short} – für ein Gespräch auf Augenhöhe: ein Tritthocker für ${p.short} oder ein Stuhl für ${p.tall}.`,
      (p: TallP) => `${p.tall} überragt ${p.short} um ${p.d}: Das oberste Regalfach übernimmt ${p.tall}, niedrige Türrahmen sind entspannter für ${p.short}.`,
      (p: TallP) => `${p.tall} ist ${p.d} größer als ${p.short} – Küssen im Stehen wird zur kleinen Nackenübung, für beide.`,
    ],
    huge: [
      (p: TallP) => `${p.tall} ist ${p.d} größer als ${p.short} – im Konzert gehört ${p.short} vor ${p.tall}, nicht dahinter.`,
      (p: TallP) => `Ganze ${p.d}: ${p.tall} ist größer als ${p.short}. Für Augenkontakt empfiehlt sich eine Treppe – ${p.short} eine Stufe höher, ${p.tall} unten.`,
      (p: TallP) => `${p.tall} überragt ${p.short} um ${p.d} – die Tanzdrehung unter dem Arm von ${p.tall} hindurch klappt für ${p.short} ganz ohne Ducken.`,
    ],
  },

  crown: {
    neutral: [
      (p: CrownP) => `${p.short} reicht ${deDir(p.r, p.tall)}.`,
      (p: CrownP) => `Der Scheitel von ${p.short} liegt ${deLoc(p.r, p.tall)}.`,
    ],
    playful: [
      (p: CrownP) => `Wenn ${p.tall} das Maßband wäre: ${p.short} reicht ${deDirBare(p.r)} – ${p.d} Unterschied.`,
      (p: CrownP) => `Seite an Seite, ${p.d} Unterschied: Der Scheitel von ${p.short} landet ${deLoc(p.r, p.tall)}.`,
      (p: CrownP) => `Kopf an Brust oder Kinn auf Scheitel? Bei ${p.d} Unterschied reicht ${p.short} ${deDir(p.r, p.tall)}.`,
    ],
    chin: [(p: CrownP) => `${p.short} reicht ${deDir(p.r, p.tall)} – bei ${p.d} Unterschied die ideale Kinnablage für ${p.tall}.`],
    face: [(p: CrownP) => `${p.short} reicht ${deDir(p.r, p.tall)} – beim Umarmen (${p.d} Unterschied) ist die Nase von ${p.tall} ziemlich nah am Scheitel von ${p.short}.`],
    shoulder: [(p: CrownP) => `${p.short} reicht ${deDir(p.r, p.tall)} – bei ${p.d} Unterschied lehnt beim Umarmen der Kopf von ${p.short} an der Schulter von ${p.tall}.`],
    low: [(p: CrownP) => `${p.short} reicht ${deDir(p.r, p.tall)} – bei ${p.d} Unterschied klappt Augenkontakt am entspanntesten im Sitzen.`],
  },

  eyes: {
    neutral: [
      (p: EyesP) => `Die Augen von ${p.low} liegen ${deLoc(p.r, p.high)}; der Höhenunterschied der Augen beträgt ${p.d}.`,
      (p: EyesP) => `Augenhöhen ${p.d} auseinander: Die Augen von ${p.low} liegen ${deLoc(p.r, p.high)}.`,
    ],
    playful: [
      (p: EyesP) => `Geradeaus geschaut landet der Blick von ${p.low} ${deLoc(p.r, p.high)}. Für Augenkontakt: ${p.d} nach oben schauen.`,
      (p: EyesP) => `${p.high} schaut nach unten, ${p.low} nach oben: Die Augen liegen ${p.d} auseinander, geradeaus landet der Blick von ${p.low} ${deLoc(p.r, p.high)}.`,
    ],
    nose: [(p: EyesP) => `Der Blick von ${p.low} landet ${deLoc(p.r, p.high)} – perfekte Höhe für einen Nasenstupser (Augen ${p.d} auseinander).`],
    sameNeutral: [(p: PairP) => `Die Augen von ${p.a} und ${p.b} liegen praktisch auf gleicher Höhe (${p.d} Unterschied).`],
    same: [
      (p: PairP) => `Augenhöhe im Wortsinn: Die Augen von ${p.a} und ${p.b} liegen nur ${p.d} auseinander.`,
      (p: PairP) => `Blickkontakt ohne Nackenverrenkung: Bei ${p.a} und ${p.b} liegen die Augen nur ${p.d} auseinander.`,
    ],
  },

  base: {
    neutral: [(p: BaseP) => `Der Penisansatz liegt bei ${p.hi} ${p.d} höher als bei ${p.lo} – das wäre ${deLoc(p.r, p.lo)}.`],
    neutralNoReach: [(p: TallP) => `Der Penisansatz liegt bei ${p.tall} ${p.d} höher als bei ${p.short}.`],
    playful: [
      (p: TallP) => `Hüfte an Hüfte: Der Penisansatz liegt bei ${p.tall} ${p.d} höher als bei ${p.short}. Ausgleich gefällig? ${p.d} Absatz für ${p.short} – oder ${p.tall} geht leicht in die Knie.`,
      (p: TallP) => `Höhenmeter im Schritt: Bei ${p.tall} sitzt der Penisansatz ${p.d} höher als bei ${p.short}.`,
    ],
    playfulReach: [(p: BaseP) => `Becken an Becken im Stehen: Der Penisansatz von ${p.hi} landet ${deLoc(p.r, p.lo)} – ${p.d} höher als der von ${p.lo}.`],
    sameNeutral: [(p: PairP) => `Der Penisansatz liegt bei ${p.a} und ${p.b} praktisch auf gleicher Höhe (${p.d} Unterschied).`],
    same: [
      (p: PairP) => `Wie mit der Wasserwaage ausgerichtet: Der Penisansatz liegt bei ${p.a} und ${p.b} auf gleicher Höhe (nur ${p.d} Unterschied).`,
      (p: PairP) => `Exakt auf einer Linie: Bei ${p.a} und ${p.b} sitzt der Penisansatz praktisch gleich hoch (${p.d} Unterschied).`,
    ],
  },

  penis: {
    /** Maße als Aufzählung (Umfang und Volumen nur, wenn bekannt). */
    facts: (len: string, girth: string, vol: string) => `${len} lang${girth ? `, ${girth} Umfang` : ''}${vol ? `, ${vol} Volumen` : ''}`,
    neutral: (p: PenisP) => `${p.a}, ${p.state}: ${p.facts}.`,
    playfulFacts: [
      (p: PenisP) => `Klartext zu ${p.a} (${p.state}): ${p.facts}.`,
      (p: PenisP) => `Die nackten Zahlen bei ${p.a}, ${p.state}: ${p.facts}.`,
      (p: PenisP) => `Maßband angelegt bei ${p.a} (${p.state}): ${p.facts}.`,
    ],
    /** Sachlicher Alltagsvergleich als eigene, nachgeordnete Zeile. */
    object: (a: string, state: string, cmpSentence: string) => `Alltagsvergleich bei ${a} (${state}) – ${cmpSentence}`,
    cmpLen: (cmp: string) => `Länge: ${cmp}.`,
    cmpDia: (dia: string, cmp: string) => `Dicke: rechnerisch ${dia} Durchmesser, ${cmp}.`,
    cmpVol: (cmp: string) => `Volumen: ${cmp}.`,
    len: [
      (p: PenisP) => `Lineal-Check bei ${p.a} (${p.state}): ${p.len} – ${p.cmp}.`,
      (p: PenisP) => `${p.a}, ${p.state}: ${p.len} – ${p.cmp}. Gut zu wissen, falls mal kein Lineal zur Hand ist.`,
      (p: PenisP) => `Das Maßband sagt bei ${p.a} (${p.state}): ${p.len}, also ${p.cmp}.`,
    ],
    aa: [
      (p: PenisP) => `${p.a}, ${p.state}: ${p.len} – das sind ${p.n}. Voll geladen.`,
      (p: PenisP) => `In Batterien gemessen: ${p.a} kommt ${p.state} auf ${p.n} (${p.len}).`,
    ],
    dia: [
      (p: PenisP) => `${p.a}, ${p.state}: ${p.girth} Umfang, rechnerisch ${p.dia} Durchmesser – ${p.cmp}.${p.suffix}`,
      (p: PenisP) => `Querschnitt bei ${p.a} (${p.state}): ${p.girth} Umfang, also ${p.dia} Durchmesser – ${p.cmp}.${p.suffix}`,
    ],
    vol: [
      (p: PenisP) => `Füllstand bei ${p.a} (${p.state}): ${p.vol} – ${p.cmp}.`,
      (p: PenisP) => `Messbecher-Check bei ${p.a} (${p.state}): ${p.vol} – ${p.cmp}.`,
    ],
    shots: [(p: PenisP) => `${p.a}, ${p.state}: ${p.vol} – rechnerisch ${p.n}. Prost!`],
  },

  penisPair: {
    sameNeutral: (p: PairP & { state: string }) => `Bei ${p.a} und ${p.b} ist der Penis ${p.state} gleich lang (${p.d}).`,
    neutral: (p: PenisPairP) => `Bei ${p.long} ist der Penis ${p.state} ${p.d} länger als bei ${p.short} (${p.lenLong} gegenüber ${p.lenShort}).`,
    girthMore: (thick: string, d: string) => ` Beim Umfang hat ${thick} ${d} mehr.`,
    girthSame: (d: string) => ` Der Umfang ist praktisch gleich (${d} Unterschied).`,
    volMore: (who: string, d: string) => ` Beim Volumen hat ${who} ${d} mehr.`,
    volSame: (d: string) => ` Das Volumen ist praktisch gleich (${d} Unterschied).`,
    photo: [
      (p: PhotoP) => `Fotofinish: ${p.a} und ${p.b} trennen ${p.state} gerade mal ${p.d}${p.long ? ` (bei ${p.long} minimal länger)` : ''} – da braucht das Maßband eine Lupe.`,
    ],
    /** Gleich lang (unter 1 mm), aber messbar unterschiedlicher Umfang. */
    tieGirth: [(p: TieGirthP) => `Gleichstand bei der Länge (${p.state}, ${p.len}), aber ${p.thick} hat ${p.dg} mehr Umfang.`],
    withRef: [(p: PenisPairP) => `Bei ${p.long} ist der Penis ${p.state} ${p.d} länger als bei ${p.short} – ungefähr ${p.ref}.`],
    playful: [
      (p: PenisPairP) => `${p.long} hat ${p.state} den Längeren: ${p.d} mehr (${p.lenLong} gegenüber ${p.lenShort}).${p.extra}`,
      (p: PenisPairP) => `${p.short} fehlen ${p.state} ${p.d} bis zu ${p.long} (${p.lenShort} gegenüber ${p.lenLong}).${p.extra}`,
      (p: PenisPairP) => `Nebeneinander, ${p.state}: Bei ${p.long} ist der Penis ${p.d} länger als bei ${p.short}.`,
      (p: PenisPairP) => `Lineal raus: ${p.state} sind es bei ${p.long} ${p.lenLong}, bei ${p.short} ${p.lenShort} – ${p.d} Unterschied.`,
      (p: PenisPairP) => `${p.d} Unterschied, ${p.state} gemessen: Bei ${p.long} ist der Penis länger als bei ${p.short}. Kein Grund für Lineal-Diskussionen.`,
    ],
    mismatchNeutral: (p: MismatchP) => `${p.a} wird ${p.stA} gezeigt (${p.lenA}), ${p.b} ${p.stB} (${p.lenB}) – unterschiedliche Zustände, daher kein direkter Längenvergleich.`,
    mismatch: [
      (p: MismatchP) => `Äpfel und Birnen: ${p.a} ist ${p.stA} dargestellt (${p.lenA}), ${p.b} ${p.stB} (${p.lenB}). Für einen fairen Vergleich oben denselben Zustand wählen.`,
      (p: MismatchP) => `Kleiner Hinweis vom Maßband: ${p.lenA} (${p.a}, ${p.stA}) und ${p.lenB} (${p.b}, ${p.stB}) lassen sich so nicht direkt vergleichen – erst im gleichen Zustand.`,
    ],
  },

  placement: {
    /** `over`: „über 99,9 %“ statt „etwa …“. */
    cmp: (longer: boolean, over: boolean, pct: string) => `${longer ? 'länger' : 'kürzer'} als bei ${over ? 'über' : 'etwa'} ${pct} der Männer in der Referenzgruppe`,
    neutral: (p: PlaceP) => `${p.a}, ${p.len} ${p.state}: ${p.cmp} (${p.source}).`,
    playful: [
      (p: PlaceP) => `Einordnung mit Quelle: Bei ${p.a} sind es ${p.len} ${p.state} – ${p.cmp} (${p.source}).`,
      (p: PlaceP) => `Statistik-Ecke: ${p.a} kommt ${p.state} auf ${p.len} – ${p.cmp} (${p.source}).`,
      (p: PlaceP) => `Blick in die Studie: ${p.len} ${p.state} bei ${p.a}, also ${p.cmp} (${p.source}).`,
    ],
  },

  heightPlacement: {
    /** `over`: „über 99,9 %“ statt „etwa …“. */
    cmp: (taller: boolean, over: boolean, pct: string, group: 'men' | 'women') =>
      `${taller ? 'größer' : 'kleiner'} als ${over ? 'über' : 'etwa'} ${pct} der ${group === 'men' ? 'Männer' : 'Frauen'} in Deutschland`,
    neutral: (p: HeightPlaceP) => `${p.a} ist mit ${p.h} ${p.cmp} (${p.source}).`,
    playful: [
      (p: HeightPlaceP) => `Einordnung mit Quelle: ${p.a} ist mit ${p.h} ${p.cmp} (${p.source}).`,
      (p: HeightPlaceP) => `Blick in die Bevölkerungsstatistik: ${p.h} bei ${p.a} – ${p.cmp} (${p.source}).`,
      (p: HeightPlaceP) => `Wenn ganz Deutschland in einer Reihe stünde: ${p.a} wäre mit ${p.h} ${p.cmp} (${p.source}).`,
    ],
  },

  growth: {
    neutral: (p: GrowP) => `${p.a}: schlaff ${p.flaccid}, erigiert ${p.erect} – plus ${p.pct} (${p.d} mehr).`,
    girth: (flaccid: string, erect: string, pct: string) => ` Umfang: schlaff ${flaccid}, erigiert ${erect} (plus ${pct}).`,
    grower: [
      (p: GrowP) => `Grower, wie er im Buche steht: Bei ${p.a} geht es von ${p.flaccid} schlaff auf ${p.erect} erigiert – plus ${p.pct}.`,
      (p: GrowP) => `Bei ${p.a} passiert viel beim Zustandswechsel: ${p.flaccid} schlaff, ${p.erect} erigiert, also plus ${p.pct}. Ein klassischer Grower.`,
    ],
    shower: [
      (p: GrowP) => `Shower, wie er im Buche steht: Bei ${p.a} ist schlaff schon fast alles zu sehen – ${p.flaccid} schlaff, ${p.erect} erigiert, plus ${p.pct}.`,
      (p: GrowP) => `What you see is what you get: Bei ${p.a} sind es ${p.flaccid} schlaff und ${p.erect} erigiert – plus ${p.pct}. Ein klassischer Shower.`,
    ],
    between: [
      (p: GrowP) => `Vorher, nachher bei ${p.a}: ${p.flaccid} schlaff, ${p.erect} erigiert – plus ${p.pct}.`,
      (p: GrowP) => `Zustandswechsel bei ${p.a}: von ${p.flaccid} schlaff auf ${p.erect} erigiert, ein Plus von ${p.pct}.`,
    ],
  },

  flip: {
    neutral: (p: FlipP) =>
      `Die Reihenfolge dreht sich mit dem Zustand: Schlaff ist der Penis bei ${p.fl} länger (${p.flHi} gegenüber ${p.flLo}), erigiert bei ${p.er} (${p.erHi} gegenüber ${p.erLo}).`,
    playful: [
      (p: FlipP) => `Plot-Twist: schlaff vorne ${p.fl} (${p.flHi} gegenüber ${p.flLo}), erigiert vorne ${p.er} (${p.erHi} gegenüber ${p.erLo}).`,
      (p: FlipP) => `Hängend hat ${p.fl} die Nase vorn (${p.flHi} gegenüber ${p.flLo}), erigiert ${p.er} (${p.erHi} gegenüber ${p.erLo}) – der Zustand macht den Unterschied.`,
    ],
  },

  rank: {
    /** Wer mit welchem Wert; mehrere Namen = gleichauf (gleicher angezeigter Wert). */
    who: (names: string[], val: string) => (names.length === 1 ? `${names[0]} mit ${val}` : `${deList(names)} gleichauf mit je ${val}`),
    /** Zustand, wenn nur ein Teil der Runde gereiht wird. */
    subset: (state: string, n: number, total: number) => `${state}; ${n} von ${total} Personen`,
    note: (state: string) => `Gereiht wird nur im Zustand ${state}; unterschiedliche Zustände werden nicht miteinander verglichen.`,
    metric: { length: 'Länge', girth: 'Umfang', volume: 'Volumen' },
    allSame: (p: RankSameP) => `${p.metric} (${p.state}): alle gleichauf mit je ${p.val}.`,
    lengthNeutral: (p: RankP) => `Länge (${p.state}): am längsten ${p.top}, am kürzesten ${p.bottom} – ${p.d} Unterschied.`,
    length: [
      (p: RankP) => `Der Länge nach (${p.state}): am längsten ${p.top}, am kürzesten ${p.bottom}. Dazwischen liegen ${p.d}.`,
      (p: RankP) => `Einmal mit dem Maßband durch die Runde (${p.state}): am längsten ${p.top}, am kürzesten ${p.bottom} – ${p.d} Spanne.`,
      (p: RankP) => `Klare Verhältnisse (${p.state}): am längsten ${p.top}, am kürzesten ${p.bottom}.`,
    ],
    girthNeutral: (p: RankP) => `Größter Umfang (${p.state}): ${p.top} – Spanne in der Runde: ${p.d}.`,
    girth: [
      (p: RankP) => `Umfang-Check der Runde (${p.state}) – am meisten: ${p.top}; Spanne ${p.d}.`,
      (p: RankP) => `Rundum gemessen (${p.state}), größter Umfang: ${p.top}.`,
    ],
    volumeNeutral: (p: RankP) => `Größtes Volumen (${p.state}): ${p.top} – Spanne in der Runde: ${p.d}.`,
    volume: [
      (p: RankP) => `Füllstand der Runde (${p.state}) – am meisten: ${p.top}; Spanne ${p.d}.`,
      (p: RankP) => `Messbecher-Runde (${p.state}), größtes Volumen: ${p.top}.`,
    ],
  },

  feet: {
    sameNeutral: (p: PairP) => `${p.a} und ${p.b} haben praktisch gleich lange Füße (${p.d} Unterschied).`,
    neutral: (p: FeetP) => `Bei ${p.long} sind die Füße ${p.d} länger als bei ${p.short} – rechnerisch ${p.n} EU-Schuhgrößen.`,
    same: [(p: PairP) => `Schuhe tauschen? Läuft: ${p.a} und ${p.b} haben praktisch gleich lange Füße (${p.d} Unterschied).`],
    small: [(p: FeetP) => `Schuhtausch wäre drin: Zwischen ${p.long} und ${p.short} liegen nur ${p.d} Fußlänge (bei ${p.long} etwas mehr).`],
    playful: [
      (p: FeetP) => `Fußnote, ganz wörtlich: Bei ${p.long} sind die Füße ${p.d} länger als bei ${p.short} – rechnerisch ${p.n} EU-Schuhgrößen.`,
      (p: FeetP) => `Schuhe tauschen wird spannend: Bei ${p.long} sind die Füße ${p.d} länger als bei ${p.short} (${p.n} EU-Größen) – einer schlappt, einer quetscht.`,
      (p: FeetP) => `Spuren im Sand: Bei ${p.long} sind die Füße ${p.d} länger als bei ${p.short}.`,
    ],
  },

  group: {
    heightNeutral: (p: GroupHeightP) => `Der Größe nach: ${p.order}. Zwischen ${p.tallest} und ${p.shortest} liegen ${p.d}.`,
    height: [
      (p: GroupHeightP) => `Wie die Orgelpfeifen: ${p.order} – von ${p.tallest} bis ${p.shortest} sind es ${p.d}.`,
      (p: GroupHeightP) => `Aufstellung fürs Gruppenfoto: hinten ${p.tallest}, vorne ${p.shortest}, dazwischen ${p.d} Höhenunterschied.`,
      (p: GroupHeightP) => `Spannweite der Runde: ${p.d} zwischen ${p.tallest} und ${p.shortest}. Reihenfolge: ${p.order}.`,
    ],
    tower: [
      (p: TowerP) => `Rein rechnerisch aufeinandergestellt: ${p.sum} – ${p.cmp}.`,
      (p: TowerP) => `Menschenturm, rein rechnerisch: ${p.sum} – das sind ${p.n} Fußballtore (je ${p.goal}) übereinander.`,
      (p: TowerP) => `Würden alle aufeinander stehen (nur auf dem Papier): ${p.sum} – ${p.cmp}. Bitte nicht nachmachen.`,
    ],
    sumNeutral: (p: SumP) => `Zusammengerechnet (${p.states}): ${p.sum} – ${p.cmp}.`,
    sum: [
      (p: SumP) => `Alle hintereinander gelegt (${p.states}): ${p.sum} – ${p.cmp}.`,
      (p: SumP) => `Teamwork: Zusammen kommen alle auf ${p.sum} (${p.states}) – ${p.cmp}.`,
      (p: SumP) => `Addiert ergibt das ${p.sum} (${p.states}) – ${p.cmp}. Mathe kann so schön sein.`,
    ],
    vol: [(p: VolSumP) => `Zusammen ${p.vol} Volumen (${p.state}) – ${p.cmp}. Prost!`],
    closestNeutral: (p: ClosestP) => `Am nächsten beieinander (${p.state}): ${p.a} und ${p.b} mit ${p.d} Unterschied.`,
    closestSame: (p: ClosestP) => `Gleich lang (${p.state}): ${p.a} und ${p.b} – kein messbarer Unterschied (unter ${p.d}).`,
    closestPhoto: [(p: ClosestP) => `Fotofinish der Runde: ${p.a} und ${p.b} trennen ${p.state} nur ${p.d}.`],
    closest: [
      (p: ClosestP) => `Engstes Duo der Runde (${p.state}): ${p.a} und ${p.b}, gerade mal ${p.d} auseinander.`,
      (p: ClosestP) => `Die beiden mit dem kleinsten Abstand (${p.state}): ${p.a} und ${p.b} – ${p.d} Unterschied.`,
    ],
  },
};

export type CommentaryTexts = typeof de;

// ----------------------------------------------------------------------------------------- English --

const EN_PART: Record<CommentaryLevelId, (o: string) => string> = {
  crown: (o) => `the top of ${o}’s head`,
  eyes: (o) => `${o}’s eyes`,
  noseTip: (o) => `the tip of ${o}’s nose`,
  chin: (o) => `${o}’s chin`,
  shoulder: (o) => `${o}’s shoulders`,
  nipples: (o) => `${o}’s nipples`,
  navel: (o) => `${o}’s navel`,
  penisBase: (o) => `the base of ${o}’s penis`,
  crotch: (o) => `${o}’s crotch`,
  knee: (o) => `${o}’s knees`,
};
const enLoc = (r: ReachPhrase, o: string) => {
  const part = EN_PART[r.level](o);
  const prep = r.above ? 'above' : 'below';
  return r.band === 'at' ? `level with ${part}` : r.band === 'near' ? `just ${prep} ${part} (${r.d})` : `${r.d} ${prep} ${part}`;
};
const enDir = (r: ReachPhrase, o: string) => {
  const part = EN_PART[r.level](o);
  const prep = r.above ? 'above' : 'below';
  return r.band === 'at' ? `to ${part}` : r.band === 'near' ? `to just ${prep} ${part} (${r.d} ${prep})` : `to ${r.d} ${prep} ${part}`;
};
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const enList = (names: string[]) =>
  names.length < 2 ? names.join('') : names.length === 2 ? `${names[0]} and ${names[1]}` : `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;

const en: CommentaryTexts = {
  state: { erect: 'erect', flaccid: 'flaccid', stretched: 'stretched' },
  mixedStates: 'mixed states',
  list: enList,
  pct: (n) => `${n}%`,
  loc: enLoc,
  dir: enDir,
  np: {
    len: {
      'battery-aa': 'an AA battery',
      'card-id1': 'a bank card',
      cd: 'the diameter of a CD',
      'banknote-eur10': 'a 10 euro note',
      'banknote-usd': 'a dollar bill',
      'ruler-200': 'a 20 cm ruler',
      'ruler-300': 'a 30 cm ruler',
      a3: 'the long side of an A3 sheet',
    },
    diff: {
      microsd: 'the length of a microSD card',
      'coin-eur001': 'the diameter of a 1 cent coin',
      'coin-eur1': 'the diameter of a 1 euro coin',
      'coin-eur2': 'the diameter of a 2 euro coin',
      sdcard: 'the length of an SD card',
      pingpong: 'the diameter of a table tennis ball',
      'battery-aaa': 'the length of an AAA battery',
      'battery-aa': 'the length of an AA battery',
      'card-short': 'the width of a bank card',
      'card-long': 'the length of a bank card',
    },
    dia: {
      'battery-aa': 'an AA battery',
      pingpong: 'a table tennis ball',
      golfball: 'a golf ball',
      billiard: 'a pool ball',
      tennisball: 'a tennis ball',
    },
    vol: {
      shot2: 'a 2 cl shot glass',
      shot4: 'a double shot (4 cl)',
      travel: 'a 100 ml travel bottle',
      glass: 'a 200 ml glass',
      can250: 'a 250 ml can',
      can330: 'a standard 330 ml can',
      bottle500: 'a 500 ml bottle',
      bottle1000: 'a 1 liter bottle',
    },
    hoop: 'a basketball hoop',
  },
  rel: {
    len: relWords({ about: 'about as long as', slightlyMore: 'a little longer than', slightlyLess: 'a little shorter than', more: 'longer than', less: 'shorter than' }),
    dia: relWords({ about: 'about as thick as', slightlyMore: 'a little thicker than', slightlyLess: 'a little thinner than', more: 'thicker than', less: 'thinner than' }),
    vol: relWords({ about: 'about as much as', slightlyMore: 'a little more than', slightlyLess: 'a little less than', more: 'more than', less: 'less than' }),
    tower: relWords({ about: 'about as high as', slightlyMore: 'a little higher than', slightlyLess: 'a little lower than', more: 'higher than', less: 'lower than' }),
  },
  count: {
    aa: (n) => `${n} AA batteries end to end`,
    shots: (n) => `${n} shot glasses (2 cl each)`,
    rulers: (n) => `as long as ${n} rulers (30 cm each)`,
  },
  diaSuffix: { 'battery-aa': ' Fully charged.', pingpong: ' Your serve!', golfball: ' Fore!', billiard: ' Rack ’em up!', tennisball: ' Your serve!' },
  note: {
    heightAssumed: (names) => `Height not given for ${names} – default value assumed.`,
    footShoe: (names) => `Foot length for ${names} estimated from shoe size.`,
    footModel: (names) => `Foot length for ${names} is a model assumption.`,
  },

  height: {
    neutral: [
      (p) => `${p.tall} is ${p.d} taller than ${p.short}.`,
      (p) => `${p.short} is ${p.d} shorter than ${p.tall}.`,
      (p) => `${p.tall} stands ${p.d} taller than ${p.short}.`,
    ],
    sameNeutral: [(p) => `${p.a} and ${p.b} are practically the same height (${p.d} difference).`],
    same: [
      (p) => `Eye to eye, quite literally: just ${p.d} between ${p.a} and ${p.b}.`,
      (p) => `Back to back, you’d need a ruler as referee: ${p.a} and ${p.b} are only ${p.d} apart.`,
      (p) => `Dead heat on the height chart: ${p.a} and ${p.b} differ by ${p.d}.`,
    ],
    small: [
      (p) => `Almost eye to eye: ${p.tall} is just ${p.d} taller than ${p.short} – you’d only notice in a back-to-back check.`,
      (p) => `${p.tall} is ${p.d} taller than ${p.short} – close enough for a cheek-to-cheek hug.`,
      (p) => `Only ${p.d} between ${p.tall} and ${p.short} (${p.tall} is taller) – nobody has to stretch for the photo.`,
    ],
    medium: [
      (p) => `${p.tall} is ${p.d} taller than ${p.short} – for eye contact, ${p.short} goes up on tiptoe, or ${p.tall} simply nods a little.`,
      (p) => `${p.tall} is ${p.d} taller than ${p.short} – for the joint selfie, ${p.tall} should hold the phone.`,
      (p) => `${p.tall} is ${p.d} taller than ${p.short}. Sharing an umbrella? ${p.tall} holds it.`,
    ],
    large: [
      (p) => `${p.tall} is ${p.d} taller than ${p.short} – for a chat at eye level: a step stool for ${p.short} or a chair for ${p.tall}.`,
      (p) => `${p.tall} is ${p.d} taller than ${p.short}: the top shelf is ${p.tall}’s job, low doorframes are easier for ${p.short}.`,
      (p) => `${p.tall} is ${p.d} taller than ${p.short} – kissing while standing turns into a little neck workout, for both.`,
    ],
    huge: [
      (p) => `${p.tall} is ${p.d} taller than ${p.short} – at concerts, ${p.short} goes in front of ${p.tall}, not behind.`,
      (p) => `A full ${p.d}: ${p.tall} is taller than ${p.short}. For eye contact, try the stairs – ${p.short} one step up, ${p.tall} at the bottom.`,
      (p) => `${p.tall} is ${p.d} taller than ${p.short} – on the dance floor, ${p.short} can twirl under ${p.tall}’s arm without ducking.`,
    ],
  },

  crown: {
    neutral: [(p) => `${p.short} comes up ${enDir(p.r, p.tall)}.`, (p) => `The top of ${p.short}’s head is ${enLoc(p.r, p.tall)}.`],
    playful: [
      (p) => `If ${p.tall} were a tape measure: ${p.short} comes up ${enDir(p.r, p.tall)} – ${p.d} difference.`,
      (p) => `Side by side, ${p.d} apart: the top of ${p.short}’s head lands ${enLoc(p.r, p.tall)}.`,
      (p) => `Head on chest or chin on head? With ${p.d} between them, ${p.short} comes up ${enDir(p.r, p.tall)}.`,
    ],
    chin: [(p) => `${p.short} comes up ${enDir(p.r, p.tall)} – with ${p.d} between them, the perfect chin rest for ${p.tall}.`],
    face: [(p) => `${p.short} comes up ${enDir(p.r, p.tall)} – in a hug (${p.d} difference), ${p.tall}’s nose is right at the top of ${p.short}’s head.`],
    shoulder: [(p) => `${p.short} comes up ${enDir(p.r, p.tall)} – with ${p.d} between them, ${p.short}’s head rests against ${p.tall}’s shoulder in a hug.`],
    low: [(p) => `${p.short} comes up ${enDir(p.r, p.tall)} – with ${p.d} between them, eye contact is easiest sitting down.`],
  },

  eyes: {
    neutral: [
      (p) => `${p.low}’s eyes are ${enLoc(p.r, p.high)}; the eye levels differ by ${p.d}.`,
      (p) => `Eye levels ${p.d} apart: ${p.low}’s eyes are ${enLoc(p.r, p.high)}.`,
    ],
    playful: [
      (p) => `Looking straight ahead, ${p.low}’s gaze lands ${enLoc(p.r, p.high)}. For eye contact: look up ${p.d}.`,
      (p) => `${p.high} looks down, ${p.low} looks up: their eyes are ${p.d} apart, and ${p.low}’s straight-ahead gaze lands ${enLoc(p.r, p.high)}.`,
    ],
    nose: [(p) => `${p.low}’s gaze lands ${enLoc(p.r, p.high)} – perfect height for a nose boop (eyes ${p.d} apart).`],
    sameNeutral: [(p) => `${p.a}’s and ${p.b}’s eyes are practically at the same height (${p.d} difference).`],
    same: [
      (p) => `Eye level, literally: ${p.a}’s and ${p.b}’s eyes are only ${p.d} apart.`,
      (p) => `Eye contact without neck strain: ${p.a}’s and ${p.b}’s eyes are just ${p.d} apart.`,
    ],
  },

  base: {
    neutral: [(p) => `${p.hi}’s penis base sits ${p.d} higher than ${p.lo}’s – that’s ${enLoc(p.r, p.lo)}.`],
    neutralNoReach: [(p) => `${p.tall}’s penis base sits ${p.d} higher than ${p.short}’s.`],
    playful: [
      (p) => `Hip to hip: ${p.tall}’s penis base sits ${p.d} higher than ${p.short}’s. Want to level it out? ${p.d} of heel for ${p.short} – or ${p.tall} bends the knees a little.`,
      (p) => `Altitude check below the belt: ${p.tall}’s penis base sits ${p.d} higher than ${p.short}’s.`,
    ],
    playfulReach: [(p) => `Pelvis to pelvis, standing: ${p.hi}’s penis base lands ${enLoc(p.r, p.lo)} – ${p.d} higher than ${p.lo}’s.`],
    sameNeutral: [(p) => `${p.a}’s and ${p.b}’s penis bases are practically at the same height (${p.d} difference).`],
    same: [
      (p) => `Aligned as if with a spirit level: ${p.a}’s and ${p.b}’s penis bases are at the same height (just ${p.d} apart).`,
      (p) => `Perfectly in line: ${p.a}’s and ${p.b}’s penis bases sit practically level (${p.d} difference).`,
    ],
  },

  penis: {
    facts: (len, girth, vol) => `${len} long${girth ? `, ${girth} girth` : ''}${vol ? `, ${vol} volume` : ''}`,
    neutral: (p) => `${p.a}, ${p.state}: ${p.facts}.`,
    playfulFacts: [
      (p) => `Straight talk on ${p.a} (${p.state}): ${p.facts}.`,
      (p) => `The naked numbers for ${p.a}, ${p.state}: ${p.facts}.`,
      (p) => `Tape measure on ${p.a} (${p.state}): ${p.facts}.`,
    ],
    object: (a, state, cmpSentence) => `Everyday comparison for ${a} (${state}) – ${cmpSentence}`,
    cmpLen: (cmp) => `Length: ${cmp}.`,
    cmpDia: (dia, cmp) => `Thickness: ${dia} diameter (calculated), ${cmp}.`,
    cmpVol: (cmp) => `Volume: ${cmp}.`,
    len: [
      (p) => `Ruler check for ${p.a} (${p.state}): ${p.len} – ${p.cmp}.`,
      (p) => `${p.a}, ${p.state}: ${p.len} – ${p.cmp}. Handy to know if there’s no ruler around.`,
      (p) => `The tape measure says ${p.len} for ${p.a} (${p.state}), so ${p.cmp}.`,
    ],
    aa: [
      (p) => `${p.a}, ${p.state}: ${p.len} – that’s ${p.n}. Fully charged.`,
      (p) => `Measured in batteries: ${p.a} (${p.state}) comes to ${p.n} (${p.len}).`,
    ],
    dia: [
      (p) => `${p.a}, ${p.state}: ${p.girth} girth, ${p.dia} diameter on paper – ${p.cmp}.${p.suffix}`,
      (p) => `Cross-section check for ${p.a} (${p.state}): ${p.girth} around, so ${p.dia} across – ${p.cmp}.${p.suffix}`,
    ],
    vol: [
      (p) => `Fill level for ${p.a} (${p.state}): ${p.vol} – ${p.cmp}.`,
      (p) => `Measuring-jug check for ${p.a} (${p.state}): ${p.vol} – ${p.cmp}.`,
    ],
    shots: [(p) => `${p.a}, ${p.state}: ${p.vol} – that’s ${p.n} on paper. Cheers!`],
  },

  penisPair: {
    sameNeutral: (p) => `${cap(p.state)}, ${p.a}’s and ${p.b}’s penises are the same length (${p.d}).`,
    neutral: (p) => `${cap(p.state)}, ${p.long}’s penis is ${p.d} longer than ${p.short}’s (${p.lenLong} vs. ${p.lenShort}).`,
    girthMore: (thick, d) => ` ${thick}’s girth is ${d} greater.`,
    girthSame: (d) => ` The girth is practically the same (${d} difference).`,
    volMore: (who, d) => ` ${who}’s volume is ${d} greater.`,
    volSame: (d) => ` The volume is practically the same (${d} difference).`,
    photo: [
      (p) => `Photo finish: ${p.state}, just ${p.d} separates ${p.a} and ${p.b}${p.long ? ` (${p.long}’s is a hair longer)` : ''} – the tape measure needs a magnifying glass.`,
    ],
    tieGirth: [(p) => `Dead heat on length (${p.state}, ${p.len}), but ${p.thick} has ${p.dg} more girth.`],
    withRef: [(p) => `${cap(p.state)}, ${p.long}’s penis is ${p.d} longer than ${p.short}’s – roughly ${p.ref}.`],
    playful: [
      (p) => `${cap(p.state)}, ${p.long} has the longer one: ${p.d} more (${p.lenLong} vs. ${p.lenShort}).${p.extra}`,
      (p) => `${cap(p.state)}, ${p.short} is ${p.d} off ${p.long}’s length (${p.lenShort} vs. ${p.lenLong}).${p.extra}`,
      (p) => `Side by side, ${p.state}: ${p.long}’s penis is ${p.d} longer than ${p.short}’s.`,
      (p) => `Rulers out: ${p.state}, it’s ${p.lenLong} for ${p.long} and ${p.lenShort} for ${p.short} – ${p.d} apart.`,
      (p) => `${p.d} difference, measured ${p.state}: ${p.long}’s is the longer one. No need for a ruler debate.`,
    ],
    mismatchNeutral: (p) => `${p.a} is shown ${p.stA} (${p.lenA}), ${p.b} ${p.stB} (${p.lenB}) – different states, so no direct length comparison.`,
    mismatch: [
      (p) => `Apples and oranges: ${p.a} is shown ${p.stA} (${p.lenA}), ${p.b} ${p.stB} (${p.lenB}). For a fair comparison, pick the same state above.`,
      (p) => `A quick note from the tape measure: ${p.lenA} (${p.a}, ${p.stA}) and ${p.lenB} (${p.b}, ${p.stB}) can’t be compared directly – only in the same state.`,
    ],
  },

  placement: {
    cmp: (longer, over, pct) => `${longer ? 'longer' : 'shorter'} than ${over ? 'over' : 'about'} ${pct} of men in the reference group`,
    neutral: (p) => `${p.a}, ${p.len} ${p.state}: ${p.cmp} (${p.source}).`,
    playful: [
      (p) => `Context, with a source: ${p.a} comes in at ${p.len} ${p.state} – ${p.cmp} (${p.source}).`,
      (p) => `Stats corner: ${p.len} ${p.state} for ${p.a} – ${p.cmp} (${p.source}).`,
      (p) => `A look at the study: ${p.len} ${p.state} for ${p.a}, so ${p.cmp} (${p.source}).`,
    ],
  },

  heightPlacement: {
    cmp: (taller, over, pct, group) => `${taller ? 'taller' : 'shorter'} than ${over ? 'over' : 'about'} ${pct} of ${group === 'men' ? 'men' : 'women'} in Germany`,
    neutral: (p) => `${p.a}, at ${p.h}, is ${p.cmp} (${p.source}).`,
    playful: [
      (p) => `Context, with a source: at ${p.h}, ${p.a} is ${p.cmp} (${p.source}).`,
      (p) => `Population check: ${p.h} for ${p.a} – ${p.cmp} (${p.source}).`,
      (p) => `If all of Germany stood in one line: ${p.a}, at ${p.h}, would be ${p.cmp} (${p.source}).`,
    ],
  },

  growth: {
    neutral: (p) => `${p.a}: ${p.flaccid} flaccid, ${p.erect} erect – plus ${p.pct} (${p.d} more).`,
    girth: (flaccid, erect, pct) => ` Girth: ${flaccid} flaccid, ${erect} erect (plus ${pct}).`,
    grower: [
      (p) => `A textbook grower: ${p.a} goes from ${p.flaccid} flaccid to ${p.erect} erect – plus ${p.pct}.`,
      (p) => `A lot happens in the switch for ${p.a}: ${p.flaccid} flaccid, ${p.erect} erect, so plus ${p.pct}. A classic grower.`,
    ],
    shower: [
      (p) => `A textbook shower: with ${p.a}, flaccid already shows almost everything – ${p.flaccid} flaccid, ${p.erect} erect, plus ${p.pct}.`,
      (p) => `What you see is what you get: ${p.flaccid} flaccid and ${p.erect} erect for ${p.a} – plus ${p.pct}. A classic shower.`,
    ],
    between: [
      (p) => `Before and after for ${p.a}: ${p.flaccid} flaccid, ${p.erect} erect – plus ${p.pct}.`,
      (p) => `State switch for ${p.a}: from ${p.flaccid} flaccid to ${p.erect} erect, a gain of ${p.pct}.`,
    ],
  },

  flip: {
    neutral: (p) => `The order flips with the state: flaccid, ${p.fl}’s penis is longer (${p.flHi} vs. ${p.flLo}); erect, ${p.er}’s is (${p.erHi} vs. ${p.erLo}).`,
    playful: [
      (p) => `Plot twist: flaccid, ${p.fl} is ahead (${p.flHi} vs. ${p.flLo}); erect, it’s ${p.er} (${p.erHi} vs. ${p.erLo}).`,
      (p) => `Hanging, ${p.fl} has the edge (${p.flHi} vs. ${p.flLo}); erect, ${p.er} does (${p.erHi} vs. ${p.erLo}) – the state makes the difference.`,
    ],
  },

  rank: {
    who: (names, val) => (names.length === 1 ? `${names[0]} with ${val}` : `${enList(names)}, tied at ${val}`),
    subset: (state, n, total) => `${state}; ${n} of ${total} people`,
    note: (state) => `Ranked within the ${state} state only; different states are not compared with each other.`,
    metric: { length: 'length', girth: 'girth', volume: 'volume' },
    allSame: (p) => `${cap(p.metric)} (${p.state}): all tied at ${p.val}.`,
    lengthNeutral: (p) => `Length (${p.state}): longest ${p.top}, shortest ${p.bottom} – ${p.d} difference.`,
    length: [
      (p) => `By length (${p.state}): longest ${p.top}, shortest ${p.bottom}. That’s ${p.d} between them.`,
      (p) => `Once around the group with the tape measure (${p.state}): longest ${p.top}, shortest ${p.bottom} – a ${p.d} spread.`,
      (p) => `Straight talk (${p.state}): longest ${p.top}, shortest ${p.bottom}.`,
    ],
    girthNeutral: (p) => `Largest girth (${p.state}): ${p.top} – spread across the group: ${p.d}.`,
    girth: [
      (p) => `Girth check for the group (${p.state}) – most: ${p.top}; spread ${p.d}.`,
      (p) => `Measured all the way around (${p.state}), largest girth: ${p.top}.`,
    ],
    volumeNeutral: (p) => `Largest volume (${p.state}): ${p.top} – spread across the group: ${p.d}.`,
    volume: [
      (p) => `Fill level of the group (${p.state}) – most: ${p.top}; spread ${p.d}.`,
      (p) => `Measuring-jug round (${p.state}), largest volume: ${p.top}.`,
    ],
  },

  feet: {
    sameNeutral: (p) => `${p.a} and ${p.b} have practically the same foot length (${p.d} difference).`,
    neutral: (p) => `${p.long}’s feet are ${p.d} longer than ${p.short}’s – about ${p.n} EU shoe sizes.`,
    same: [(p) => `Swap shoes? Go for it: ${p.a} and ${p.b} have practically the same foot length (${p.d} difference).`],
    small: [(p) => `A shoe swap might just work: only ${p.d} of foot length between ${p.long} and ${p.short} (${p.long}’s a bit longer).`],
    playful: [
      (p) => `A footnote, literally: ${p.long}’s feet are ${p.d} longer than ${p.short}’s – about ${p.n} EU shoe sizes.`,
      (p) => `Swapping shoes gets interesting: ${p.long}’s feet are ${p.d} longer than ${p.short}’s (${p.n} EU sizes) – one slips, one squeezes.`,
      (p) => `Footprints in the sand: ${p.long}’s feet are ${p.d} longer than ${p.short}’s.`,
    ],
  },

  group: {
    heightNeutral: (p) => `By height: ${p.order}. ${p.d} between ${p.tallest} and ${p.shortest}.`,
    height: [
      (p) => `Lined up like organ pipes: ${p.order} – ${p.d} from ${p.tallest} to ${p.shortest}.`,
      (p) => `Group photo set-up: ${p.tallest} at the back, ${p.shortest} up front, ${p.d} of height difference in between.`,
      (p) => `Height span of the crew: ${p.d} between ${p.tallest} and ${p.shortest}. Order: ${p.order}.`,
    ],
    tower: [
      (p) => `Stacked on top of each other, purely on paper: ${p.sum} – ${p.cmp}.`,
      (p) => `Human tower, mathematically speaking: ${p.sum} – that’s ${p.n} soccer goals (${p.goal} each) stacked up.`,
      (p) => `If everyone stood on each other’s heads (on paper only): ${p.sum} – ${p.cmp}. Please don’t try this at home.`,
    ],
    sumNeutral: (p) => `Added up (${p.states}): ${p.sum} – ${p.cmp}.`,
    sum: [
      (p) => `All laid end to end (${p.states}): ${p.sum} – ${p.cmp}.`,
      (p) => `Teamwork: together they come to ${p.sum} (${p.states}) – ${p.cmp}.`,
      (p) => `Add it all up and you get ${p.sum} (${p.states}) – ${p.cmp}. Math can be beautiful.`,
    ],
    vol: [(p) => `Together: ${p.vol} of volume (${p.state}) – ${p.cmp}. Cheers!`],
    closestNeutral: (p) => `Closest pair (${p.state}): ${p.a} and ${p.b}, ${p.d} apart.`,
    closestSame: (p) => `Same length (${p.state}): ${p.a} and ${p.b} – no measurable difference (under ${p.d}).`,
    closestPhoto: [(p) => `Photo finish of the round: ${p.state}, only ${p.d} separates ${p.a} and ${p.b}.`],
    closest: [
      (p) => `Tightest duo of the round (${p.state}): ${p.a} and ${p.b}, just ${p.d} apart.`,
      (p) => `The two closest together (${p.state}): ${p.a} and ${p.b} – ${p.d} difference.`,
    ],
  },
};

// ---------------------------------------------------------------------------------------- Français --
// Elision („de Anna“ → „d’Anna“, „que une“ → „qu’une“) und geschützte Leerzeichen setzt `finish()`.

const FR_PART: Record<CommentaryLevelId, { np: string; de: string }> = {
  crown: { np: 'le sommet du crâne', de: 'du sommet du crâne' },
  eyes: { np: 'les yeux', de: 'des yeux' },
  noseTip: { np: 'le bout du nez', de: 'du bout du nez' },
  chin: { np: 'le menton', de: 'du menton' },
  shoulder: { np: 'les épaules', de: 'des épaules' },
  nipples: { np: 'les mamelons', de: 'des mamelons' },
  navel: { np: 'le nombril', de: 'du nombril' },
  penisBase: { np: 'la base du pénis', de: 'de la base du pénis' },
  crotch: { np: 'l’entrejambe', de: 'de l’entrejambe' },
  knee: { np: 'les genoux', de: 'des genoux' },
};
const frLoc = (r: ReachPhrase, o: string) => {
  const p = FR_PART[r.level];
  const rel = r.above ? `au-dessus ${p.de}` : `sous ${p.np}`;
  return r.band === 'at' ? `au niveau ${p.de} de ${o}` : r.band === 'near' ? `juste ${rel} de ${o} (${r.d})` : `${r.d} ${rel} de ${o}`;
};
const frDir = (r: ReachPhrase, o: string) => {
  const p = FR_PART[r.level];
  const rel = r.above ? `au-dessus ${p.de}` : `sous ${p.np}`;
  return r.band === 'at' ? `à hauteur ${p.de} de ${o}` : r.band === 'near' ? `juste ${rel} de ${o} (${r.d})` : `à ${r.d} ${rel} de ${o}`;
};
/** Französische Vergleiche ohne Adjektiv-Angleichung („2,1 cm de plus qu’une carte bancaire“). */
const frRel: RelFn = (rel, np, d, size) => {
  const s = size ? ` (${size})` : '';
  switch (rel) {
    case 'about':
      return `à peu près comme ${np}${s}`;
    case 'slightlyMore':
      return `un peu plus que ${np}${s}`;
    case 'slightlyLess':
      return `un peu moins que ${np}${s}`;
    case 'more':
      return `${d} de plus que ${np}${s}`;
    case 'less':
      return `${d} de moins que ${np}${s}`;
  }
};

const frList = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}`);

const fr: CommentaryTexts = {
  state: { erect: 'en érection', flaccid: 'au repos', stretched: 'étiré' },
  mixedStates: 'états mélangés',
  list: frList,
  pct: (n) => `${n} %`,
  loc: frLoc,
  dir: frDir,
  np: {
    len: {
      'battery-aa': 'une pile AA',
      'card-id1': 'une carte bancaire',
      cd: 'le diamètre d’un CD',
      'banknote-eur10': 'un billet de 10 euros',
      'banknote-usd': 'un billet d’un dollar',
      'ruler-200': 'une règle de 20 cm',
      'ruler-300': 'une règle de 30 cm',
      a3: 'le grand côté d’une feuille A3',
    },
    diff: {
      microsd: 'la longueur d’une carte microSD',
      'coin-eur001': 'le diamètre d’une pièce de 1 centime',
      'coin-eur1': 'le diamètre d’une pièce de 1 euro',
      'coin-eur2': 'le diamètre d’une pièce de 2 euros',
      sdcard: 'la longueur d’une carte SD',
      pingpong: 'le diamètre d’une balle de ping-pong',
      'battery-aaa': 'la longueur d’une pile AAA',
      'battery-aa': 'la longueur d’une pile AA',
      'card-short': 'la largeur d’une carte bancaire',
      'card-long': 'la longueur d’une carte bancaire',
    },
    dia: {
      'battery-aa': 'une pile AA',
      pingpong: 'une balle de ping-pong',
      golfball: 'une balle de golf',
      billiard: 'une boule de billard',
      tennisball: 'une balle de tennis',
    },
    vol: {
      shot2: 'un petit verre de 2 cl',
      shot4: 'un double shot (4 cl)',
      travel: 'un flacon de voyage de 100 ml',
      glass: 'un verre de 20 cl',
      can250: 'une canette de 25 cl',
      can330: 'une canette de 33 cl',
      bottle500: 'une bouteille de 50 cl',
      bottle1000: 'une bouteille d’un litre',
    },
    hoop: 'un panier de basket',
  },
  rel: { len: frRel, dia: frRel, vol: frRel, tower: frRel },
  count: {
    aa: (n) => `${n} piles AA bout à bout`,
    shots: (n) => `${n} petits verres de 2 cl`,
    rulers: (n) => `autant que ${n} règles de 30 cm`,
  },
  diaSuffix: { 'battery-aa': ' Batterie pleine.', pingpong: ' Au service !', golfball: ' Fore !', billiard: ' Bille en tête !', tennisball: ' Au service !' },
  note: {
    heightAssumed: (names) => `Taille non indiquée pour ${names} – valeur par défaut supposée.`,
    footShoe: (names) => `Longueur de pied de ${names} estimée d’après la pointure.`,
    footModel: (names) => `Longueur de pied de ${names} : hypothèse du modèle.`,
  },

  height: {
    neutral: [
      (p) => `${p.tall} mesure ${p.d} de plus que ${p.short}.`,
      (p) => `${p.short} mesure ${p.d} de moins que ${p.tall}.`,
      (p) => `${p.tall} dépasse ${p.short} de ${p.d}.`,
    ],
    sameNeutral: [(p) => `${p.a} et ${p.b} font pratiquement la même taille (${p.d} d’écart).`],
    same: [
      (p) => `Les yeux dans les yeux, au sens propre : seulement ${p.d} entre ${p.a} et ${p.b}.`,
      (p) => `Dos à dos, il faudrait une règle comme arbitre : ${p.a} et ${p.b} n’ont que ${p.d} d’écart.`,
      (p) => `Égalité ou presque sous la toise : ${p.d} d’écart entre ${p.a} et ${p.b}.`,
    ],
    small: [
      (p) => `Presque à hauteur d’yeux : ${p.tall} ne dépasse ${p.short} que de ${p.d} – ça ne se voit que dos à dos.`,
      (p) => `${p.tall} mesure ${p.d} de plus que ${p.short} – idéal pour un câlin joue contre joue.`,
      (p) => `${p.tall} dépasse ${p.short} de ${p.d} à peine : personne n’a besoin de se hisser pour la photo.`,
    ],
    medium: [
      (p) => `${p.tall} mesure ${p.d} de plus que ${p.short} – pour se regarder dans les yeux, ${p.short} se met sur la pointe des pieds, ou ${p.tall} baisse un peu la tête.`,
      (p) => `${p.tall} dépasse ${p.short} de ${p.d} – pour le selfie à deux, c’est ${p.tall} qui tient le téléphone.`,
      (p) => `${p.tall} mesure ${p.d} de plus que ${p.short}. Un parapluie pour deux ? C’est ${p.tall} qui le tient.`,
    ],
    large: [
      (p) => `${p.tall} mesure ${p.d} de plus que ${p.short} – pour discuter les yeux dans les yeux : un petit marchepied pour ${p.short}, ou une chaise pour ${p.tall}.`,
      (p) => `${p.tall} dépasse ${p.short} de ${p.d} : l’étagère du haut, c’est pour ${p.tall} ; les portes basses, c’est plus tranquille pour ${p.short}.`,
      (p) => `${p.tall} dépasse ${p.short} de ${p.d} – s’embrasser debout devient un petit exercice pour la nuque, des deux côtés.`,
    ],
    huge: [
      (p) => `${p.tall} mesure ${p.d} de plus que ${p.short} – au concert, ${p.short} a intérêt à se placer devant ${p.tall}, pas derrière.`,
      (p) => `${p.d} d’écart, rien que ça : ${p.tall} dépasse ${p.short}. Pour se regarder dans les yeux, essayez l’escalier – ${p.short} une marche plus haut, ${p.tall} en bas.`,
      (p) => `${p.tall} dépasse ${p.short} de ${p.d} – en dansant, ${p.short} passe sous le bras de ${p.tall} sans même se baisser.`,
    ],
  },

  crown: {
    neutral: [(p) => `${p.short} arrive ${frDir(p.r, p.tall)}.`, (p) => `Le sommet du crâne de ${p.short} se trouve ${frLoc(p.r, p.tall)}.`],
    playful: [
      (p) => `Si ${p.tall} était un mètre ruban : ${p.short} arrive ${frDir(p.r, p.tall)} – ${p.d} d’écart.`,
      (p) => `Côte à côte, avec ${p.d} d’écart : le sommet du crâne de ${p.short} arrive ${frDir(p.r, p.tall)}.`,
      (p) => `Tête contre torse ou menton sur la tête ? Avec ${p.d} d’écart, ${p.short} arrive ${frDir(p.r, p.tall)}.`,
    ],
    chin: [(p) => `${p.short} arrive ${frDir(p.r, p.tall)} – avec ${p.d} d’écart, l’appui-menton idéal pour ${p.tall}.`],
    face: [(p) => `${p.short} arrive ${frDir(p.r, p.tall)} – dans un câlin (${p.d} d’écart), le nez de ${p.tall} frôle le sommet du crâne de ${p.short}.`],
    shoulder: [(p) => `${p.short} arrive ${frDir(p.r, p.tall)} – avec ${p.d} d’écart, la tête de ${p.short} se pose contre l’épaule de ${p.tall} dans un câlin.`],
    low: [(p) => `${p.short} arrive ${frDir(p.r, p.tall)} – avec ${p.d} d’écart, le plus simple pour se regarder dans les yeux est de s’asseoir.`],
  },

  eyes: {
    neutral: [
      (p) => `Les yeux de ${p.low} se trouvent ${frLoc(p.r, p.high)} ; écart de hauteur des yeux : ${p.d}.`,
      (p) => `Yeux à ${p.d} d’écart en hauteur : ceux de ${p.low} se trouvent ${frLoc(p.r, p.high)}.`,
    ],
    playful: [
      (p) => `En regardant droit devant, le regard de ${p.low} tombe ${frDir(p.r, p.high)}. Pour se regarder dans les yeux : ${p.d} plus haut.`,
      (p) => `${p.high} regarde vers le bas, ${p.low} vers le haut : ${p.d} d’écart entre leurs yeux, et droit devant, le regard de ${p.low} tombe ${frDir(p.r, p.high)}.`,
    ],
    nose: [(p) => `Le regard de ${p.low} tombe ${frDir(p.r, p.high)} – hauteur parfaite pour un bisou esquimau (yeux à ${p.d} d’écart).`],
    sameNeutral: [(p) => `Les yeux de ${p.a} et de ${p.b} sont pratiquement à la même hauteur (${p.d} d’écart).`],
    same: [
      (p) => `À hauteur d’yeux, littéralement : les yeux de ${p.a} et de ${p.b} ne sont qu’à ${p.d} d’écart.`,
      (p) => `Contact visuel sans torticolis : ${p.d} seulement entre les yeux de ${p.a} et ceux de ${p.b}.`,
    ],
  },

  base: {
    neutral: [(p) => `La base du pénis de ${p.hi} se situe ${p.d} plus haut que celle de ${p.lo}, soit ${frLoc(p.r, p.lo)}.`],
    neutralNoReach: [(p) => `La base du pénis de ${p.tall} se situe ${p.d} plus haut que celle de ${p.short}.`],
    playful: [
      (p) => `Hanche contre hanche : la base du pénis de ${p.tall} se situe ${p.d} plus haut que celle de ${p.short}. Pour compenser ? ${p.d} de talons pour ${p.short} – ou ${p.tall} plie un peu les genoux.`,
      (p) => `Contrôle d’altitude sous la ceinture : chez ${p.tall}, la base du pénis se situe ${p.d} plus haut que chez ${p.short}.`,
    ],
    playfulReach: [(p) => `Bassin contre bassin, debout : la base du pénis de ${p.hi} arrive ${frDir(p.r, p.lo)} – ${p.d} plus haut que celle de ${p.lo}.`],
    sameNeutral: [(p) => `La base du pénis se trouve pratiquement à la même hauteur chez ${p.a} et ${p.b} (${p.d} d’écart).`],
    same: [
      (p) => `Comme réglé au niveau à bulle : la base du pénis est à la même hauteur chez ${p.a} et ${p.b} (${p.d} d’écart seulement).`,
      (p) => `Parfaitement dans l’axe : chez ${p.a} et ${p.b}, la base du pénis est pratiquement à la même hauteur (${p.d} d’écart).`,
    ],
  },

  penis: {
    facts: (len, girth, vol) => `${len} de long${girth ? `, ${girth} de circonférence` : ''}${vol ? `, ${vol} de volume` : ''}`,
    neutral: (p) => `${p.a}, ${p.state} : ${p.facts}.`,
    playfulFacts: [
      (p) => `Sans détour, chez ${p.a} (${p.state}) : ${p.facts}.`,
      (p) => `Les chiffres à nu chez ${p.a}, ${p.state} : ${p.facts}.`,
      (p) => `Mètre ruban posé chez ${p.a} (${p.state}) : ${p.facts}.`,
    ],
    object: (a, state, cmpSentence) => `Point de repère chez ${a} (${state}) – ${cmpSentence}`,
    cmpLen: (cmp) => `Longueur : ${cmp}.`,
    cmpDia: (dia, cmp) => `Épaisseur : ${dia} de diamètre (calculé), ${cmp}.`,
    cmpVol: (cmp) => `Volume : ${cmp}.`,
    len: [
      (p) => `Contrôle à la règle pour ${p.a} (${p.state}) : ${p.len} – ${p.cmp}.`,
      (p) => `${p.a}, ${p.state} : ${p.len} – ${p.cmp}. Pratique à savoir quand on n’a pas de règle sous la main.`,
      (p) => `Le mètre ruban annonce ${p.len} pour ${p.a} (${p.state}), soit ${p.cmp}.`,
    ],
    aa: [
      (p) => `${p.a}, ${p.state} : ${p.len}, soit ${p.n}. Batterie pleine.`,
      (p) => `En piles : ${p.a}, ${p.state}, c’est ${p.n} (${p.len}).`,
    ],
    dia: [
      (p) => `${p.a}, ${p.state} : ${p.girth} de circonférence, soit ${p.dia} de diamètre en théorie – ${p.cmp}.${p.suffix}`,
      (p) => `Coupe transversale chez ${p.a} (${p.state}) : ${p.girth} de tour, donc ${p.dia} de diamètre – ${p.cmp}.${p.suffix}`,
    ],
    vol: [
      (p) => `Niveau de remplissage chez ${p.a} (${p.state}) : ${p.vol} – ${p.cmp}.`,
      (p) => `Verre doseur à la main, chez ${p.a} (${p.state}) : ${p.vol} – ${p.cmp}.`,
    ],
    shots: [(p) => `${p.a}, ${p.state} : ${p.vol}, soit ${p.n} en théorie. Tchin-tchin !`],
  },

  penisPair: {
    sameNeutral: (p) => `${cap(p.state)}, le pénis de ${p.a} et celui de ${p.b} ont la même longueur (${p.d}).`,
    neutral: (p) => `${cap(p.state)}, le pénis de ${p.long} mesure ${p.d} de plus que celui de ${p.short} (${p.lenLong} contre ${p.lenShort}).`,
    girthMore: (thick, d) => ` Côté circonférence, ${d} de plus chez ${thick}.`,
    girthSame: (d) => ` La circonférence est pratiquement identique (${d} d’écart).`,
    volMore: (who, d) => ` Côté volume, ${d} de plus chez ${who}.`,
    volSame: (d) => ` Le volume est pratiquement identique (${d} d’écart).`,
    photo: [
      (p) => `Photo-finish : ${p.state}, à peine ${p.d} entre ${p.a} et ${p.b}${p.long ? ` (un poil plus long chez ${p.long})` : ''} – le mètre ruban a besoin d’une loupe.`,
    ],
    tieGirth: [(p) => `Égalité sur la longueur (${p.state}, ${p.len}), mais côté circonférence, ${p.dg} de plus chez ${p.thick}.`],
    withRef: [(p) => `${cap(p.state)}, le pénis de ${p.long} mesure ${p.d} de plus que celui de ${p.short} – à peu près ${p.ref}.`],
    playful: [
      (p) => `${cap(p.state)}, c’est ${p.long} qui a le plus long : ${p.d} de plus (${p.lenLong} contre ${p.lenShort}).${p.extra}`,
      (p) => `${cap(p.state)}, il manque ${p.d} à ${p.short} pour égaler ${p.long} (${p.lenShort} contre ${p.lenLong}).${p.extra}`,
      (p) => `Côte à côte, ${p.state} : le pénis de ${p.long} mesure ${p.d} de plus que celui de ${p.short}.`,
      (p) => `Sortez les règles : ${p.state}, c’est ${p.lenLong} chez ${p.long} et ${p.lenShort} chez ${p.short} – ${p.d} d’écart.`,
      (p) => `${p.d} d’écart, mesuré ${p.state} : c’est chez ${p.long} que c’est plus long. Pas de quoi lancer un débat de règles.`,
    ],
    mismatchNeutral: (p) => `${p.a} : ${p.stA} (${p.lenA}) ; ${p.b} : ${p.stB} (${p.lenB}) – états différents, donc pas de comparaison directe des longueurs.`,
    mismatch: [
      (p) => `Comparer des pommes et des poires : ${p.lenA} chez ${p.a} (${p.stA}), ${p.lenB} chez ${p.b} (${p.stB}). Pour une comparaison équitable, choisissez le même état ci-dessus.`,
      (p) => `Petite remarque du mètre ruban : ${p.lenA} (${p.a}, ${p.stA}) et ${p.lenB} (${p.b}, ${p.stB}) ne se comparent pas directement – seulement dans le même état.`,
    ],
  },

  placement: {
    cmp: (longer, over, pct) => `un pénis plus ${longer ? 'long' : 'court'} que celui ${over ? 'de plus de' : 'd’environ'} ${pct} des hommes du groupe de référence`,
    neutral: (p) => `${p.a}, ${p.len} ${p.state} : ${p.cmp} (${p.source}).`,
    playful: [
      (p) => `Mise en perspective, source à l’appui : chez ${p.a}, ${p.len} ${p.state} – ${p.cmp} (${p.source}).`,
      (p) => `Le coin des stats : ${p.a} affiche ${p.len} ${p.state} – ${p.cmp} (${p.source}).`,
      (p) => `Coup d’œil à l’étude : ${p.len} ${p.state} chez ${p.a}, soit ${p.cmp} (${p.source}).`,
    ],
  },

  heightPlacement: {
    // Accord selon le groupe (hommes : « plus grand », femmes : « plus grande ») ; élision « qu’environ » par finishText
    cmp: (taller, over, pct, group) => {
      const w = group === 'women';
      const adj = taller ? (w ? 'grande' : 'grand') : w ? 'petite' : 'petit';
      return `plus ${adj} que ${over ? 'plus de' : 'environ'} ${pct} des ${w ? 'femmes' : 'hommes'} en Allemagne`;
    },
    neutral: (p) => `${p.a}, avec ${p.h}, est ${p.cmp} (${p.source}).`,
    playful: [
      (p) => `Mise en perspective, source à l’appui : avec ${p.h}, ${p.a} est ${p.cmp} (${p.source}).`,
      (p) => `Le coin des stats : ${p.h} pour ${p.a} – ${p.cmp} (${p.source}).`,
      (p) => `Si toute l’Allemagne se tenait en rang : ${p.a}, avec ${p.h}, serait ${p.cmp} (${p.source}).`,
    ],
  },

  growth: {
    neutral: (p) => `${p.a} : ${p.flaccid} au repos, ${p.erect} en érection – soit +${p.pct} (${p.d} de plus).`,
    girth: (flaccid, erect, pct) => ` Circonférence : ${flaccid} au repos, ${erect} en érection (+${pct}).`,
    grower: [
      (p) => `Un grower dans les règles de l’art : chez ${p.a}, on passe de ${p.flaccid} au repos à ${p.erect} en érection – soit +${p.pct}.`,
      (p) => `Chez ${p.a}, le changement d’état fait beaucoup : ${p.flaccid} au repos, ${p.erect} en érection, soit +${p.pct}. Un grower classique.`,
    ],
    shower: [
      (p) => `Un shower dans les règles de l’art : chez ${p.a}, presque tout est déjà visible au repos – ${p.flaccid} au repos, ${p.erect} en érection, soit +${p.pct}.`,
      (p) => `Ce qu’on voit, c’est ce qu’on a : chez ${p.a}, ${p.flaccid} au repos et ${p.erect} en érection – soit +${p.pct}. Un shower classique.`,
    ],
    between: [
      (p) => `Avant, après chez ${p.a} : ${p.flaccid} au repos, ${p.erect} en érection – soit +${p.pct}.`,
      (p) => `Changement d’état chez ${p.a} : de ${p.flaccid} au repos à ${p.erect} en érection, soit +${p.pct}.`,
    ],
  },

  flip: {
    neutral: (p) =>
      `L’ordre s’inverse selon l’état : au repos, le pénis de ${p.fl} est plus long (${p.flHi} contre ${p.flLo}) ; en érection, c’est celui de ${p.er} (${p.erHi} contre ${p.erLo}).`,
    playful: [
      (p) => `Coup de théâtre : au repos, ${p.fl} mène (${p.flHi} contre ${p.flLo}) ; en érection, c’est ${p.er} (${p.erHi} contre ${p.erLo}).`,
      (p) => `Au repos, avantage ${p.fl} (${p.flHi} contre ${p.flLo}) ; en érection, avantage ${p.er} (${p.erHi} contre ${p.erLo}) – l’état change tout.`,
    ],
  },

  rank: {
    who: (names, val) => (names.length === 1 ? `${names[0]} avec ${val}` : `${frList(names)} ex æquo avec ${val}`),
    subset: (state, n, total) => `${state} ; ${n} personnes sur ${total}`,
    note: (state) => `Classement limité à l’état ${state} ; les états différents ne sont pas comparés entre eux.`,
    metric: { length: 'longueur', girth: 'circonférence', volume: 'volume' },
    allSame: (p) => `${cap(p.metric)} (${p.state}) : tout le groupe à égalité, avec ${p.val}.`,
    lengthNeutral: (p) => `Longueur (${p.state}) : le plus long, ${p.top} ; le plus court, ${p.bottom} – ${p.d} d’écart.`,
    length: [
      (p) => `Par ordre de longueur (${p.state}) : le plus long, ${p.top} ; le plus court, ${p.bottom}. Entre les deux, ${p.d}.`,
      (p) => `Un tour de mètre ruban dans le groupe (${p.state}) : le plus long, ${p.top} ; le plus court, ${p.bottom} – ${p.d} d’écart.`,
      (p) => `Sans détour (${p.state}) : le plus long, ${p.top} ; le plus court, ${p.bottom}.`,
    ],
    girthNeutral: (p) => `Plus grande circonférence (${p.state}) : ${p.top} – écart dans le groupe : ${p.d}.`,
    girth: [
      (p) => `Contrôle de circonférence (${p.state}) – la plus grande : ${p.top} ; écart ${p.d}.`,
      (p) => `Mesuré tout autour (${p.state}), plus grande circonférence : ${p.top}.`,
    ],
    volumeNeutral: (p) => `Plus grand volume (${p.state}) : ${p.top} – écart dans le groupe : ${p.d}.`,
    volume: [
      (p) => `Niveau de remplissage du groupe (${p.state}) – le plus élevé : ${p.top} ; écart ${p.d}.`,
      (p) => `Tournée du verre doseur (${p.state}), plus grand volume : ${p.top}.`,
    ],
  },

  feet: {
    sameNeutral: (p) => `${p.a} et ${p.b} ont pratiquement la même longueur de pied (${p.d} d’écart).`,
    neutral: (p) => `${p.long} a les pieds ${p.d} plus longs que ${p.short} – environ ${p.n} pointures européennes.`,
    same: [(p) => `Échanger ses chaussures ? Pas de problème : ${p.a} et ${p.b} ont pratiquement la même longueur de pied (${p.d} d’écart).`],
    small: [(p) => `Un échange de chaussures pourrait passer : seulement ${p.d} de longueur de pied entre ${p.long} et ${p.short} (un peu plus chez ${p.long}).`],
    playful: [
      (p) => `Note de bas de page – enfin, de pied : ${p.long} a les pieds ${p.d} plus longs que ${p.short}, environ ${p.n} pointures européennes.`,
      (p) => `Échanger ses chaussures devient sportif : ${p.long} a les pieds ${p.d} plus longs que ${p.short} (${p.n} pointures) – l’un flotte, l’autre est à l’étroit.`,
      (p) => `Traces dans le sable : ${p.long} a les pieds ${p.d} plus longs que ${p.short}.`,
    ],
  },

  group: {
    heightNeutral: (p) => `Par ordre de taille : ${p.order}. ${p.d} séparent ${p.tallest} et ${p.shortest}.`,
    height: [
      (p) => `Rangés en tuyaux d’orgue : ${p.order} – ${p.d} entre ${p.tallest} et ${p.shortest}.`,
      (p) => `Pour la photo de groupe : ${p.tallest} derrière, ${p.shortest} devant, et ${p.d} d’écart entre les deux.`,
      (p) => `Amplitude de la bande : ${p.d} entre ${p.tallest} et ${p.shortest}. Ordre : ${p.order}.`,
    ],
    tower: [
      (p) => `Empilés les uns sur les autres, sur le papier : ${p.sum} – ${p.cmp}.`,
      (p) => `Tour humaine, en théorie : ${p.sum}, soit ${p.n} buts de foot (${p.goal} chacun) empilés.`,
      (p) => `Si chacun se tenait debout sur la tête du suivant (en théorie seulement) : ${p.sum} – ${p.cmp}. À ne pas reproduire chez soi.`,
    ],
    sumNeutral: (p) => `Au total (${p.states}) : ${p.sum} – ${p.cmp}.`,
    sum: [
      (p) => `Tous mis bout à bout (${p.states}) : ${p.sum} – ${p.cmp}.`,
      (p) => `Travail d’équipe : ensemble, ça fait ${p.sum} (${p.states}) – ${p.cmp}.`,
      (p) => `Additionné, ça donne ${p.sum} (${p.states}) – ${p.cmp}. Les maths, c’est beau.`,
    ],
    vol: [(p) => `Ensemble : ${p.vol} de volume (${p.state}) – ${p.cmp}. Tchin-tchin !`],
    closestNeutral: (p) => `Duo le plus proche (${p.state}) : ${p.a} et ${p.b}, ${p.d} d’écart.`,
    closestSame: (p) => `Même longueur (${p.state}) : ${p.a} et ${p.b} – aucune différence mesurable (moins de ${p.d}).`,
    closestPhoto: [(p) => `Photo-finish de la bande : ${p.state}, seulement ${p.d} entre ${p.a} et ${p.b}.`],
    closest: [
      (p) => `Duo le plus serré de la bande (${p.state}) : ${p.a} et ${p.b}, à peine ${p.d} d’écart.`,
      (p) => `Les deux plus proches (${p.state}) : ${p.a} et ${p.b} – ${p.d} d’écart.`,
    ],
  },
};

/** Texte aller Sprachen (Deutsch = Quellsprache; gleiche Struktur per Typprüfung). */
export const COMMENTARY_TEXTS: Record<Locale, CommentaryTexts> = { de, en, fr };

/** Beschriftungen der Karte „Vergleich in Worten“. */
export const COMMENTARY_UI: Record<
  Locale,
  {
    title: string;
    tone: string;
    neutral: string;
    playful: string;
    reshuffle: string;
    hide: string;
    show: string;
    empty: string;
    hintNeutral: string;
    hintPlayful: string;
    showAll: (n: number) => string;
    showLess: string;
  }
> = {
  de: {
    title: 'Vergleich in Worten',
    tone: 'Tonfall',
    neutral: 'Sachlich',
    playful: 'Verspielt',
    reshuffle: 'Neu würfeln',
    hide: 'Sätze ausblenden',
    show: 'Sätze einblenden',
    empty: 'Wähle Modelle mit Maßen aus – dann gibt es hier etwas zu erzählen.',
    hintNeutral: 'Nur die Zahlen, sachlich formuliert.',
    hintPlayful: 'Mit Augenzwinkern – die Zahlen bleiben exakt.',
    showAll: (n) => `Alle ${n} Sätze zeigen`,
    showLess: 'Weniger zeigen',
  },
  en: {
    title: 'The comparison in words',
    tone: 'Tone',
    neutral: 'Factual',
    playful: 'Playful',
    reshuffle: 'Reshuffle',
    hide: 'Hide sentences',
    show: 'Show sentences',
    empty: 'Select models with measurements – then there’s something to tell here.',
    hintNeutral: 'Just the numbers, put plainly.',
    hintPlayful: 'With a wink – the numbers stay exact.',
    showAll: (n) => `Show all ${n} sentences`,
    showLess: 'Show fewer',
  },
  fr: {
    title: 'La comparaison en mots',
    tone: 'Ton',
    neutral: 'Factuel',
    playful: 'Espiègle',
    reshuffle: 'Relancer les dés',
    hide: 'Masquer les phrases',
    show: 'Afficher les phrases',
    empty: 'Choisissez des modèles avec des mesures – il y aura alors de quoi raconter.',
    hintNeutral: 'Rien que les chiffres, formulés sobrement.',
    hintPlayful: 'Avec un clin d’œil – les chiffres restent exacts.',
    showAll: (n) => `Afficher les ${n} phrases`,
    showLess: 'Afficher moins',
  },
};

// ------------------------------------------------------------------------------------- Feinschliff --

const NBSP = '\u00a0';
const NNBSP = '\u202f';
const FR_VOWEL = 'aeiouyàâäæéèêëîïôöœùûüAEIOUYÀÂÄÆÉÈÊËÎÏÔÖŒÙÛÜ';
const FR_ELISION = new RegExp(`(^|[\\s(])(qu|d)e (?=[${FR_VOWEL}])`, 'g');

/**
 * Typografie: geschütztes Leerzeichen zwischen Zahl und Einheit bzw. Prozentzeichen (alle Sprachen); Französisch
 * zusätzlich Elision („de Anna“ → „d’Anna“) und schmales geschütztes Leerzeichen vor ; ! ? bzw. geschütztes vor :.
 */
export function finishText(locale: Locale, s: string): string {
  let out = s.replace(/(\d) (mm|cm|m|in³|in|ft|ml|cl|l|%)(?=$|[\s.,;:!?)–])/g, `$1${NBSP}$2`);
  if (locale === 'fr') {
    out = out
      .replace(FR_ELISION, '$1$2’')
      .replace(/ ([;!?])/g, `${NNBSP}$1`)
      .replace(/ :/g, `${NBSP}:`);
  }
  return out;
}

// ------------------------------------------------------------------------------------------ Auswahl --

/** FNV-1a (32 Bit) – stabile Auswahl aus Seed und Kennung. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

interface Ctx {
  t: CommentaryTexts;
  playful: boolean;
  len: (mm: number) => string;
  long: (mm: number) => string;
  vol: (mm3: number) => string;
  /** Zahl mit einer Nachkommastelle in der Sprache der Oberfläche. */
  num: (n: number) => string;
  /** Zahl mit `decimals` Nachkommastellen in der Sprache der Oberfläche. */
  fmt: (n: number, decimals: number) => string;
  pick: <T>(list: readonly T[], key: string) => T;
}

const valid = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

/** [a, b] wenn `aFirst`, sonst [b, a]. */
function ordered<T>(a: T, b: T, aFirst: boolean): [T, T] {
  return aFirst ? [a, b] : [b, a];
}

// --------------------------------------------------------------------------------------- Zeilenbau --

function heightLines(c: Ctx, base: CommentaryPerson, others: CommentaryPerson[]): CommentaryLine[] {
  const out: CommentaryLine[] = [];
  const { t } = c;
  for (const o of others) {
    if (!valid(base.heightMm) || !valid(o.heightMm)) continue;
    const id = `height:${base.id}:${o.id}`;
    const diff = Math.abs(o.heightMm - base.heightMm);
    const assumed = [base, o].filter((p) => p.heightAssumed).map((p) => p.alias);
    const note = assumed.length ? t.note.heightAssumed(t.list(assumed)) : undefined;
    const d = c.len(diff);
    let text: string;
    let emoji: string | undefined;
    if (diff < SAME_HEIGHT_MM) {
      const p = { a: base.alias, b: o.alias, d };
      text = c.playful ? c.pick(t.height.same, id)(p) : c.pick(t.height.sameNeutral, id)(p);
      emoji = '👀';
    } else {
      const [tall, short] = ordered(o, base, o.heightMm > base.heightMm);
      const p = { tall: tall.alias, short: short.alias, d };
      const tier = diff < HEIGHT_TIERS.small ? t.height.small : diff < HEIGHT_TIERS.medium ? t.height.medium : diff < HEIGHT_TIERS.large ? t.height.large : t.height.huge;
      text = c.pick(c.playful ? tier : t.height.neutral, id)(p);
      emoji = '📏';
    }
    out.push({ id, kind: 'height', text, emoji, note, personIds: [base.id, o.id] });
  }
  return out;
}

function reachLines(c: Ctx, base: CommentaryPerson, others: CommentaryPerson[]): CommentaryLine[] {
  const out: CommentaryLine[] = [];
  const { t } = c;
  const phrase = (r: Reach): ReachPhrase => {
    const ad = Math.abs(r.offsetMm);
    return { level: r.level, band: ad <= AT_LEVEL_MM ? 'at' : ad <= NEAR_LEVEL_MM ? 'near' : 'far', above: r.offsetMm > 0, d: c.len(ad) };
  };
  for (const o of others) {
    const ids = [base.id, o.id];
    // Scheitel der kleineren Person am Körper der größeren
    if (valid(base.heightMm) && valid(o.heightMm) && Math.abs(o.heightMm - base.heightMm) >= AT_LEVEL_MM) {
      const [tall, short] = ordered(o, base, o.heightMm > base.heightMm);
      const reach = tall.levels ? reachOnLevels(tall.levels, short.heightMm!) : null;
      if (reach) {
        const id = `reach-crown:${base.id}:${o.id}`;
        const r = phrase(reach);
        const p = { tall: tall.alias, short: short.alias, d: c.len(tall.heightMm! - short.heightMm!), r };
        let pool = t.crown.playful;
        if (r.band !== 'far') {
          if (r.level === 'chin') pool = [...pool, ...t.crown.chin];
          if (r.level === 'noseTip' || r.level === 'eyes') pool = [...pool, ...t.crown.face];
          if (r.level === 'shoulder') pool = [...pool, ...t.crown.shoulder];
        }
        if (r.level === 'nipples' || r.level === 'navel') pool = [...pool, ...t.crown.low];
        out.push({ id, kind: 'reach', text: c.pick(c.playful ? pool : t.crown.neutral, id)(p), emoji: '🤗', personIds: ids });
      }
    }
    // Augenhöhe
    const eb = levelY(base, 'eyes');
    const eo = levelY(o, 'eyes');
    if (eb !== null && eo !== null) {
      const id = `reach-eyes:${base.id}:${o.id}`;
      const diff = Math.abs(eo - eb);
      if (diff <= AT_LEVEL_MM) {
        const p = { a: base.alias, b: o.alias, d: c.len(diff) };
        out.push({ id, kind: 'reach', text: c.pick(c.playful ? t.eyes.same : t.eyes.sameNeutral, id)(p), emoji: '👀', personIds: ids });
      } else {
        const [high, low] = ordered(o, base, eo > eb);
        const reach = high.levels ? reachOnLevels(high.levels, Math.min(eo, eb)) : null;
        if (reach) {
          const r = phrase(reach);
          const p = { high: high.alias, low: low.alias, d: c.len(diff), r };
          const pool = r.level === 'noseTip' && r.band !== 'far' ? [...t.eyes.playful, ...t.eyes.nose] : t.eyes.playful;
          out.push({ id, kind: 'reach', text: c.pick(c.playful ? pool : t.eyes.neutral, id)(p), emoji: '👀', personIds: ids });
        }
      }
    }
    // Penisansatz
    const bb = levelY(base, 'penisBase');
    const bo = levelY(o, 'penisBase');
    if (bb !== null && bo !== null) {
      const id = `reach-base:${base.id}:${o.id}`;
      const diff = Math.abs(bo - bb);
      if (diff < SAME_HEIGHT_MM) {
        const p = { a: base.alias, b: o.alias, d: c.len(diff) };
        out.push({ id, kind: 'reach', text: c.pick(c.playful ? t.base.same : t.base.sameNeutral, id)(p), emoji: '📐', personIds: ids });
      } else {
        const [hi, lo] = ordered(o, base, bo > bb);
        const hiY = Math.max(bo, bb);
        // Lage am Körper der anderen Person – ohne deren eigenen Penisansatz (das wäre nur der Unterschied)
        const reach = lo.levels ? reachOnLevels(lo.levels, hiY, 'penisBase') : null;
        const d = c.len(diff);
        const simple = { tall: hi.alias, short: lo.alias, d };
        let text: string;
        if (reach) {
          const full = { hi: hi.alias, lo: lo.alias, d, r: phrase(reach) };
          const pool: Fn<typeof full>[] = [...t.base.playful.map((f) => () => f(simple)), ...t.base.playfulReach];
          text = c.playful ? c.pick(pool, id)(full) : c.pick(t.base.neutral, id)(full);
        } else {
          text = c.pick(c.playful ? t.base.playful : t.base.neutralNoReach, id)(simple);
        }
        out.push({ id, kind: 'reach', text, emoji: '📐', personIds: ids });
      }
    }
  }
  return out;
}

function lengthCmp(c: Ctx, mm: number, refs: readonly { key: LengthRefKey; v: number; sized: boolean }[]): string {
  const cmp = compareTo(mm, refs, lengthTol);
  const ref = refs.find((r) => r.key === cmp.key)!;
  return c.t.rel.len(cmp.rel, c.t.np.len[cmp.key], c.len(cmp.diff), ref.sized ? c.len(cmp.ref) : null);
}

/** Länge (und Umfang) für schlaff und erigiert aus gezeigtem und zweitem Zustand; null, wenn einer fehlt. */
function erectFlaccid(pen: CommentaryPenis | null): { erect: StateMeasure; flaccid: StateMeasure } | null {
  if (!pen || !valid(pen.lengthMm)) return null;
  const by: Partial<Record<CommentaryPenisState, StateMeasure>> = { [pen.state]: { lengthMm: pen.lengthMm, girthMm: valid(pen.girthMm) ? pen.girthMm : null } };
  const o = pen.other;
  if (o && o.state !== pen.state && valid(o.lengthMm)) by[o.state] = { lengthMm: o.lengthMm, girthMm: valid(o.girthMm) ? o.girthMm : null };
  return by.erect && by.flaccid ? { erect: by.erect, flaccid: by.flaccid } : null;
}

interface StateMeasure {
  lengthMm: number;
  girthMm: number | null;
}

/** Zuwachs erigiert gegenüber schlaff in ganzen Prozent (wie angezeigt). */
function growthPct(erectMm: number, flaccidMm: number): number {
  return Math.round((erectMm / flaccidMm - 1) * 100);
}

/**
 * Richtung (größere Hälfte), „über 99,9 %“ an den Rändern und gerenderte Prozentangabe (ganze Prozent, ab 99 % eine
 * Nachkommastelle); null bei ungültigem Anteil.
 */
function placementShare(c: Ctx, fractionBelow: number): { upper: boolean; over: boolean; pct: string } | null {
  if (!Number.isFinite(fractionBelow) || fractionBelow < 0 || fractionBelow > 1) return null;
  const upper = fractionBelow >= 0.5;
  const share = upper ? fractionBelow : 1 - fractionBelow;
  const over = share > 1 - PLACEMENT_EXTREME;
  const pct = share * 100;
  const n = over ? c.fmt(100 * (1 - PLACEMENT_EXTREME), 1) : pct < 99 ? c.fmt(Math.round(pct), 0) : c.fmt(Math.round(pct * 10) / 10, 1);
  return { upper, over, pct: c.t.pct(n) };
}

/** „länger als bei etwa 89 % der Männer in der Referenzgruppe“; null bei ungültigem Anteil. */
function placementCmp(c: Ctx, fractionBelow: number): string | null {
  const s = placementShare(c, fractionBelow);
  return s ? c.t.placement.cmp(s.upper, s.over, s.pct) : null;
}

/**
 * Einordnung der Körpergröße je Person („Kai ist mit 186,0 cm größer als etwa 85 % der Männer in Deutschland (…)“) –
 * nur mit angegebener Körpergröße, gültigem Anteil, Quelle und Gruppe; Ränder wie beim Penis („über 99,9 %“).
 */
function heightPlacementLines(c: Ctx, persons: readonly CommentaryPerson[]): CommentaryLine[] {
  const out: CommentaryLine[] = [];
  const { t } = c;
  for (const p of persons) {
    const hp = p.heightPlacement;
    if (!hp || !valid(p.heightMm) || p.heightAssumed || (hp.group !== 'men' && hp.group !== 'women')) continue;
    const source = hp.source.trim();
    const s = placementShare(c, hp.fractionBelow);
    if (!s || !source) continue;
    const id = `height-placement:${p.id}`;
    const params = { a: p.alias, h: c.len(p.heightMm), cmp: t.heightPlacement.cmp(s.upper, s.over, s.pct, hp.group), source };
    out.push({ id, kind: 'height', text: c.playful ? c.pick(t.heightPlacement.playful, id)(params) : t.heightPlacement.neutral(params), emoji: '📚', personIds: [p.id] });
  }
  return out;
}

/** Umfangssatz für ein Paar (mit führendem Leerzeichen) oder leer. */
function girthClause(c: Ctx, a: CommentaryPerson, b: CommentaryPerson): string {
  const ga = a.penis?.girthMm;
  const gb = b.penis?.girthMm;
  if (!valid(ga) || !valid(gb)) return '';
  const dg = Math.abs(gb - ga);
  return dg < SAME_LENGTH_MM ? c.t.penisPair.girthSame(c.len(dg)) : c.t.penisPair.girthMore(gb > ga ? b.alias : a.alias, c.len(dg));
}

/** Volumensatz für ein Paar (mit führendem Leerzeichen) oder leer. */
function volumeClause(c: Ctx, a: CommentaryPerson, b: CommentaryPerson): string {
  const va = a.penis?.volumeMm3;
  const vb = b.penis?.volumeMm3;
  if (!valid(va) || !valid(vb)) return '';
  const dv = Math.abs(vb - va);
  return dv < SAME_VOLUME_MM3 ? c.t.penisPair.volSame(c.vol(dv)) : c.t.penisPair.volMore(vb > va ? b.alias : a.alias, c.vol(dv));
}

/**
 * Penis-Zeilen, direkte Aussagen zuerst: Maße je Person, Unterschied zur Bezugsperson (gleicher Zustand),
 * Einordnung in die Referenzstudie, Zuwachs schlaff → erigiert, Reihenfolgewechsel im Paar; danach je Person
 * ein Alltagsvergleich.
 */
function penisLines(c: Ctx, base: CommentaryPerson, persons: readonly CommentaryPerson[]): CommentaryLine[] {
  const { t } = c;
  const facts: CommentaryLine[] = [];
  const places: CommentaryLine[] = [];
  const growths: CommentaryLine[] = [];
  const objects: CommentaryLine[] = [];
  const singleRefs = LENGTH_REFS.filter((r) => r.key !== 'a3' && r.key !== 'ruler-300');
  for (const p of persons) {
    const pen = p.penis;
    if (!pen || !valid(pen.lengthMm)) continue;
    const id = `penis:${p.id}`;
    const girth = valid(pen.girthMm) ? pen.girthMm : null;
    const vol = valid(pen.volumeMm3) ? pen.volumeMm3 : null;
    const state = t.state[pen.state];
    const len = c.len(pen.lengthMm);
    const params = { a: p.alias, state, len, girth: girth ? c.len(girth) : '', vol: vol ? c.vol(vol) : '', cmp: '', dia: '', n: '', suffix: '', facts: '' };
    params.facts = t.penis.facts(params.len, params.girth, params.vol);
    // 1. Die nackten Zahlen
    facts.push({ id, kind: 'penis', text: c.playful ? c.pick(t.penis.playfulFacts, `${id}:facts`)(params) : t.penis.neutral(params), emoji: '📏', personIds: [p.id] });

    // 2. Einordnung in die Referenzstudie (nur, wenn der Aufrufer sie liefert)
    const pl = pen.placement;
    const source = pl?.source.trim();
    const cmp = pl && source ? placementCmp(c, pl.fractionBelow) : null;
    if (cmp && source) {
      const pid = `penis-placement:${p.id}`;
      const pp = { a: p.alias, state, len, cmp, source };
      places.push({ id: pid, kind: 'penis', text: c.playful ? c.pick(t.placement.playful, pid)(pp) : t.placement.neutral(pp), emoji: '📚', personIds: [p.id] });
    }

    // 3. Zuwachs schlaff → erigiert
    const ef = erectFlaccid(pen);
    if (ef && ef.erect.lengthMm > ef.flaccid.lengthMm) {
      const gid = `penis-growth:${p.id}`;
      const pct = growthPct(ef.erect.lengthMm, ef.flaccid.lengthMm);
      const gp = { a: p.alias, flaccid: c.len(ef.flaccid.lengthMm), erect: c.len(ef.erect.lengthMm), pct: t.pct(c.fmt(pct, 0)), d: c.len(ef.erect.lengthMm - ef.flaccid.lengthMm) };
      let text: string;
      if (c.playful) {
        text = c.pick(pct >= GROWER_MIN_PCT ? t.growth.grower : pct <= SHOWER_MAX_PCT ? t.growth.shower : t.growth.between, gid)(gp);
      } else {
        text = t.growth.neutral(gp);
        const gf = ef.flaccid.girthMm;
        const ge = ef.erect.girthMm;
        if (gf !== null && ge !== null && ge > gf) text += t.growth.girth(c.len(gf), c.len(ge), t.pct(c.fmt(growthPct(ge, gf), 0)));
      }
      growths.push({ id: gid, kind: 'penis', text, emoji: '📈', personIds: [p.id] });
    }

    // 4. Alltagsvergleich (nachgeordnet, einer je Person)
    type Kind = 'len' | 'aa' | 'dia' | 'vol' | 'shots';
    const kinds: Kind[] = ['len'];
    if (girth) kinds.push('dia');
    if (vol) kinds.push('vol');
    if (c.playful && pen.lengthMm >= 1.2 * refDim('battery-aa', 1)) kinds.push('aa');
    if (c.playful && vol && vol >= 30_000) kinds.push('shots');
    const kind = c.pick(kinds, `${id}:kind`);
    let cmpSentence = '';
    if (kind === 'len') {
      params.cmp = lengthCmp(c, pen.lengthMm, singleRefs);
      cmpSentence = t.penis.cmpLen(params.cmp);
    } else if (kind === 'dia' && girth) {
      const dia = girth / Math.PI;
      const dc = compareTo(dia, DIAMETER_REFS, diameterTol);
      params.dia = c.len(dia);
      params.cmp = t.rel.dia(dc.rel, t.np.dia[dc.key], c.len(dc.diff), c.len(dc.ref));
      params.suffix = dc.rel === 'about' || dc.rel.startsWith('slightly') ? t.diaSuffix[dc.key] : '';
      cmpSentence = t.penis.cmpDia(params.dia, params.cmp);
    } else if (kind === 'vol' && vol) {
      const vc = compareTo(vol, VOLUME_REFS, volumeTol);
      params.cmp = t.rel.vol(vc.rel, t.np.vol[vc.key], c.vol(vc.diff), null);
      cmpSentence = t.penis.cmpVol(params.cmp);
    } else if (kind === 'aa') {
      params.n = t.count.aa(c.num(pen.lengthMm / refDim('battery-aa', 1)));
    } else if (kind === 'shots' && vol) {
      params.n = t.count.shots(c.num(vol / 20_000));
    }
    const oid = `penis-object:${p.id}`;
    const text = c.playful ? c.pick(t.penis[kind], id)(params) : t.penis.object(p.alias, state, cmpSentence);
    objects.push({ id: oid, kind: 'penis', text, emoji: '🍆', personIds: [p.id] });
  }

  // Paarweise gegenüber der Bezugsperson
  const pairs: CommentaryLine[] = [];
  const flips: CommentaryLine[] = [];
  const bp = base.penis;
  if (bp && valid(bp.lengthMm)) {
    const bef = erectFlaccid(bp);
    for (const o of persons) {
      const op = o.penis;
      if (o.id === base.id || !op || !valid(op.lengthMm)) continue;
      const ids = [base.id, o.id];
      pairs.push(pairLine(c, base, bp, o, op));
      // Reihenfolge dreht sich zwischen schlaff und erigiert?
      const oef = erectFlaccid(op);
      if (bef && oef) {
        const dFl = oef.flaccid.lengthMm - bef.flaccid.lengthMm;
        const dEr = oef.erect.lengthMm - bef.erect.lengthMm;
        if (Math.abs(dFl) >= SAME_LENGTH_MM && Math.abs(dEr) >= SAME_LENGTH_MM && dFl > 0 !== dEr > 0) {
          const fid = `penis-flip:${base.id}:${o.id}`;
          const [flHi, flLo] = ordered(oef.flaccid.lengthMm, bef.flaccid.lengthMm, dFl > 0);
          const [erHi, erLo] = ordered(oef.erect.lengthMm, bef.erect.lengthMm, dEr > 0);
          const fp = {
            fl: (dFl > 0 ? o : base).alias,
            er: (dEr > 0 ? o : base).alias,
            flHi: c.len(flHi),
            flLo: c.len(flLo),
            erHi: c.len(erHi),
            erLo: c.len(erLo),
          };
          flips.push({ id: fid, kind: 'penis', text: c.playful ? c.pick(t.flip.playful, fid)(fp) : t.flip.neutral(fp), emoji: '🔄', personIds: ids });
        }
      }
    }
  }
  return [...facts, ...pairs, ...places, ...growths, ...flips, ...objects];
}

/** Ein Paar Bezugsperson ↔ andere Person: nur im gleichen Zustand als Längenvergleich. */
function pairLine(c: Ctx, base: CommentaryPerson, bp: CommentaryPenis, o: CommentaryPerson, op: CommentaryPenis): CommentaryLine {
  const { t } = c;
  const id = `penis-pair:${base.id}:${o.id}`;
  const ids = [base.id, o.id];
  if (op.state !== bp.state) {
    const p = { a: base.alias, b: o.alias, stA: t.state[bp.state], stB: t.state[op.state], lenA: c.len(bp.lengthMm), lenB: c.len(op.lengthMm) };
    return { id, kind: 'penis', text: c.playful ? c.pick(t.penisPair.mismatch, id)(p) : t.penisPair.mismatchNeutral(p), emoji: '🍐', personIds: ids };
  }
  const state = t.state[bp.state];
  const diff = Math.abs(op.lengthMm - bp.lengthMm);
  const [long, short] = ordered(o, base, op.lengthMm > bp.lengthMm);
  const d = c.len(diff);
  const girth = girthClause(c, base, o);
  if (diff < SAME_LENGTH_MM) {
    if (!c.playful) return { id, kind: 'penis', text: t.penisPair.sameNeutral({ a: base.alias, b: o.alias, d: c.len(bp.lengthMm), state }) + girth + volumeClause(c, base, o), personIds: ids };
    // Gleich lang, aber messbar anderer Umfang
    const gb = bp.girthMm;
    const go = op.girthMm;
    if (valid(gb) && valid(go) && Math.abs(go - gb) >= SAME_LENGTH_MM) {
      const p = { state, len: c.len(bp.lengthMm), thick: (go > gb ? o : base).alias, dg: c.len(Math.abs(go - gb)) };
      return { id, kind: 'penis', text: c.pick(t.penisPair.tieGirth, id)(p), emoji: '🟰', personIds: ids };
    }
    // Gleich lang und gleich dick: kein „Fotofinish mit 0,0 cm“, sondern schlicht gleich
    return { id, kind: 'penis', text: t.penisPair.sameNeutral({ a: base.alias, b: o.alias, d: c.len(bp.lengthMm), state }) + girth, emoji: '🟰', personIds: ids };
  }
  if (c.playful && diff < PHOTO_FINISH_MM) {
    const p = { a: base.alias, b: o.alias, state, d, long: diff >= SAME_LENGTH_MM ? long.alias : null };
    return { id, kind: 'penis', text: c.pick(t.penisPair.photo, id)(p), emoji: '⏱️', personIds: ids };
  }
  const p = { long: long.alias, short: short.alias, state, d, lenLong: c.len(long.penis!.lengthMm), lenShort: c.len(short.penis!.lengthMm), ref: '', extra: girth };
  if (!c.playful) return { id, kind: 'penis', text: t.penisPair.neutral(p) + girth + volumeClause(c, base, o), personIds: ids };
  let pool = t.penisPair.playful;
  const ref = compareTo(diff, DIFF_REFS, () => 0);
  if (Math.abs(diff - ref.ref) <= DIFF_REF_TOLERANCE * ref.ref) {
    p.ref = `${t.np.diff[ref.key]} (${c.len(ref.ref)})`;
    pool = [...pool, ...t.penisPair.withRef];
  }
  return { id, kind: 'penis', text: c.pick(pool, id)(p), emoji: '↔️', personIds: ids };
}

function feetLines(c: Ctx, base: CommentaryPerson, others: CommentaryPerson[]): CommentaryLine[] {
  const out: CommentaryLine[] = [];
  const { t } = c;
  for (const o of others) {
    if (!valid(base.footLengthMm) || !valid(o.footLengthMm)) continue;
    const id = `feet:${base.id}:${o.id}`;
    const diff = Math.abs(o.footLengthMm - base.footLengthMm);
    const d = c.len(diff);
    const shoe = [base, o].filter((p) => p.footSource === 'shoeSize').map((p) => p.alias);
    const model = [base, o].filter((p) => p.footSource === 'model').map((p) => p.alias);
    const note = [shoe.length ? t.note.footShoe(t.list(shoe)) : '', model.length ? t.note.footModel(t.list(model)) : ''].filter(Boolean).join(' ') || undefined;
    let text: string;
    if (diff < SAME_FOOT_MM) {
      const p = { a: base.alias, b: o.alias, d };
      text = c.playful ? c.pick(t.feet.same, id)(p) : t.feet.sameNeutral(p);
    } else {
      const [long, short] = ordered(o, base, o.footLengthMm > base.footLengthMm);
      const p = { long: long.alias, short: short.alias, d, n: c.num(diff / EU_SIZE_MM) };
      text = c.playful ? c.pick(diff < EU_SIZE_MM ? t.feet.small : t.feet.playful, id)(p) : t.feet.neutral(p);
    }
    out.push({ id, kind: 'feet', text, emoji: '👣', note, personIds: [base.id, o.id] });
  }
  return out;
}

function groupLines(c: Ctx, persons: readonly CommentaryPerson[], baseId: string): CommentaryLine[] {
  const out: CommentaryLine[] = [];
  const { t } = c;
  // Körpergröße: Reihenfolge und Spannweite (ab drei Personen)
  const tall = persons.filter((p) => valid(p.heightMm)).sort((a, b) => b.heightMm! - a.heightMm!);
  if (tall.length >= 3) {
    const first = tall[0]!;
    const last = tall[tall.length - 1]!;
    const id = 'group-height';
    const p = { order: t.list(tall.map((x) => x.alias)), tallest: first.alias, shortest: last.alias, d: c.len(first.heightMm! - last.heightMm!) };
    const assumed = tall.filter((x) => x.heightAssumed).map((x) => x.alias);
    out.push({
      id,
      kind: 'group',
      text: c.playful ? c.pick(t.group.height, id)(p) : t.group.heightNeutral(p),
      emoji: '📸',
      note: assumed.length ? t.note.heightAssumed(t.list(assumed)) : undefined,
      personIds: tall.map((x) => x.id),
    });
  }
  // Rechnerischer Menschenturm (nur verspielt)
  if (c.playful && tall.length >= 2) {
    const id = 'group-tower';
    const sum = tall.reduce((s, x) => s + x.heightMm!, 0);
    const cmp = compareTo(sum, [{ key: 'hoop', v: HEIGHT_REFERENCES.hoopMm }], lengthTol);
    const p = {
      sum: c.long(sum),
      cmp: t.rel.tower(cmp.rel, t.np.hoop, c.long(cmp.diff), c.long(HEIGHT_REFERENCES.hoopMm)),
      n: c.num(sum / HEIGHT_REFERENCES.goalMm),
      goal: c.long(HEIGHT_REFERENCES.goalMm),
    };
    out.push({ id, kind: 'group', text: c.pick(t.group.tower, id)(p), emoji: '🗼', personIds: tall.map((x) => x.id) });
  }
  // Penis: Reihenfolge (längster/kürzester, größter Umfang, größtes Volumen), Summe der Längen, Gesamtvolumen, knappstes Paar
  const withPenis = persons.filter((p) => p.penis && valid(p.penis.lengthMm));
  out.push(...rankLines(c, withPenis, baseId));
  if (withPenis.length >= 2) {
    const id = 'group-sum';
    const sum = withPenis.reduce((s, x) => s + x.penis!.lengthMm, 0);
    const states = new Set(withPenis.map((x) => x.penis!.state));
    const stateDesc = states.size === 1 ? t.state[withPenis[0]!.penis!.state] : t.mixedStates;
    const ruler = refDim('ruler-300', 0);
    const cmp = sum > 450 ? t.count.rulers(c.num(sum / ruler)) : lengthCmpLong(c, sum);
    const p = { sum: c.long(sum), states: stateDesc, cmp };
    out.push({ id, kind: 'group', text: c.playful ? c.pick(t.group.sum, id)(p) : t.group.sumNeutral(p), emoji: '🧮', personIds: withPenis.map((x) => x.id) });

    const withVol = withPenis.filter((x) => valid(x.penis!.volumeMm3));
    if (c.playful && withVol.length >= 2 && new Set(withVol.map((x) => x.penis!.state)).size === 1) {
      const vid = 'group-volume';
      const vol = withVol.reduce((s, x) => s + x.penis!.volumeMm3!, 0);
      const vc = compareTo(vol, VOLUME_REFS, volumeTol);
      const vp = { vol: c.vol(vol), state: t.state[withVol[0]!.penis!.state], cmp: t.rel.vol(vc.rel, t.np.vol[vc.key], c.vol(vc.diff), null) };
      out.push({ id: vid, kind: 'group', text: c.pick(t.group.vol, vid)(vp), emoji: '🥂', personIds: withVol.map((x) => x.id) });
    }
  }
  // Knappstes Paar im gleichen Zustand – nur ab drei Personen im selben Zustand und nur, wenn die Bezugsperson
  // nicht beteiligt ist (deren Paare stehen schon oben).
  const byState = new Map<CommentaryPenisState, CommentaryPerson[]>();
  for (const p of withPenis) byState.set(p.penis!.state, [...(byState.get(p.penis!.state) ?? []), p]);
  let best: { a: CommentaryPerson; b: CommentaryPerson; d: number } | null = null;
  for (const group of byState.values()) {
    if (group.length < 3) continue;
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const a = group[i]!;
        const b = group[j]!;
        const d = Math.abs(a.penis!.lengthMm - b.penis!.lengthMm);
        if (!best || d < best.d) best = { a, b, d };
      }
    }
  }
  if (best && best.a.id !== baseId && best.b.id !== baseId) {
    const id = 'group-closest';
    const same = best.d < SAME_LENGTH_MM;
    const p = { a: best.a.alias, b: best.b.alias, state: t.state[best.a.penis!.state], d: c.len(same ? SAME_LENGTH_MM : best.d) };
    const pool = best.d < PHOTO_FINISH_MM ? [...t.group.closestPhoto, ...t.group.closest] : t.group.closest;
    const text = same ? t.group.closestSame(p) : c.playful ? c.pick(pool, id)(p) : t.group.closestNeutral(p);
    out.push({ id, kind: 'group', text, emoji: same ? '🟰' : '⏱️', personIds: [best.a.id, best.b.id] });
  }
  return out;
}

/** Zustände in fester Reihenfolge (Gleichstand bei der Häufigkeit ohne Bezugsperson: erigiert zuerst). */
const STATE_ORDER: readonly CommentaryPenisState[] = ['erect', 'flaccid', 'stretched'];
/** Mindestens so viele Personen im selben Zustand, damit eine Reihenfolge genannt wird. */
const RANK_MIN = 3;

/**
 * Reihenfolge in der Runde, nur innerhalb eines Zustands: dem häufigsten (bei Gleichstand der Zustand der
 * Bezugsperson, sonst erigiert → schlaff → gestreckt), ab drei Personen. Länge: längster und kürzester Wert;
 * Umfang und Volumen: größter Wert mit Spanne. Gleichauf ist, wer denselben angezeigten Wert hat.
 */
function rankLines(c: Ctx, withPenis: readonly CommentaryPerson[], baseId: string): CommentaryLine[] {
  const { t } = c;
  const byState = new Map<CommentaryPenisState, CommentaryPerson[]>();
  for (const p of withPenis) byState.set(p.penis!.state, [...(byState.get(p.penis!.state) ?? []), p]);
  const max = Math.max(0, ...[...byState.values()].map((g) => g.length));
  if (max < RANK_MIN) return [];
  const tied = STATE_ORDER.filter((s) => byState.get(s)?.length === max);
  const baseState = withPenis.find((p) => p.id === baseId)?.penis?.state;
  const state = baseState && tied.includes(baseState) ? baseState : tied[0]!;
  const group = byState.get(state)!;
  const label = t.state[state];
  const mixed = group.length < withPenis.length;

  const metrics = [
    { key: 'length', get: (p: CommentaryPerson) => p.penis!.lengthMm, fmt: c.len },
    { key: 'girth', get: (p: CommentaryPerson) => p.penis!.girthMm, fmt: c.len },
    { key: 'volume', get: (p: CommentaryPerson) => p.penis!.volumeMm3, fmt: c.vol },
  ] as const;
  const out: CommentaryLine[] = [];
  for (const m of metrics) {
    const items = group.flatMap((p) => {
      const v = m.get(p);
      return valid(v) ? [{ p, v }] : [];
    });
    if (items.length < RANK_MIN) continue;
    const id = `group-rank-${m.key}`;
    const hi = Math.max(...items.map((x) => x.v));
    const lo = Math.min(...items.map((x) => x.v));
    const hiVal = m.fmt(hi);
    const loVal = m.fmt(lo);
    const stateDesc = items.length < withPenis.length ? t.rank.subset(label, items.length, withPenis.length) : label;
    let text: string;
    if (hiVal === loVal) {
      text = t.rank.allSame({ metric: t.rank.metric[m.key], state: stateDesc, val: hiVal });
    } else {
      const names = (val: string) => items.filter((x) => m.fmt(x.v) === val).map((x) => x.p.alias);
      const p = { state: stateDesc, top: t.rank.who(names(hiVal), hiVal), bottom: t.rank.who(names(loVal), loVal), d: m.fmt(hi - lo) };
      const [neutral, playful] =
        m.key === 'length' ? [t.rank.lengthNeutral, t.rank.length] : m.key === 'girth' ? [t.rank.girthNeutral, t.rank.girth] : [t.rank.volumeNeutral, t.rank.volume];
      text = c.playful ? c.pick(playful, id)(p) : neutral(p);
    }
    // Hinweis auf andere Zustände nur einmal (an der ersten Reihenfolge-Zeile)
    out.push({ id, kind: 'group', text, emoji: '📊', note: mixed && out.length === 0 ? t.rank.note(label) : undefined, personIds: items.map((x) => x.p.id) });
  }
  return out;
}

function lengthCmpLong(c: Ctx, mm: number): string {
  const refs = LENGTH_REFS.filter((r) => r.v >= 150);
  const cmp = compareTo(mm, refs, lengthTol);
  const ref = refs.find((r) => r.key === cmp.key)!;
  return c.t.rel.len(cmp.rel, c.t.np.len[cmp.key], c.long(cmp.diff), ref.sized ? c.long(cmp.ref) : null);
}

// -------------------------------------------------------------------------------------------- Einstieg --

/**
 * Sätze zum Vergleich in der gewählten Sprache und Tonlage. Reihenfolge: Körpergröße, „reicht bis“,
 * Einordnung der Körpergröße je Person, Penis (Maße je Person, paarweise zur Bezugsperson, Einordnung in die Referenzstudie, Zuwachs schlaff →
 * erigiert, Reihenfolgewechsel, zuletzt Alltagsvergleiche), Füße, Gruppen-Fakten (Reihenfolge in der Runde
 * vor Summen). Liefert nur Zeilen, die die Daten tragen; ohne Personen eine leere Liste.
 */
export function commentary(input: CommentaryInput): CommentaryLine[] {
  const persons = input.persons;
  if (persons.length === 0) return [];
  const base = persons.find((p) => p.id === input.baselineId) ?? persons[0]!;
  const others = persons.filter((p) => p.id !== base.id);
  const tag = LOCALE_TAG[input.locale];
  const c: Ctx = {
    t: COMMENTARY_TEXTS[input.locale],
    playful: input.tone === 'playful',
    len: input.formatLength,
    long: input.formatLongLength ?? input.formatLength,
    vol: input.formatVolume,
    num: (n) => formatNumber(n, 1, tag),
    fmt: (n, decimals) => formatNumber(n, decimals, tag),
    pick: (list, key) => list[hash(`${input.seed}|${input.tone}|${key}`) % list.length]!,
  };
  const lines = [
    ...heightLines(c, base, others),
    ...reachLines(c, base, others),
    ...heightPlacementLines(c, persons),
    ...penisLines(c, base, persons),
    ...feetLines(c, base, others),
    ...groupLines(c, persons, base.id),
  ];
  return lines.map((l) => {
    const line: CommentaryLine = { id: l.id, kind: l.kind, text: finishText(input.locale, l.text), personIds: l.personIds };
    if (c.playful && l.emoji) line.emoji = l.emoji;
    if (l.note) line.note = finishText(input.locale, l.note);
    return line;
  });
}
