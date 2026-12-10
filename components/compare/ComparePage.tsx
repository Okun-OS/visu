'use client';
import { AlertTriangle, Download, FileDown, Save, Trash2 } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { computeDifferences, protocolWarnings, type CameraMode, type ComparisonItem, type DiffRow } from '@/domain/comparison/comparison';
import { defaultReferenceLayout, referenceObjects } from '@/domain/comparison/references';
import { placePoint, tipToTip } from '@/domain/comparison/arrangement';
import { applyOrder, MAX_COMPARE, moveSlot, orderByValue } from '@/domain/comparison/lineup';
import { DEFAULT_HEIGHT_MM } from '@/domain/body/proportions';
import { HANDS, handCount, handLabel, handsForDisplay } from '@/domain/comparison/hands';
import { exampleAlias, exampleContent, findExample, isExampleId } from '@/domain/measurement/examples';
import { tipPosition } from '@/domain/model/centerline';
import { withState } from '@/domain/measurement/states';
import { blendContent } from '@/domain/comparison/blend';
import { CrossSectionRings, sectionBounds, type SectionItem } from '@/rendering/parts/CrossSectionRings';
import { ReachList } from './PeopleBodies';
import { AnimationControls, type AnimPerson } from './AnimationControls';
import { PeopleStage, useReducedMotion } from './stage/PeopleStage';
import { createStageRuntime, modelTransformRef } from './stage/runtime';
import { SHOW_TURN_S, StageOverlay, usePhotoBox, useShowRunner } from './stage/ShowRunner';
import { ModelStrip } from './ModelStrip';
import { useFittedPeople, usePeopleScene, type FittedPerson, type PeopleLayout, type SceneItem } from './usePeopleScene';
import { FeetBodies, FeetCard, useFeetScene } from './FeetScene';
import { PersonList, PersonSources } from './PersonPicker';
import { LineupControls, type LineupOrder } from './LineupControls';
import { CommentaryCard } from './CommentaryCard';
import { VerificationPromo } from '@/components/verification/VerificationPromo';
import { BodyInsightsCard, type InsightPerson } from './BodyInsightsCard';
import { RoomReferences3D } from './RoomReferences';
import { EyeLevelControl, RoomRefPicker, type EyePerson } from './StandControls';
import { DOOR, exceedsDoor, roomLayout } from '@/domain/comparison/roomReferences';
import { footwearMm, sanitizeStand, walkingHeightMm } from '@/domain/comparison/stand';
import type { Bounds } from '@/rendering/parts/Scenery';
import type { CommentaryPerson } from '@/domain/comparison/commentary';
import { enteredMetrics } from '@/domain/comparison/proportions';
import { heightPlacement, type HeightPlacement } from '@/domain/statistics/population';
import { effectiveFootLength } from '@/domain/body/feet';
import { bodyRefAlias, bodyRefContent, findBodyReference, isBodyRefId } from '@/domain/measurement/bodyReferences';
import { DATASETS, SOURCES } from '@/domain/statistics/datasets';
import { datasetCompatibility, placement as studyPlacement } from '@/domain/statistics/reference';
import { useGenitalTemplate } from '@/components/model/useGenitalTemplate';
import { templateFits } from '@/rendering/template/format';
import { ReferencePicker } from '@/components/model/ReferencePicker';
import type { ProfileContent } from '@/domain/measurement/schema';
import { formatLength, formatPercent, formatVolume, lengthUnitFor, type UnitSystem } from '@/domain/units';
import { PageHeader } from '@/components/shell/PageHeader';
import { Segmented } from '@/components/ui/Segmented';
import { Switch } from '@/components/ui/Switch';
import { toast } from '@/components/ui/toast';
import { ViewerPanel } from '@/components/model/ViewerPanel';
import { computeModelData, type ModelData } from '@/components/model/useModelData';
import { downloadText, PrintDialog } from '@/components/studio/PrintDialog';
import { Label } from '@/rendering/parts/Label';
import { currentTheme, OVERLAY_SAFE_COUNT, seriesColor } from '@/rendering/palette';
import type { PlacedReference, ViewerModel } from '@/rendering/ModelViewer';
import { useCompareSelection, type CompareScene, type ModelArrangement, type StateView } from '@/state/compare';
import { useCompareAnim } from '@/state/compareAnim';
import { whatIfBody } from '@/domain/comparison/whatIf';
import type { PersonArrangement } from '@/domain/comparison/arrangement';
import { LOCALE_TAG } from '@/domain/i18n/locale';
import { useEditor } from '@/state/editor';
import { useLocale, useT } from '@/i18n';
import { useSettings } from '@/state/settings';
import { deleteComparison, listComparisons, saveComparison } from '@/storage/comparisons';
import { listProfiles } from '@/storage/profiles';

const DRAFT_ID = '__draft__';
/** Stabile leere Liste (Szenen, die gerade nicht angezeigt werden). */
const NO_PEOPLE: FittedPerson[] = [];

interface Item extends ComparisonItem {
  data: ModelData;
  color: string;
  provenance: ProfileContent['provenance'];
  /** Gewünschter Zustand nicht verfügbar (keine Maße dafür) – wird wie gespeichert gezeigt. */
  stateMissing: boolean;
  /** Inhalt wie gespeichert (für die verfügbaren Zustände). */
  stored: ProfileContent;
}

function fmtValue(row: DiffRow, v: number | null, unitSystem: UnitSystem, signed = false): string {
  if (v === null) return '–';
  const raw = row.unit === 'mm' ? formatLength(v, lengthUnitFor(unitSystem)) : row.unit === 'mm3' ? formatVolume(v, unitSystem) : formatPercent(v, 2);
  if (!signed) return raw;
  // Auf null gerundete Differenzen ohne Vorzeichen anzeigen (kein „-0,0“).
  if (/^-?0([.,]0+)?(\s|$)/.test(raw)) return '±' + raw.replace(/^-/, '');
  return v > 0 ? `+${raw}` : raw;
}

/** Deterministischer Sortierschlüssel je Runde (FNV-1a über Kennung und Rundenwert). */
function hashKey(id: string, seed: number): number {
  let h = 2166136261 ^ seed;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function fmtPct(p: number): string {
  // Prozentformat der gewählten Sprache (de/fr „7,9 %“, en „7.9%“); auf null gerundet ohne Vorzeichen.
  const r = formatPercent(p, 1);
  if (/^-?0([.,]0+)?\s?%$/.test(r)) return '±' + r.replace(/^-/, '');
  return p > 0 ? `+${r}` : r;
}

export function ComparePage() {
  const profiles = useLiveQuery(() => listProfiles(), []);
  const saved = useLiveQuery(() => listComparisons(), []);
  const sel = useCompareSelection();
  const draftContent = useEditor((s) => s.content);
  const draftAlias = useEditor((s) => s.alias);
  const draftProfileId = useEditor((s) => s.profileId);
  const unitSystem = useSettings((s) => s.unitSystem);
  const realistic = useSettings((s) => s.displayMode === 'realistic');
  const template = useGenitalTemplate(useSettings((s) => s.useTemplateModel) && realistic);
  const unit = lengthUnitFor(unitSystem);
  const t = useT();
  const tc = t.compare;
  const newPersonLabel = t.studio.page.newPerson;
  const locale = useLocale();
  const referenceList = referenceObjects(locale);
  // Startansicht passend zur gespeicherten Szene (nebeneinander von vorne, Füße von oben)
  const [view, setView] = useState<CameraMode>(() =>
    sel.scene === 'feet' ? (sel.feetLayout === 'upright' ? 'front' : sel.feetLayout === 'soles' ? 'side' : 'top') : sel.scene === 'people' && sel.peopleArrangement === 'sideBySide' ? 'front' : 'side',
  );
  const scene = sel.scene;
  const modelArr = sel.modelArrangement;
  const peopleArr = sel.peopleArrangement;
  // Bisherige Logik: „overlay“ vs. „nebeneinander“ (Spitze an Spitze ist eine Variante von nebeneinander)
  const mode: 'sideBySide' | 'overlay' = scene === 'models' && modelArr === 'overlay' ? 'overlay' : 'sideBySide';
  const [uniformPose, setUniformPose] = useState(true);
  // Überblenden A → B (0 … 1), Querschnitt-Position, Schattenriss (anonym, aufdeckbar)
  const [blendT, setBlendT] = useState(0.5);
  const [sectionPos, setSectionPos] = useState<'base' | 'mid' | 'distal'>('mid');
  const [blind, setBlind] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [blindSeed, setBlindSeed] = useState(1);
  // Ganzkörper-Vergleich: Ausschnitt (ganze Körper oder Zoom auf das Becken)
  const [peopleZoom, setPeopleZoom] = useState<'body' | 'pelvis'>('body');
  const [refs, setRefs] = useState<string[]>([]);
  // Vom Nutzer verschobene Positionen (mm); ohne Eintrag gilt die Standardreihe
  const [refPos, setRefPos] = useState<Record<string, [number, number, number]>>({});
  const [baseline, setBaseline] = useState<string>(DRAFT_ID);
  const [name, setName] = useState('');
  const [printOpen, setPrintOpen] = useState(false);
  const theme = currentTheme();
  // Animationen (nur Darstellung, nicht gespeichert)
  const [runtime] = useState(createStageRuntime);
  const [photoToken, setPhotoToken] = useState(0);
  const reduced = useReducedMotion();
  const whatIf = useCompareAnim((s) => s.whatIf);
  const overlayPeople = useCompareAnim((s) => s.overlay);
  const turntable = useCompareAnim((s) => s.turntable);
  const showState = useCompareAnim((s) => s.show);
  const sceneShot = useCompareAnim((s) => s.sceneShot);
  const egoShot = useCompareAnim((s) => s.egoShot);
  /** „Was wäre wenn“ (nur Ganzer Körper): vorübergehende Körpergröße statt der gespeicherten. */
  const withWhatIf = (id: string, content: ProfileContent): ProfileContent => {
    const h = sel.scene === 'people' ? whatIf[id] : undefined;
    return h === undefined ? content : { ...content, bodyParameters: whatIfBody(content.bodyParameters, h, DEFAULT_HEIGHT_MM) };
  };

  const items: Item[] = useMemo(() => {
    const sources: { id: string; alias: string; content: ProfileContent }[] = [];
    if (sel.includeDraft && !(draftProfileId && sel.ids.includes(draftProfileId))) {
      sources.push({ id: DRAFT_ID, alias: tc.draftAlias(draftAlias.trim() || newPersonLabel), content: draftContent });
    }
    for (const id of sel.ids) {
      if (isExampleId(id)) {
        const e = findExample(id);
        if (e) sources.push({ id, alias: exampleAlias(e, locale), content: exampleContent(e) });
        continue;
      }
      const p = profiles?.find((x) => x.id === id);
      if (p) sources.push({ id: p.id, alias: p.alias, content: p });
    }
    return sources.slice(0, MAX_COMPARE).flatMap((s, i) => {
      // Zustand je Modell (sonst Gesamteinstellung) – nur mit eingegebenen Maßen des anderen Zustands
      const want = sel.stateOverrides[s.id] ?? (sel.stateView === 'stored' ? null : sel.stateView);
      const switched = want ? withState(s.content, want) : s.content;
      const content = withWhatIf(s.id, switched ?? s.content);
      const data = computeModelData(content, 'low', { locale, lengthUnit: unit });
      if (!data.metrics || !data.meshes) return [];
      return [{ id: s.id, alias: s.alias, content, stored: s.content, metrics: data.metrics, data, color: seriesColor(i, theme), provenance: content.provenance, stateMissing: !switched }];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- withWhatIf hängt nur von whatIf und der Szene ab
  }, [sel.ids, sel.includeDraft, sel.stateView, sel.stateOverrides, profiles, draftContent, draftAlias, draftProfileId, theme, tc, locale, unit, newPersonLabel, whatIf, sel.scene]);

  const baselineId = items.some((i) => i.id === baseline) ? baseline : (items[0]?.id ?? '');
  // Referenzpersonen ohne Modell (Frauen zum Größenvergleich): nur in „Ganzer Körper“ und „Füße“
  const refItems = useMemo(
    () =>
      sel.ids
        .filter(isBodyRefId)
        .flatMap((id, j) => {
          const r = findBodyReference(id);
          if (!r) return [];
          return [{ id, alias: bodyRefAlias(r, locale), content: withWhatIf(id, bodyRefContent(r)), color: seriesColor(items.length + j, theme), sex: r.sex, hairTint: r.hairTint }];
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- withWhatIf hängt nur von whatIf und der Szene ab
    [sel.ids, locale, items.length, theme, whatIf, sel.scene],
  );
  // Alle gezeigten Personen (mit und ohne Modell) für Körper, Beschriftungen und Paarauswahl
  // „Was wäre wenn“ sichtbar kennzeichnen (Name · Zusatz)
  const markAlias = (id: string, alias: string) => (scene === 'people' && whatIf[id] !== undefined ? `${alias} · ${tc.whatIfMark}` : alias);
  const allPeople = useMemo(
    () => [...items.map((it) => ({ id: it.id, alias: markAlias(it.id, it.alias), content: it.content, color: it.color })), ...refItems.map((r) => ({ ...r, alias: markAlias(r.id, r.alias) }))],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- markAlias hängt nur von Szene, whatIf und Texten ab
    [items, refItems, scene, whatIf, tc],
  );
  const diffs = useMemo(() => computeDifferences(items, baselineId, locale), [items, baselineId, locale]);
  const warnings = useMemo(() => protocolWarnings(items, baselineId, locale), [items, baselineId, locale]);

  const spacing = Math.max(60, ...items.map((i) => Math.max(...i.metrics.crossSections.map((c) => c.heightMm), i.metrics.glansCircumferenceMm / Math.PI) + 48));

  // Paarvergleiche (Spitze an Spitze, Rücken an Rücken, gegenüber): Basis + zweite Person
  // Zweite Person: in Körper-Szenen auch eine Referenzperson ohne Modell
  const partnerPool = scene === 'models' ? items : allPeople;
  const partnerId = partnerPool.find((i) => i.id === sel.partnerId && i.id !== baselineId)?.id ?? partnerPool.find((i) => i.id !== baselineId)?.id ?? null;
  const pair: [string, string] | null = partnerId ? [baselineId, partnerId] : null;
  const pairMode =
    (scene === 'models' && (modelArr === 'tipToTip' || modelArr === 'blend')) || (scene === 'people' && peopleArr !== 'sideBySide') || (scene === 'feet' && sel.feetLayout === 'soles');
  // Schattenriss: nur Modelle, nur in Anordnungen mit einzeln erkennbaren Modellen
  const masked = blind && !revealed && scene === 'models' && modelArr !== 'blend' && modelArr !== 'sections';
  const blindLetter = useMemo(() => {
    // Zufällige, aber für diese Runde feste Reihenfolge (Position verrät nichts)
    const order = [...items].sort((a, b) => hashKey(a.id, blindSeed) - hashKey(b.id, blindSeed));
    return new Map(order.map((it, i) => [it.id, String.fromCharCode(65 + i)]));
  }, [items, blindSeed]);

  const sceneItems: SceneItem[] = useMemo(
    // Personen: echte Pose (für die Lage der Penisspitze bei „gegenüber“)
    () => [
      ...items.map((it): SceneItem => ({ id: it.id, alias: markAlias(it.id, it.alias), content: it.content, data: it.data, elevationRad: it.data.model!.elevationRad })),
      ...refItems.map((r): SceneItem => ({ id: r.id, alias: markAlias(r.id, r.alias), content: r.content, data: null, elevationRad: 0, sex: r.sex, hairTint: r.hairTint })),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- markAlias hängt nur von Szene, whatIf und Texten ab
    [items, refItems, scene, whatIf, tc],
  );
  // Ganzer Körper und Füße: dieselben angepassten Körper; Reihenfolge der Reihe und von Hand verschobene Standorte
  const fitted = useFittedPeople(sceneItems, scene !== 'models');
  const rowIds = useMemo(() => applyOrder(allPeople.map((i) => i.id), sel.personOrder), [allPeople, sel.personOrder]);
  // Während des Ziehens nur lokal (kein Schreiben in den Speicher bei jeder Bewegung), am Ende festhalten
  const [dragPos, setDragPos] = useState<{ id: string; x: number; z: number } | null>(null);
  // „Alle übereinander“: alle auf demselben Fleck (die Personen gehen bzw. gleiten dorthin)
  const overlayActive = overlayPeople && scene === 'people' && peopleArr === 'sideBySide';
  const layout: PeopleLayout = useMemo(
    () => ({
      order: sel.personOrder,
      positions: overlayActive
        ? Object.fromEntries(allPeople.map((p) => [p.id, [0, 0] as const]))
        : dragPos
          ? { ...sel.personPositions, [dragPos.id]: [dragPos.x, dragPos.z] as const }
          : sel.personPositions,
    }),
    [sel.personOrder, sel.personPositions, dragPos, overlayActive, allPeople],
  );
  const people = usePeopleScene(scene === 'people' ? fitted : NO_PEOPLE, peopleArr, pair, layout, sel.personStands);
  // Raum-Referenzen neben der Reihe (Frontansicht: rechts der Reihe; Paare/Seitenansicht: rechts des Paares)
  const room = useMemo(
    () => (scene === 'people' && people.bounds && sel.roomRefs.length ? roomLayout(sel.roomRefs, people.bounds, peopleArr === 'sideBySide' ? 'z' : 'x') : null),
    [scene, people.bounds, sel.roomRefs, peopleArr],
  );
  const peopleBounds: Bounds | null = useMemo(() => {
    const b0 = people.bounds;
    // Übereinander: Namensschilder stapeln sich über dem einen Platz – mehr Platz nach oben
    const b = b0 && overlayActive ? { min: b0.min, max: [b0.max[0], b0.max[1] + 130 * people.persons.length, b0.max[2]] as Bounds['max'] } : b0;
    const r = room?.bounds;
    if (!b || !r) return b;
    return { min: [0, 1, 2].map((k) => Math.min(b.min[k]!, r.min[k]!)) as Bounds['min'], max: [0, 1, 2].map((k) => Math.max(b.max[k]!, r.max[k]!)) as Bounds['max'] };
  }, [people.bounds, people.persons.length, room, overlayActive]);
  const feet = useFeetScene(scene === 'feet' ? fitted : NO_PEOPLE, sel.personOrder, sel.feetLayout, pair);
  const peopleLoading = scene !== 'models' && allPeople.length > 0 && fitted.length < allPeople.length;
  const canDrag = scene === 'people' && peopleArr === 'sideBySide' && !overlayActive;
  // Penis für „Vergleich in Worten“: gezeigter Zustand, anderer gespeicherter Zustand (schlaff ↔ erigiert) und – nur bei
  // passendem oder eingeschränkt passendem Messprotokoll – die Einordnung in die klinische Referenz (Veale 2015)
  const penisFacts = (it: Item): CommentaryPerson['penis'] => {
    const shown = it.content.measurementProtocol.state;
    const otherState = shown === 'erect' ? 'flaccid' : 'erect';
    const other = withState(it.stored, otherState);
    const ref = DATASETS.find((d) => d.source === 'veale2015' && d.measure === 'length' && d.protocol.state === shown);
    const compat = ref ? datasetCompatibility(ref, it.content.measurementProtocol, it.content.shape.curvatureDeg, locale) : null;
    const length = it.content.measurements.lengthMm;
    return {
      state: shown,
      lengthMm: length,
      girthMm: it.metrics.crossSections[1]?.circumferenceMm ?? null,
      volumeMm3: it.metrics.volumeModelMm3,
      ...(other && other !== it.content
        ? { other: { state: otherState, lengthMm: other.measurements.lengthMm, girthMm: other.measurements.circumferenceMidMm ?? null } }
        : {}),
      ...(ref && compat && compat.compatibility !== 'incompatible'
        ? {
            placement: {
              fractionBelow: studyPlacement(length, ref).fractionBelow,
              source:
                t.statistics.dashboard.sourceClinical(SOURCES.veale2015.shortCitation, ref.sampleSize.toLocaleString(LOCALE_TAG[locale])) +
                (compat.compatibility === 'uncertain' ? `; ${t.statistics.dashboard.partlyComparable}` : ''),
            },
          }
        : {}),
    };
  };
  // Einordnung der angegebenen Körpergröße (Mikrozensus 2025): Profile und Beispiele bei den Männern, Referenzfrauen bei
  // den Frauen; Altersgruppe nur mit eigener Altersangabe (Beispiel- und Referenzpersonen: 18–59 Jahre)
  const heightPlacements = useMemo(() => {
    const m = new Map<string, HeightPlacement>();
    for (const it of items) {
      const b = it.content.bodyParameters;
      const hp = b.heightMm !== undefined ? heightPlacement('male', b.heightMm, isExampleId(it.id) ? {} : { ageYears: b.ageYears }) : null;
      if (hp) m.set(it.id, hp);
    }
    for (const r of refItems) {
      const h = r.content.bodyParameters.heightMm;
      const hp = h !== undefined ? heightPlacement(r.sex, h) : null;
      if (hp) m.set(r.id, hp);
    }
    return m;
  }, [items, refItems]);
  const commentaryPlacement = (id: string): Pick<CommentaryPerson, 'heightPlacement'> => {
    const hp = heightPlacements.get(id);
    return hp ? { heightPlacement: { fractionBelow: hp.fractionBelow, source: hp.source[locale], group: hp.group } } : {};
  };
  // „Proportionen und Einordnung“: angepasste Körper in der Reihenfolge der Reihe
  const insightPersons: InsightPerson[] = useMemo(
    () =>
      rowIds.flatMap((id) => {
        const f = fitted.find((x) => x.id === id);
        const p = allPeople.find((x) => x.id === id);
        if (!f || !p) return [];
        const sex = refItems.find((r) => r.id === id)?.sex ?? 'male';
        return [{ id, alias: p.alias, color: p.color, sex, body: f.human.achieved, entered: enteredMetrics(f.content.bodyParameters), placement: heightPlacements.get(id) ?? null }];
      }),
    [rowIds, fitted, allPeople, refItems, heightPlacements],
  );
  // „Vergleich in Worten“: Maße im gezeigten Zustand; Körperpunkte und Modellfüße nur, wenn Körper angepasst sind
  const commentaryPersons: CommentaryPerson[] = useMemo(
    () =>
      items.map((it) => {
        const f = fitted.find((x) => x.id === it.id);
        const b = it.content.bodyParameters;
        const foot = effectiveFootLength(b);
        return {
          id: it.id,
          alias: it.alias,
          // Ohne Angabe: Standardgröße wie am Körpermodell, als Annahme gekennzeichnet
          heightMm: f ? f.heightMm : (b.heightMm ?? DEFAULT_HEIGHT_MM),
          heightAssumed: b.heightMm === undefined,
          penis: penisFacts(it),
          footLengthMm: foot ? foot.mm : f ? f.human.achieved.footLengthMm : null,
          footSource: foot ? foot.source : f ? 'model' : null,
          ...(f ? { levels: f.levels } : {}),
          ...commentaryPlacement(it.id),
        };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- penisFacts/commentaryPlacement hängen nur von locale/Texten und heightPlacements ab
    [items, fitted, locale, heightPlacements],
  );
  const commentaryAll: CommentaryPerson[] = useMemo(
    () => [
      ...commentaryPersons,
      ...(scene === 'models'
        ? []
        : refItems.map((r): CommentaryPerson => {
            const f = fitted.find((x) => x.id === r.id);
            const b = r.content.bodyParameters;
            return {
              id: r.id,
              alias: r.alias,
              heightMm: f ? f.heightMm : (b.heightMm ?? null),
              heightAssumed: false,
              penis: null,
              footLengthMm: b.footLengthMm ?? null,
              footSource: b.footLengthMm !== undefined ? 'measured' : null,
              ...(f ? { levels: f.levels } : {}),
              ...commentaryPlacement(r.id),
            };
          })),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- commentaryPlacement hängt nur von heightPlacements und locale ab
    [commentaryPersons, refItems, fitted, scene, heightPlacements, locale],
  );
  const lineupApplies = (scene === 'feet' && sel.feetLayout !== 'soles') || canDrag;
  const orderRow = (o: LineupOrder) => {
    if (o === 'selection') return sel.setPersonOrder([]);
    sel.setPersonOrder(
      orderByValue([
        ...items.map((it) => ({ id: it.id, value: o === 'height' ? (it.content.bodyParameters.heightMm ?? DEFAULT_HEIGHT_MM) : it.metrics.visibleArcLengthMm })),
        // Ohne Modell: nach Größe einsortiert, bei „nach Penislänge“ ans Ende
        ...refItems.map((r) => ({ id: r.id, value: o === 'height' ? (r.content.bodyParameters.heightMm ?? DEFAULT_HEIGHT_MM) : Number.MAX_SAFE_INTEGER })),
      ]),
    );
  };
  const moveInRow = (id: string, dir: -1 | 1) => {
    const other = rowIds[rowIds.indexOf(id) + dir];
    if (other) sel.setPersonOrder(moveSlot(rowIds, id, dir), [id, other]);
  };

  // „Auf Augenhöhe bringen“: Paar-Anordnungen – Basis und zweite Person; nebeneinander – Basis und Nachbar in der Reihe
  const eyePair = useMemo((): [EyePerson, EyePerson] | null => {
    if (scene !== 'people') return null;
    let ids: readonly [string, string] | null = null;
    if (pairMode) ids = partnerId ? [baselineId, partnerId] : null;
    else {
      const base = rowIds.includes(baselineId) ? baselineId : rowIds[0];
      const i = base ? rowIds.indexOf(base) : -1;
      const next = rowIds[i + 1] ?? rowIds[i - 1];
      ids = base && next ? [base, next] : null;
    }
    if (!ids) return null;
    const mk = (id: string): EyePerson | null => {
      const f = fitted.find((x) => x.id === id);
      const eye = f?.levels.find((l) => l.id === 'eyes');
      return f && eye ? { id, alias: f.alias, eyeMm: eye.y, stand: sanitizeStand(sel.personStands[id]) } : null;
    };
    const a = mk(ids[0]);
    const b = mk(ids[1]);
    return a && b ? [a, b] : null;
  }, [scene, pairMode, partnerId, rowIds, baselineId, fitted, sel.personStands]);
  // Sachlicher Hinweis je Person: passt mit Schuhen (ohne Podest) nicht aufrecht durch den lichten Türdurchgang
  const doorHints =
    scene === 'people' && sel.roomRefs.includes('door')
      ? people.persons
          .filter((p) => exceedsDoor(walkingHeightMm(p.heightMm, p.stand)))
          .map((p) => tc.doorNoFit(p.alias, formatLength(walkingHeightMm(p.heightMm, p.stand), unit), formatLength(DOOR.clearHeightMm, unit), footwearMm(p.stand) > 0))
      : [];

  // Animationen: Tür neben der Reihe (Frontansicht), Paar wie „Auf Augenhöhe“, Show
  const doorSlot = room && room.axis === 'z' ? room.slots.find((sl) => sl.ids.includes('door')) : undefined;
  const door = useMemo(() => (doorSlot ? { x: doorSlot.center[0], z: doorSlot.center[2] } : null), [doorSlot]);
  const animPair: [string, string] | null = eyePair ? [eyePair[0].id, eyePair[1].id] : null;
  const animPersons: AnimPerson[] = people.persons.flatMap((p) => {
    const it = allPeople.find((x) => x.id === p.id);
    if (!it) return [];
    // Gespeicherte Größe (ohne „Was wäre wenn“)
    const ref = findBodyReference(p.id);
    const stored = items.find((x) => x.id === p.id)?.stored ?? (ref ? bodyRefContent(ref) : null);
    return [{ id: p.id, alias: it.alias, color: it.color, heightMm: p.heightMm, baseHeightMm: stored?.bodyParameters.heightMm ?? DEFAULT_HEIGHT_MM }];
  });
  useShowRunner({
    reduced,
    extremes: () => {
      if (people.persons.length < 2) return null;
      const byH = [...people.persons].sort((a, b) => b.heightMm - a.heightMm);
      return [byH[0]!.id, byH[byH.length - 1]!.id];
    },
    sortByHeight: () => orderRow('height'),
  });
  const takePhoto = usePhotoBox(() => {
    setPhotoToken((n) => n + 1);
    // Show endet mit dem Foto
    if (useCompareAnim.getState().show?.prompt) window.setTimeout(() => useCompareAnim.getState().setShow(null), 900);
  }, reduced);
  const startShow = () => {
    const st = useCompareAnim.getState();
    st.setEgo(null);
    st.stopScene();
    st.setFlag('overlay', false);
    if (peopleArr !== 'sideBySide') sel.setView({ peopleArrangement: 'sideBySide' });
    setView('front');
    setPeopleZoom('body');
    st.setShow({ index: 0, token: Date.now(), board: false, prompt: false });
  };
  // Szene verlassen: Animationen beenden
  useEffect(() => {
    if (scene === 'people') return;
    const st = useCompareAnim.getState();
    if (st.scene || st.egoId || st.show || st.turntable) {
      st.setShow(null);
      st.stopScene();
      st.setEgo(null);
      st.setFlag('turntable', false);
    }
  }, [scene]);

  const hand = sel.hands === 'off' ? null : HANDS[sel.hands];
  const numFmt = useMemo(() => new Intl.NumberFormat(LOCALE_TAG[locale], { maximumFractionDigits: 2, minimumFractionDigits: 2 }), [locale]);
  const handFormat = useMemo(() => (n: number) => numFmt.format(handsForDisplay(n)), [numFmt]);

  const baseModel = (it: Item): ViewerModel => ({
    key: it.id,
    meshes: it.data.meshes!,
    metrics: it.metrics,
    skin: it.content.appearance.skinTone,
    // Am ganzen Körper immer die echte Pose (schlaff hängend); sonst wahlweise einheitlich waagerecht
    elevationRad: uniformPose && scene !== 'people' ? 0 : it.data.model!.elevationRad,
    // Wachsen/Schrumpfen bei Zustands- oder Maßwechsel, Erscheinen aus der Basis
    animate: true,
  });

  let viewerModels: ViewerModel[];
  let tipLabels: { key: string; alias: string; x: number }[] = [];
  const uprightLabels: { key: string; alias: string; x: number }[] = [];
  let sectionItems: SectionItem[] = [];
  let blendInfo: { a: Item; b: Item; data: ModelData } | null = null;
  // Im Schattenriss werden Modelle in zufälliger Reihenfolge und ohne Namen gezeigt
  const ordered = masked ? [...items].sort((x, y) => blindLetter.get(x.id)!.localeCompare(blindLetter.get(y.id)!)) : items;
  const shownAlias = (it: Item) => (masked ? blindLetter.get(it.id)! : it.alias);
  if (scene === 'feet') {
    // Fußvergleich: nur Füße, keine Modelle
    viewerModels = [];
  } else if (scene === 'people') {
    viewerModels = people.persons.flatMap((p) => {
      const it = items.find((x) => x.id === p.id);
      if (!it) return [];
      return [
        {
          ...baseModel(it),
          offset: placePoint(p.placement, p.anchor),
          yaw: p.placement.yaw,
          showDimensions: false,
          appearance: it.content.appearance,
          // Folgt dem Becken, wenn die Person geht (Animation)
          transformRef: modelTransformRef(runtime, p.id),
          ...(overlayActive ? { tint: it.color, opacity: 0.45 } : {}),
        },
      ];
    });
  } else if (modelArr === 'tipToTip' && pair) {
    const a = items.find((x) => x.id === pair[0])!;
    const b = items.find((x) => x.id === pair[1])!;
    const tipX = (it: Item) => {
      const tp = tipPosition(it.data.meshes!.profile.spec);
      const e = uniformPose ? 0 : it.data.model!.elevationRad;
      return tp[0] * Math.cos(e) - tp[1] * Math.sin(e);
    };
    const [, pb] = tipToTip(tipX(a), tipX(b), 6);
    tipLabels = [
      { key: a.id, alias: a.alias, x: tipX(a) / 2 },
      { key: b.id, alias: b.alias, x: pb.x - tipX(b) / 2 },
    ];
    viewerModels = [
      { ...baseModel(a), compactLabels: true },
      { ...baseModel(b), offset: [pb.x, 0, pb.z], yaw: pb.yaw, compactLabels: true },
    ];
  } else if (modelArr === 'sections') {
    viewerModels = [];
    sectionItems = items.map((it) => {
      const cs = it.metrics.crossSections.find((c) => c.position === sectionPos) ?? it.metrics.crossSections[1]!;
      return { key: it.id, profile: it.data.meshes!.profile, sMm: cs.sMm, color: it.color };
    });
  } else if (modelArr === 'blend' && pair) {
    const a = items.find((x) => x.id === pair[0])!;
    const b = items.find((x) => x.id === pair[1])!;
    const data = computeModelData(blendContent(a.content, b.content, blendT), 'low', { locale, lengthUnit: unit });
    blendInfo = { a, b, data };
    viewerModels = [
      { ...baseModel(a), key: 'ghost-a', tint: a.color, opacity: 0.16, showDimensions: false },
      { ...baseModel(b), key: 'ghost-b', tint: b.color, opacity: 0.16, showDimensions: false },
      ...(data.meshes && data.metrics && data.model
        ? [{ key: 'blend', meshes: data.meshes, metrics: data.metrics, skin: (blendT < 0.5 ? a : b).content.appearance.skinTone, elevationRad: uniformPose ? 0 : data.model.elevationRad, compactLabels: true }]
        : []),
    ];
  } else if (modelArr === 'upright') {
    // Aufrecht nebeneinander, Basis auf dem Boden (y = 0), Abstand nach Breite
    let x = 0;
    viewerModels = ordered.map((it, i) => {
      const w = Math.max(...it.metrics.crossSections.map((c) => Math.max(c.widthMm, c.heightMm)), it.metrics.glansCircumferenceMm / Math.PI);
      if (i > 0) x += w / 2;
      const vm: ViewerModel = { ...baseModel(it), elevationRad: Math.PI / 2, offset: [x, 0, 0], compactLabels: true };
      uprightLabels.push({ key: it.id, alias: shownAlias(it), x });
      x += w / 2 + 45;
      return vm;
    });
  } else {
    viewerModels = ordered.map((it, i) => ({
      ...baseModel(it),
      offset: mode === 'overlay' ? [0, 0, 0] : view === 'top' ? [0, 0, i * spacing] : [0, -i * spacing, 0],
      ...(mode === 'overlay' ? { tint: it.color, opacity: 0.5, showDimensions: it.id === baselineId } : { compactLabels: true }),
    }));
  }
  if (masked) {
    // Ratemodus: echte Haut, aber für alle derselbe Hautton (verrät niemanden), ohne Maßbeschriftung
    viewerModels = viewerModels.map((m) => ({ ...m, skin: 't3', showDimensions: false }));
  }
  if (sel.tape && !masked && !(scene === 'models' && modelArr === 'sections')) {
    viewerModels = viewerModels.map((m) =>
      // Maßband zeigt die Länge – die zusätzliche Längenbeschriftung entfällt dann. Am ganzen Körper ohne Zahl am Penis
      // (verdeckt sonst die Sicht beim Heranzoomen); die Werte stehen in der Datenleiste.
      m.key.startsWith('ghost-')
        ? m
        : { ...m, showDimensions: false, tape: { ...(scene === 'people' ? {} : { label: formatLength(m.metrics.visibleArcLengthMm, unit) }), side: Math.abs(m.yaw ?? 0) > 1 ? -1 : 1 } },
    );
  }
  if (hand && scene === 'models' && !masked && modelArr !== 'sections') {
    viewerModels = viewerModels.map((m) => ({ ...m, handBands: { breadthMm: hand.breadthMm.mean, color: sel.hands === 'female' ? '#d9467a' : '#2f6fd6', format: handFormat } }));
  }

  const refBaseY = scene === 'people' || modelArr === 'upright' ? -80 : mode === 'overlay' || modelArr === 'tipToTip' ? -spacing : -items.length * spacing;
  const placedRefs: PlacedReference[] = useMemo(() => {
    const objs = refs.map((id) => referenceList.find((r) => r.id === id)).filter((o) => o !== undefined);
    const layout = defaultReferenceLayout(objs, refBaseY - 10);
    return objs.map((obj, i) => ({
      obj,
      position: refPos[obj.id] ?? layout[i]!,
      onMove: (p: [number, number, number]) => setRefPos((x) => ({ ...x, [obj.id]: p })),
    }));
  }, [refs, refBaseY, referenceList, refPos]);

  const nameLabels =
    scene === 'feet' ? (
      <FeetBodies persons={feet.persons} items={allPeople} unit={unit} unitSystem={unitSystem} />
    ) : scene === 'people' ? (
      <>
        <PeopleStage
          persons={people.persons}
          items={allPeople}
          unit={unit}
          runtime={runtime}
          arrangement={peopleArr}
          view={view}
          bounds={peopleBounds}
          dragId={dragPos?.id ?? null}
          door={door}
          showLabels={peopleZoom === 'body'}
          onBodyClick={() => setPeopleZoom((z) => (z === 'body' ? 'pelvis' : 'body'))}
          {...(canDrag
            ? {
                onMove: (id: string, x: number, z: number) => setDragPos({ id, x, z }),
                onMoveEnd: (id: string, x: number, z: number) => {
                  sel.setPersonPosition(id, x, z);
                  setDragPos(null);
                },
              }
            : {})}
        />
        {room && peopleZoom === 'body' && <RoomReferences3D layout={room} unit={unit} />}
      </>
    ) : modelArr === 'tipToTip' && pair ? (
      <>
        {tipLabels.map((l) => (
          <Label key={l.key} position={[l.x, -spacing * 0.6, 0]}>
            <div className="dim-label">{masked ? blindLetter.get(l.key) : l.alias}</div>
          </Label>
        ))}
      </>
    ) : modelArr === 'sections' ? (
      <CrossSectionRings items={sectionItems} />
    ) : modelArr === 'blend' ? null : modelArr === 'upright' ? (
      <>
        {uprightLabels.map((l, i) => (
          <Label key={l.key} position={[l.x, -32 - (i % 2) * 42, 0]}>
            {/* Zweizeilig (Name · Größe), in zwei Reihen versetzt – gegen Überlappung bei schmalen Modellen */}
            <div className="dim-label" style={{ whiteSpace: 'pre', textAlign: 'center' }}>
              {l.alias.replace(' · ', '\n')}
            </div>
          </Label>
        ))}
      </>
    ) : mode === 'sideBySide' ? (
      <>
        {ordered.map((it, i) => (
          <Label key={it.id} position={view === 'top' ? [-22, 0, i * spacing] : [-22, -i * spacing, 0]}>
            <div className="dim-label">{shownAlias(it)}</div>
          </Label>
        ))}
      </>
    ) : null;

  const exportCsv = () => {
    const header = [tc.csvExport.metric, tc.csvExport.unit, ...items.flatMap((i) => [i.alias, `Δ ${i.alias}`, `Δ% ${i.alias}`])];
    const rows = diffs.map((r) => [
      r.label,
      r.unit === 'mm' ? 'mm' : r.unit === 'mm3' ? 'mm³' : tc.csvExport.ratio,
      ...r.cells.flatMap((c) => [c.value?.toFixed(3) ?? '', c.diffAbs?.toFixed(3) ?? '', c.diffPct === null ? '' : (c.diffPct * 100).toFixed(2)]),
    ]);
    const csv = [header, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\n');
    downloadText(`${tc.csvExport.fileName}-${new Date().toISOString().slice(0, 10)}.csv`, '﻿' + csv, 'text/csv');
  };

  const overlayTooMany = mode === 'overlay' && items.length > OVERLAY_SAFE_COUNT;
  // Fotorealistische Vorlage: nur wenn sie zum Beschneidungsstatus passt (templateFits) und ohne Einfärbung
  const templateVariant = template?.asset.manifest.variant;
  const notTemplated =
    template && templateVariant && mode !== 'overlay'
      ? items.filter((i) => !templateFits(templateVariant, i.data.meshes!.profile.model.circumcised)).map((i) => i.alias)
      : [];

  return (
    <>
      <PageHeader title={tc.title} subtitle={tc.subtitle}>
        <button type="button" className="btn hide-mobile" onClick={exportCsv} disabled={items.length === 0}>
          <FileDown size={15} /> {tc.csv}
        </button>
        <button type="button" className="btn hide-mobile" onClick={() => setPrintOpen(true)} disabled={items.length === 0}>
          <Download size={15} /> {tc.svgPrint}
        </button>
      </PageHeader>
      <div className="page">
        <div className="compare-layout">
          <aside className="card" aria-label={tc.selection}>
            <div className="card-head">
              <h2>{tc.models}</h2>
              <span className="spacer" />
              <span className={`badge${items.length >= MAX_COMPARE ? ' warning' : ''}`} title={tc.countAria(items.length, MAX_COMPARE)} data-testid="person-count">
                {tc.count(items.length, MAX_COMPARE)}
              </span>
            </div>
            <div className="card-body">
              <PersonList
                persons={rowIds.flatMap((id) => {
                  const it = allPeople.find((i) => i.id === id);
                  return it ? [{ id, alias: it.alias, color: it.color }] : [];
                })}
                showMove={lineupApplies && allPeople.length > 1}
                onMove={moveInRow}
                onRemove={(id) => (id === DRAFT_ID ? sel.setIncludeDraft(false) : sel.toggle(id))}
                {...(scene === 'people' ? { stand: { of: (id: string) => sanitizeStand(sel.personStands[id]), set: sel.setStand, unit } } : {})}
              />
              <PersonSources
                profiles={profiles}
                ids={sel.ids}
                includeDraft={sel.includeDraft}
                full={allPeople.length >= MAX_COMPARE}
                room={MAX_COMPARE - allPeople.length}
                locale={locale}
                onToggle={sel.toggle}
                onDraft={sel.setIncludeDraft}
                onSetIds={sel.set}
              />
              <hr className="divider" />
              <div className="field">
                <span className="field-label">{tc.scene}</span>
                <Segmented<CompareScene>
                  label={tc.sceneAria}
                  full
                  value={scene}
                  onChange={(v) => {
                    sel.setView({ scene: v });
                    setView(v === 'feet' ? (sel.feetLayout === 'upright' ? 'front' : sel.feetLayout === 'soles' ? 'side' : 'top') : v === 'people' ? (peopleArr === 'sideBySide' ? 'front' : 'side') : 'side');
                  }}
                  options={[
                    { value: 'models', label: tc.sceneModels, testId: 'scene-models' },
                    { value: 'people', label: tc.scenePeople, testId: 'scene-people' },
                    { value: 'feet', label: tc.sceneFeet, testId: 'scene-feet' },
                  ]}
                />
              </div>
              {scene === 'feet' && (
                <div className="field" data-testid="feet-layout">
                  <span className="field-label">{tc.feetLayout}</span>
                  <Segmented
                    label={tc.feetLayout}
                    full
                    value={sel.feetLayout}
                    onChange={(v) => {
                      sel.setView({ feetLayout: v });
                      setView(v === 'upright' ? 'front' : v === 'soles' ? 'side' : 'top');
                    }}
                    options={[
                      { value: 'upright', label: tc.feetUpright, testId: 'feet-upright' },
                      { value: 'soles', label: tc.feetSoles, testId: 'feet-soles' },
                      { value: 'grid', label: tc.feetGrid, testId: 'feet-grid' },
                    ]}
                  />
                  {sel.feetLayout === 'soles' && <span className="small muted">{tc.feetSolesHint}</span>}
                </div>
              )}
              {scene !== 'feet' && (
              <div className="field">
                <span className="field-label">{tc.arrangement}</span>
                {scene === 'models' ? (
                  <select
                    className="select input"
                    aria-label={tc.arrangementAria}
                    data-testid="arrangement"
                    value={modelArr}
                    onChange={(e) => {
                      const v = e.target.value as ModelArrangement;
                      sel.setView({ modelArrangement: v });
                      if (v === 'upright' || v === 'tipToTip' || v === 'blend') setView('side');
                      if (v === 'sections') setView('front');
                    }}
                  >
                    <option value="upright">{tc.upright}</option>
                    <option value="sideBySide">{tc.stacked}</option>
                    <option value="overlay">{tc.overlay}</option>
                    <option value="tipToTip">{tc.tipToTip}</option>
                    <option value="blend">{tc.blend}</option>
                    <option value="sections">{tc.sections}</option>
                  </select>
                ) : (
                  <select
                    className="select input"
                    aria-label={tc.arrangementAria}
                    data-testid="arrangement"
                    value={peopleArr}
                    onChange={(e) => {
                      const v = e.target.value as PersonArrangement;
                      sel.setView({ peopleArrangement: v });
                      setView(v === 'sideBySide' ? 'front' : 'side');
                    }}
                  >
                    <option value="sideBySide">{tc.peopleSideBySide}</option>
                    <option value="backToBack">{tc.backToBack}</option>
                    <option value="facing">{tc.facing}</option>
                  </select>
                )}
              </div>
              )}
              {lineupApplies && items.length > 1 && (
                <LineupControls
                  onOrder={orderRow}
                  onReset={sel.resetLayout}
                  canReset={Object.keys(sel.personPositions).some((id) => rowIds.includes(id))}
                  showReset={canDrag}
                  hint={scene === 'feet' ? (sel.feetLayout === 'upright' ? tc.feetUprightHint : tc.feetHint) : tc.dragHint}
                />
              )}
              {scene !== 'feet' && (
              <div className="field">
                <span className="field-label">{tc.state}</span>
                <Segmented<StateView>
                  label={tc.stateAria}
                  full
                  value={sel.stateView}
                  onChange={(v) => sel.setView({ stateView: v, stateOverrides: {} })}
                  options={[
                    { value: 'stored', label: tc.stateStored },
                    { value: 'erect', label: tc.stateErect },
                    { value: 'flaccid', label: tc.stateFlaccid },
                  ]}
                />
              </div>
              )}
              {scene === 'people' && (
                <div className="field">
                  <span className="field-label">{tc.zoom}</span>
                  <Segmented
                    label={tc.zoom}
                    full
                    value={peopleZoom}
                    onChange={setPeopleZoom}
                    options={[
                      { value: 'body', label: tc.zoomBody },
                      { value: 'pelvis', label: tc.zoomPelvis },
                    ]}
                  />
                  <span className="small muted">{tc.zoomHint}</span>
                </div>
              )}
              {scene === 'people' && (
                <div className="field stand-section" data-testid="stand-section">
                  <span className="field-label">{tc.standSection}</span>
                  <span className="small muted">{tc.standListHint}</span>
                  <EyeLevelControl pair={eyePair} unit={unit} onApply={(r) => eyePair && sel.setStands({ [eyePair[0].id]: r.stands[0], [eyePair[1].id]: r.stands[1] })} />
                </div>
              )}
              {scene === 'people' && <RoomRefPicker selected={sel.roomRefs} onChange={sel.setRoomRefs} unit={unit} />}
              {scene === 'people' && (
                <AnimationControls
                  persons={animPersons}
                  pair={animPair}
                  canDoor={!!door && peopleArr === 'sideBySide'}
                  unit={unit}
                  reduced={reduced}
                  showAvailable={people.persons.length > 0}
                  onShowStart={startShow}
                  onPhoto={takePhoto}
                />
              )}
              {scene !== 'feet' && <Switch label={tc.tape} checked={sel.tape} onChange={(v) => sel.setView({ tape: v })} />}
              {scene !== 'feet' && <Switch label={tc.uniformPose} checked={uniformPose} onChange={setUniformPose} />}
              <div className="field">
                <label className="field-label" htmlFor="baseline">
                  {tc.baseline}
                </label>
                <select id="baseline" className="select input" value={baselineId} onChange={(e) => setBaseline(e.target.value)}>
                  {items.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.alias}
                    </option>
                  ))}
                </select>
              </div>
              {pairMode && items.length > 1 && (
                <div className="field">
                  <label className="field-label" htmlFor="partner">
                    {tc.partner}
                  </label>
                  <select id="partner" className="select input" value={partnerId ?? ''} onChange={(e) => sel.setView({ partnerId: e.target.value })}>
                    {partnerPool
                      .filter((i) => i.id !== baselineId)
                      .map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.alias}
                        </option>
                      ))}
                  </select>
                  <span className="small muted">{tc.pairHint}</span>
                </div>
              )}
              {scene === 'models' && modelArr === 'blend' && blendInfo && (
                <div className="field" data-testid="blend-control">
                  <label className="field-label" htmlFor="blend-t">
                    {tc.blendSlider}
                  </label>
                  <input id="blend-t" type="range" min={0} max={100} step={1} value={Math.round(blendT * 100)} onChange={(e) => setBlendT(Number(e.target.value) / 100)} />
                  <div className="row small muted" style={{ justifyContent: 'space-between' }}>
                    <span>{blendInfo.a.alias}</span>
                    <span>{blendInfo.b.alias}</span>
                  </div>
                </div>
              )}
              {scene === 'models' && modelArr === 'sections' && (
                <div className="field">
                  <span className="field-label">{tc.sectionPos}</span>
                  <Segmented
                    label={tc.sectionPos}
                    full
                    value={sectionPos}
                    onChange={setSectionPos}
                    options={[
                      { value: 'base', label: tc.sectionPosLabels.base },
                      { value: 'mid', label: tc.sectionPosLabels.mid },
                      { value: 'distal', label: tc.sectionPosLabels.distal },
                    ]}
                  />
                </div>
              )}
              {scene === 'models' && modelArr !== 'blend' && modelArr !== 'sections' && (
                <div className="field" data-testid="blind-control">
                  <Switch
                    label={tc.blind}
                    checked={blind}
                    onChange={(v) => {
                      setBlind(v);
                      setRevealed(false);
                      setBlindSeed((x) => x + 1 + Math.floor(Math.random() * 1000));
                    }}
                  />
                  {blind && (
                    <div className="row" style={{ gap: 6 }}>
                      <button type="button" className="btn btn-sm" data-testid="blind-reveal" disabled={revealed} onClick={() => setRevealed(true)}>
                        {tc.blindReveal}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        onClick={() => {
                          setRevealed(false);
                          setBlindSeed((x) => x + 1 + Math.floor(Math.random() * 1000));
                        }}
                      >
                        {tc.blindNewRound}
                      </button>
                    </div>
                  )}
                  {blind && <span className="small muted">{tc.blindHint}</span>}
                </div>
              )}
              {scene === 'models' && (
                <div className="field">
                  <span className="field-label">{tc.hands}</span>
                  <Segmented
                    label={tc.handsAria}
                    full
                    value={sel.hands}
                    onChange={(v) => sel.setView({ hands: v })}
                    options={[
                      { value: 'off', label: tc.handsOff },
                      { value: 'female', label: tc.handsFemale },
                      { value: 'male', label: tc.handsMale },
                    ]}
                  />
                </div>
              )}
              {scene !== 'feet' && <ReferencePicker selected={refs} onChange={setRefs} onReset={() => setRefPos({})} />}
              <hr className="divider" />
              <div className="field">
                <label className="field-label" htmlFor="cmp-name">
                  {tc.saveComparison}
                </label>
                <div className="row" style={{ flexWrap: 'nowrap' }}>
                  <input id="cmp-name" className="input" placeholder={t.common.name} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
                  <button
                    type="button"
                    className="btn btn-icon"
                    aria-label={tc.saveComparison}
                    disabled={!name.trim() || sel.ids.length === 0}
                    title={sel.ids.length === 0 ? tc.saveOnlyStored : t.common.save}
                    onClick={async () => {
                      await saveComparison({
                        name: name.trim(),
                        profileIds: sel.ids,
                        ...(baselineId !== DRAFT_ID ? { baselineProfileId: baselineId } : {}),
                        cameraMode: view,
                        displayMode: mode,
                        referenceObjectIds: refs,
                      });
                      setName('');
                      toast.success(tc.saved);
                    }}
                  >
                    <Save size={15} />
                  </button>
                </div>
              </div>
              {(saved ?? []).length > 0 && (
                <ul className="saved-list">
                  {(saved ?? []).map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => {
                          sel.set(c.profileIds);
                          sel.setIncludeDraft(false);
                          sel.setView({ scene: 'models', modelArrangement: c.displayMode });
                          setView(c.cameraMode);
                          setRefs(c.referenceObjectIds);
                          if (c.baselineProfileId) setBaseline(c.baselineProfileId);
                        }}
                      >
                        {c.name}
                      </button>
                      <span className="small faint">{tc.modelCount(c.profileIds.length)}</span>
                      <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={tc.deleteNamed(c.name)} onClick={() => deleteComparison(c.id)}>
                        <Trash2 size={13} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </aside>

          <div className="stack" style={{ minWidth: 0 }}>
            <ViewerPanel
              models={viewerModels}
              references={scene === 'feet' ? [] : placedRefs}
              view={view}
              onViewChange={setView}
              ariaLabel={tc.viewerAria(items.length)}
              extra={nameLabels}
              refitKey={`${scene}-${peopleZoom}-${modelArr}-${peopleArr}-${sel.feetLayout}-${overlayActive ? 'overlay' : 'row'}`}
              {...(scene === 'people' ? { cameraShot: egoShot ?? sceneShot, orbitSpeed: turntable ? (2 * Math.PI) / (showState ? SHOW_TURN_S : 30) : 0, photoToken } : {})}
              {...(scene === 'people' ? { overlay: <StageOverlay results={animPersons} unit={unit} reduced={reduced} onPhoto={takePhoto} /> } : {})}
              {...(scene === 'people' && people.fitKey ? { fitKey: `${people.fitKey}|${room ? sel.roomRefs.join(',') : ''}` } : {})}
              {...(scene === 'feet' && feet.bounds
                ? { extraBounds: feet.bounds }
                : scene === 'people' && peopleBounds
                ? { extraBounds: peopleZoom === 'pelvis' && people.pelvisBounds ? people.pelvisBounds : peopleBounds }
                : scene === 'models' && modelArr === 'sections'
                  ? { extraBounds: sectionBounds(sectionItems) }
                  : scene === 'models' && modelArr === 'upright' && uprightLabels.length
                    ? // Platz für die Namen unter dem Boden
                      { extraBounds: { min: [uprightLabels[0]!.x, -110, 0], max: [uprightLabels[uprightLabels.length - 1]!.x, 0, 0] } }
                    : {})}
              height="min(64dvh, 640px)"
              fallback={<p className="muted">{tc.fallback}</p>}
            />
            {scene !== 'feet' && (
            <ModelStrip
              items={ordered.map((it) => ({ id: it.id, alias: it.alias, color: it.color, stored: it.stored, state: it.content.measurementProtocol.state, metrics: it.metrics }))}
              unit={unit}
              unitSystem={unitSystem}
              masked={masked}
              onState={(id, st) => sel.setStateFor(id, st)}
            />
            )}
            {peopleLoading && <p className="small muted">{tc.loadingBodies}</p>}
            {doorHints.length > 0 && (
              <ul className="door-hints small" data-testid="door-hint">
                {doorHints.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
            )}
            {scene === 'feet' && <FeetCard persons={feet.persons} items={allPeople} baselineId={baselineId} unit={unit} unitSystem={unitSystem} />}
            {!masked && items.length > 0 && <CommentaryCard persons={commentaryAll} baselineId={baselineId} />}
            <VerificationPromo variant="inline" place="compare" />
            {scene === 'models' && refItems.length > 0 && (
              <p className="small muted" data-testid="bodyref-models-note">
                {tc.bodyRefOnlyBodies(refItems.map((r) => r.alias).join(', '))}
              </p>
            )}
            {blendInfo && blendInfo.data.metrics && (
              <p className="small" data-testid="blend-info">
                {tc.blendInfo(
                  Math.round((1 - blendT) * 100),
                  Math.round(blendT * 100),
                  formatLength(blendInfo.data.metrics.visibleArcLengthMm, unit),
                  formatLength(blendInfo.data.metrics.crossSections[1]!.circumferenceMm, unit),
                )}
              </p>
            )}
            {scene === 'models' && modelArr === 'sections' && (
              <div className="card" data-testid="sections-card">
                <div className="card-head">
                  <h2>{tc.sections}</h2>
                  <span className="spacer" />
                  <span className="small muted">{tc.sectionPosLabels[sectionPos]}</span>
                </div>
                <div className="card-body">
                  <ul className="reach-list">
                    {items.map((it) => {
                      const cs = it.metrics.crossSections.find((c) => c.position === sectionPos) ?? it.metrics.crossSections[1]!;
                      return (
                        <li key={it.id}>
                          <span className="legend-swatch" style={{ background: it.color }} aria-hidden />
                          <strong>{it.alias}</strong>
                          <span>{tc.sectionRow(formatLength(cs.circumferenceMm, unit), formatLength(cs.widthMm, unit), formatLength(cs.heightMm, unit))}</span>
                        </li>
                      );
                    })}
                  </ul>
                  <p className="small muted">{tc.sectionsHint}</p>
                </div>
              </div>
            )}
            {masked && (
              <div className="callout info" data-testid="blind-note">
                <span className="small">{tc.blindActive}</span>
              </div>
            )}
            {template && mode === 'overlay' && <p className="small muted">{tc.templateOverlayNote}</p>}
            {sel.stateView !== 'stored' && items.some((i) => i.stateMissing) && (
              <p className="small muted" data-testid="state-missing-note">
                {tc.stateMissing(items.filter((i) => i.stateMissing).map((i) => i.alias).join(', '))}
              </p>
            )}
            {notTemplated.length > 0 && (
              <p className="small muted" data-testid="template-variant-note">
                {tc.templateVariantNote(notTemplated.join(', '))}
              </p>
            )}
            {scene === 'people' && people.persons.length > 1 && (
              <div className="card" data-testid="reach-card">
                <div className="card-head">
                  <h2>{tc.reachTitle}</h2>
                </div>
                <div className="card-body">
                  <p className="small muted">{people.persons.some((p) => p.standMm > 0) ? tc.reachIntroStand : tc.reachIntro}</p>
                  <ReachList persons={people.persons} unit={unit} baselineId={baselineId} />
                </div>
              </div>
            )}
            {scene === 'people' && insightPersons.length > 0 && <BodyInsightsCard persons={insightPersons} unit={unit} />}
            {scene === 'models' && hand && !masked && modelArr !== 'sections' && (
              <div className="card" data-testid="hands-card">
                <div className="card-head">
                  <h2>{tc.hands}</h2>
                </div>
                <div className="card-body">
                  <ul className="reach-list">
                    {items.map((it) => {
                      const c = handCount(it.metrics.visibleArcLengthMm, hand.breadthMm.mean);
                      return <li key={it.id}>{tc.handsCount(it.alias, handFormat(c.hands), c.full, formatLength(c.remainderMm, unit))}</li>;
                    })}
                  </ul>
                  <p className="small muted">{tc.handsSource(handLabel(hand.id, locale), formatLength(hand.breadthMm.mean, unit), hand.sampleSize.toLocaleString(LOCALE_TAG[locale]))}</p>
                </div>
              </div>
            )}
            {overlayTooMany && (
              <div className="callout warning">
                <AlertTriangle size={16} />
                <span className="small">{tc.overlayTooMany(OVERLAY_SAFE_COUNT)}</span>
              </div>
            )}
            {!masked && (
            <div className="card">
              <div className="card-head">
                <h2>{tc.differences}</h2>
                <span className="spacer" />
                <div className="legend" aria-label={tc.legend}>
                  {items.map((i) => (
                    <span key={i.id} className="legend-item">
                      <span className="legend-swatch" style={{ background: i.color }} aria-hidden />
                      {i.alias}
                      {i.id === baselineId && <span className="badge">{tc.baseBadge}</span>}
                    </span>
                  ))}
                </div>
              </div>
              <div className="card-body">
                {items.length === 0 ? (
                  <p className="muted">{tc.selectAtLeastOne}</p>
                ) : (
                  <div className="table-wrap">
                    <table className="table" data-testid="diff-table">
                      <thead>
                        <tr>
                          <th>{tc.metric}</th>
                          {items.map((i) => (
                            <th key={i.id} className="num">
                              {i.alias}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {diffs.map((r) => (
                          <tr key={r.key}>
                            <td>
                              {r.label}
                              {r.basis === 'model' && r.unit === 'mm3' && <span className="badge info" style={{ marginLeft: 6 }}>{tc.estimate}</span>}
                            </td>
                            {r.cells.map((c) => (
                              <td key={c.id} className="num">
                                <div>{fmtValue(r, c.value, unitSystem)}</div>
                                {c.id !== baselineId && c.diffAbs !== null && (
                                  <div className="small muted">
                                    {fmtValue(r, c.diffAbs, unitSystem, true)}
                                    {c.diffPct !== null && ` (${fmtPct(c.diffPct)})`}
                                  </div>
                                )}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {warnings.length > 0 && (
                  <div className="callout warning" data-testid="protocol-warnings">
                    <AlertTriangle size={16} />
                    <div className="small">
                      <strong>{tc.protocolsDiffer}</strong>
                      {tc.protocolsDifferRest}
                      <ul style={{ margin: '4px 0 0', paddingLeft: 16 }}>
                        {warnings.map((w) => (
                          <li key={w.id}>
                            {items.find((i) => i.id === w.id)?.alias}: {w.differences.map((d) => d.message).join('; ')}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
                <p className="small faint">{tc.footnote(unit)}</p>
              </div>
            </div>
            )}
          </div>
        </div>
      </div>
      {items.length > 0 && (
        <PrintDialog open={printOpen} onClose={() => setPrintOpen(false)} items={items.map((i) => ({ alias: i.alias, meshes: i.data.meshes!, metrics: i.metrics }))} unit={unit} />
      )}
    </>
  );
}
