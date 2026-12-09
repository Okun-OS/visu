/**
 * Wettbewerbsformate (ADR-0017): K.-o.-Duelle, Größenklassen, Team-Wertung, Schätz-Duell mit Verpflichtung,
 * Körpergröße als Kriterium, Aufstellung und Abwärtskompatibilität.
 */
import { describe, expect, it } from 'vitest';
import {
  acceptEntryFile,
  CompetitionPackageSchema,
  CompetitionSchema,
  competitionFormat,
  competitionFromPackage,
  computeRanking,
  createCompetitionPackage,
  createEntryFile,
  EntryFileSchema,
  EntrySchema,
  generateSyntheticEntries,
  metricLabel,
  metricUnit,
  submitEntry,
  validateCompetition,
  valueFromProfile,
  withdrawEntry,
  type Competition,
  type Entry,
  type EntryDraft,
} from '@/domain/competition/competition';
import { bracketPositions, computeBracket, eliminationRound, seedEntries } from '@/domain/competition/bracket';
import {
  classIndexForHeight,
  competitionRanking,
  computeClassRankings,
  computeTeamRanking,
  DEFAULT_CLASS_BOUNDARIES_MM,
  heightClassesFrom,
} from '@/domain/competition/formats';
import {
  acceptGuessResultFile,
  createGuessResultFile,
  createGuessSettings,
  guessCommitmentPayload,
  guessTargetVisible,
  syntheticGuessTarget,
  verifyGuessReveal,
} from '@/domain/competition/guess';
import { LINEUP_MAX, lineupContent, lineupEntries, lineupSupported } from '@/domain/competition/lineup';
import { defaultContent } from '@/domain/measurement/defaults';
import { resolveModel } from '@/domain/measurement/resolve';
import { computeModelMetrics } from '@/domain/model/metrics';
import { createSalt, sha256Hex } from '@/storage/commitment';
import { boundariesToText, parseBoundaries, parseMetricInput } from '@/components/competitions/metricInput';

const T0 = new Date('2026-12-01T10:00:00Z');
const NOW = new Date('2026-12-05T10:00:00Z');
const END = new Date('2026-12-31T00:00:00Z');
const AFTER = new Date('2027-01-02T00:00:00Z');
const proto = { state: 'erect' as const, lengthReference: 'bonePressed' as const, lengthPath: 'straight' as const, primaryCircumference: 'mid' as const, measuredBy: 'self' as const };

function comp(patch: Partial<Competition> = {}): Competition {
  return {
    id: 'c1',
    schemaVersion: 1,
    ownerId: 'owner',
    title: 'Test',
    metric: { kind: 'length' },
    direction: 'desc',
    protocol: proto,
    visibility: 'private',
    participantLimit: 100,
    startAt: T0.toISOString(),
    endAt: END.toISOString(),
    tiePolicy: 'shared',
    inviteCodes: [],
    status: 'active',
    createdAt: T0.toISOString(),
    updatedAt: T0.toISOString(),
    ...patch,
  };
}

const draft = (pseudonym: string, value: number, extra: Partial<EntryDraft> = {}): EntryDraft => ({ pseudonym, value, protocol: proto, provenance: 'selfReported', consent: true, ...extra });

/** Einträge mit aufsteigenden Einreichungszeiten (Minutenabstand) – ID = Pseudonym. */
function entries(c: Competition, values: number[], extras: Partial<EntryDraft>[] = []): Entry[] {
  let list: Entry[] = [];
  values.forEach((v, i) => {
    const name = `P${i + 1}`;
    const r = submitEntry(c, list, draft(name, v, extras[i] ?? {}), new Date(NOW.getTime() + i * 60000), name);
    if (!r.ok) throw new Error(r.errors.join('; '));
    list = [...list, r.entry];
  });
  return list;
}

const names = (xs: { entry: Entry }[]) => xs.map((x) => x.entry.pseudonym);

describe('K.-o.-Duelle', () => {
  const ko = (patch: Partial<Competition> = {}) => comp({ format: 'knockout', knockout: { seeding: 'value', seed: 1 }, ...patch });

  it('Setzliste in Baumreihenfolge (1 und 2 erst im Finale)', () => {
    expect(bracketPositions(1)).toEqual([1]);
    expect(bracketPositions(2)).toEqual([1, 2]);
    expect(bracketPositions(4)).toEqual([1, 4, 2, 3]);
    expect(bracketPositions(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
  });

  it('2 Einträge: ein Duell, der größere Wert gewinnt', () => {
    const c = ko();
    const b = computeBracket(c, entries(c, [120, 140]));
    expect(b.size).toBe(2);
    expect(b.rounds).toHaveLength(1);
    expect(b.rounds[0]![0]!.bye).toBe(false);
    expect(b.winner?.entry.pseudonym).toBe('P2');
  });

  it('3 Einträge: ein Freilos für Setzplatz 1, Finale', () => {
    const c = ko();
    const b = computeBracket(c, entries(c, [130, 150, 140]));
    expect(b.size).toBe(4);
    expect(b.rounds.map((r) => r.length)).toEqual([2, 1]);
    const [d0, d1] = b.rounds[0]!;
    expect(d0!.bye).toBe(true);
    expect(d0!.a?.seed).toBe(1);
    expect(d0!.b).toBeNull();
    expect(d0!.winner?.entry.pseudonym).toBe('P2'); // bester Wert = Setzplatz 1
    expect([d1!.a?.seed, d1!.b?.seed]).toEqual([2, 3]);
    expect(b.winner?.entry.pseudonym).toBe('P2');
    expect(b.rounds.flat().filter((d) => d.bye)).toHaveLength(1);
  });

  it('5 Einträge: drei Freilose für die Setzplätze 1–3, drei Runden', () => {
    const c = ko();
    const list = entries(c, [100, 110, 120, 130, 140]);
    const b = computeBracket(c, list);
    expect(b.size).toBe(8);
    expect(b.rounds.map((r) => r.length)).toEqual([4, 2, 1]);
    const byes = b.rounds[0]!.filter((d) => d.bye);
    expect(byes.map((d) => d.a?.seed).sort()).toEqual([1, 2, 3]);
    // Einziges echtes Erstrundenduell: 4 gegen 5
    const real = b.rounds[0]!.find((d) => !d.bye)!;
    expect([real.a?.seed, real.b?.seed]).toEqual([4, 5]);
    expect(b.winner?.entry.pseudonym).toBe('P5');
    // Freilose erscheinen nur in Runde 1
    expect(b.rounds.slice(1).flat().every((d) => !d.bye)).toBe(true);
    expect(eliminationRound(b, 'P5')).toBeNull();
    expect(eliminationRound(b, 'P1')).toBe(0);
  });

  it('8 Einträge: kein Freilos, Finale zwischen den beiden besten Werten', () => {
    const c = ko();
    const b = computeBracket(c, entries(c, [101, 102, 103, 104, 105, 106, 107, 108]));
    expect(b.rounds.map((r) => r.length)).toEqual([4, 2, 1]);
    expect(b.rounds.flat().some((d) => d.bye)).toBe(false);
    const final = b.rounds[2]![0]!;
    expect([final.a?.entry.pseudonym, final.b?.entry.pseudonym].sort()).toEqual(['P7', 'P8']);
    expect(b.winner?.entry.pseudonym).toBe('P8');
  });

  it('Ziel „kleinster Wert“ gilt auch im Duell', () => {
    const c = ko({ direction: 'asc' });
    expect(computeBracket(c, entries(c, [130, 120, 140])).winner?.entry.pseudonym).toBe('P2');
  });

  it('Weniger als zwei Einträge: kein Duell', () => {
    const c = ko();
    expect(computeBracket(c, []).rounds).toEqual([]);
    expect(computeBracket(c, []).winner).toBeNull();
    const one = computeBracket(c, entries(c, [130]));
    expect(one.rounds).toEqual([]);
    expect(one.winner?.entry.pseudonym).toBe('P1');
  });

  it('Gleichstand: „früherer Eintrag gewinnt“ bzw. besser gesetzter Eintrag kommt weiter', () => {
    // Ausgeloste Setzung, bei der der spätere Eintrag Setzplatz 1 erhält → beide Regeln unterscheiden sich
    const seed = Array.from({ length: 50 }, (_, i) => i + 1).find((s) => {
      const c = ko({ knockout: { seeding: 'random', seed: s } });
      return seedEntries(c, entries(c, [130, 130]))[0]!.pseudonym === 'P2';
    })!;
    expect(seed).toBeDefined();
    const shared = ko({ knockout: { seeding: 'random', seed }, tiePolicy: 'shared' });
    const bShared = computeBracket(shared, entries(shared, [130, 130]));
    expect(bShared.tieRule).toBe('betterSeed');
    expect(bShared.rounds[0]![0]!.tie).toBe(true);
    expect(bShared.winner?.seed).toBe(1);
    expect(bShared.winner?.entry.pseudonym).toBe('P2');
    const earliest = ko({ knockout: { seeding: 'random', seed }, tiePolicy: 'earliestWins' });
    const bEarliest = computeBracket(earliest, entries(earliest, [130, 130]));
    expect(bEarliest.tieRule).toBe('earlierSubmission');
    expect(bEarliest.winner?.entry.pseudonym).toBe('P1');
    // Gleichstand innerhalb der Messauflösung (0,01 mm)
    const c = ko();
    expect(computeBracket(c, entries(c, [130.001, 130.004])).rounds[0]![0]!.tie).toBe(true);
  });

  it('Deterministisch: unabhängig von der Eingabereihenfolge, gleicher Seed → gleicher Baum', () => {
    const c = ko({ knockout: { seeding: 'random', seed: 4711 } });
    const list = entries(c, [101, 102, 103, 104, 105]);
    const a = computeBracket(c, list);
    const b = computeBracket(c, [...list].reverse());
    expect(b.seeds.map((s) => s.entry.id)).toEqual(a.seeds.map((s) => s.entry.id));
    expect(b.rounds.flat().map((d) => d.winner?.entry.id)).toEqual(a.rounds.flat().map((d) => d.winner?.entry.id));
    const seeds = new Set(Array.from({ length: 10 }, (_, s) => seedEntries(ko({ knockout: { seeding: 'random', seed: s } }), list).map((e) => e.id).join()));
    expect(seeds.size).toBeGreaterThan(1);
    // Setzung nach Wert entspricht der Rangliste
    const v = ko();
    expect(seedEntries(v, list).map((e) => e.id)).toEqual(names(computeRanking(v, list)));
  });

  it('Zurückgezogene Einträge sind nicht im Baum', () => {
    const c = ko();
    const list = entries(c, [101, 102, 103]).map((e) => (e.pseudonym === 'P3' ? withdrawEntry(e, NOW) : e));
    const b = computeBracket(c, list);
    expect(b.seeds.map((s) => s.entry.pseudonym)).toEqual(['P2', 'P1']);
    expect(b.winner?.entry.pseudonym).toBe('P2');
  });

  it('Nicht mit Größenklassen oder Teams kombinierbar', () => {
    expect(validateCompetition(ko())).toEqual([]);
    expect(validateCompetition(ko({ teams: { minSize: 2 } })).some((e) => e.field === 'format')).toBe(true);
    expect(validateCompetition(ko({ heightClasses: { boundariesMm: [1700] } })).some((e) => e.field === 'format')).toBe(true);
  });
});

describe('Größenklassen', () => {
  const classed = (patch: Partial<Competition> = {}) => comp({ heightClasses: { boundariesMm: [...DEFAULT_CLASS_BOUNDARIES_MM] }, ...patch });
  const h = (mm: number): Partial<EntryDraft> => ({ bodyHeightMm: mm, bodyHeightConsent: true });

  it('Grenzen: untere inklusive, obere exklusive', () => {
    const b = [1700, 1850];
    expect(classIndexForHeight(b, 1699.99)).toBe(0);
    expect(classIndexForHeight(b, 1700)).toBe(1);
    expect(classIndexForHeight(b, 1849.99)).toBe(1);
    expect(classIndexForHeight(b, 1850)).toBe(2);
    expect(heightClassesFrom(b)).toEqual([
      { index: 0, minMm: null, maxMm: 1700 },
      { index: 1, minMm: 1700, maxMm: 1850 },
      { index: 2, minMm: 1850, maxMm: null },
    ]);
  });

  it('Rangliste je Klasse; Einträge ohne Körpergröße „ohne Klasse“', () => {
    const c = classed();
    const list = entries(c, [140, 150, 130, 160, 120], [h(1650), h(1700), h(1849), {}, h(1900)]);
    const r = computeClassRankings(c, list, NOW)!;
    expect(r.classes.map((k) => names(k.ranking))).toEqual([['P1'], ['P2', 'P3'], ['P5']]);
    expect(r.classes[1]!.ranking.map((x) => x.rank)).toEqual([1, 2]);
    expect(r.unclassified.map((e) => e.pseudonym)).toEqual(['P4']);
    expect(computeClassRankings(comp(), list, NOW)).toBeNull();
  });

  it('Metrik „Körpergröße“: Klasse aus dem eingereichten Wert', () => {
    const c = classed({ metric: { kind: 'bodyHeight' }, direction: 'asc' });
    const list = entries(c, [1690, 1800, 1760]);
    const r = computeClassRankings(c, list, NOW)!;
    expect(r.classes.map((k) => names(k.ranking))).toEqual([['P1'], ['P3', 'P2'], []]);
    expect(r.unclassified).toEqual([]);
  });

  it('Körpergröße nur mit Freigabe, nur wenn benötigt, im zulässigen Bereich', () => {
    const c = classed();
    const noConsent = submitEntry(c, [], draft('A', 130, { bodyHeightMm: 1800 }), NOW, 'x');
    expect(noConsent.ok).toBe(false);
    if (!noConsent.ok) expect(noConsent.errors.join()).toMatch(/Freigabe/);
    const notNeeded = submitEntry(comp(), [], draft('A', 130, h(1800)), NOW, 'x');
    expect(notNeeded.ok).toBe(false);
    if (!notNeeded.ok) expect(notNeeded.errors.join()).toMatch(/nicht benötigt/);
    expect(submitEntry(c, [], draft('A', 130, h(30000)), NOW, 'x').ok).toBe(false);
    const ok = submitEntry(c, [], draft('A', 130, h(1800)), NOW, 'x');
    expect(ok.ok && ok.entry.bodyHeightMm).toBe(1800);
    // ohne Angabe weiterhin möglich (dann „ohne Klasse“)
    const without = submitEntry(c, [], draft('B', 130), NOW, 'y');
    expect(without.ok && without.entry.bodyHeightMm).toBeUndefined();
  });

  it('Validierung der Grenzen mit ausdrücklichen Meldungen', () => {
    expect(validateCompetition(classed())).toEqual([]);
    expect(validateCompetition(classed({ heightClasses: { boundariesMm: [1850, 1700] } })).map((e) => e.message).join()).toMatch(/aufsteigend/);
    expect(validateCompetition(classed({ heightClasses: { boundariesMm: [1700, 1700] } })).map((e) => e.message).join()).toMatch(/aufsteigend/);
    expect(validateCompetition(classed({ heightClasses: { boundariesMm: [100] } })).map((e) => e.message).join()).toMatch(/zwischen 50 und 280 cm/);
    expect(validateCompetition(classed({ heightClasses: { boundariesMm: [] } })).map((e) => e.message).join()).toMatch(/Grenzen angeben/);
  });
});

describe('Team-Wertung', () => {
  const teamed = (patch: Partial<Competition> = {}) => comp({ teams: { minSize: 2 }, ...patch });
  const t = (name: string): Partial<EntryDraft> => ({ team: name, teamConsent: true });

  it('Mittelwert je Team, Groß-/Kleinschreibung egal, Mindestgröße', () => {
    const c = teamed();
    const list = entries(c, [140, 120, 150, 100, 160, 130], [t('Nord'), t('nord '), t('SÜD'), t('Süd'), t('Ost'), {}]);
    const r = computeTeamRanking(c, list, NOW)!;
    expect(r.ranked.map((x) => [x.name, x.n, x.mean, x.rank])).toEqual([
      ['Nord', 2, 130, 1],
      ['SÜD', 2, 125, 2],
    ]);
    expect(r.unranked.map((x) => [x.name, x.n, x.rank])).toEqual([['Ost', 1, null]]);
    expect(r.withoutTeam.map((e) => e.pseudonym)).toEqual(['P6']);
    // Ziel „kleinster Wert“ dreht die Reihenfolge
    expect(computeTeamRanking({ ...c, direction: 'asc' }, list, NOW)!.ranked.map((x) => x.name)).toEqual(['SÜD', 'Nord']);
    // Mindestgröße 1: auch Einzelteams werden gewertet
    expect(computeTeamRanking({ ...c, teams: { minSize: 1 } }, list, NOW)!.ranked.map((x) => x.name)).toEqual(['Ost', 'Nord', 'SÜD']);
    expect(computeTeamRanking(comp(), list, NOW)).toBeNull();
  });

  it('Gleicher Teamwert → gleicher Rang', () => {
    const c = teamed();
    const list = entries(c, [140, 120, 150, 110], [t('A'), t('A'), t('B'), t('b')]);
    expect(computeTeamRanking(c, list, NOW)!.ranked.map((x) => [x.name, x.rank, x.tied])).toEqual([
      ['A', 1, true],
      ['B', 1, true],
    ]);
  });

  it('Team nur mit Freigabe, getrimmt, höchstens 40 Zeichen', () => {
    const c = teamed();
    expect(submitEntry(c, [], draft('A', 130, { team: 'Nord' }), NOW, 'x').ok).toBe(false);
    expect(submitEntry(comp(), [], draft('A', 130, t('Nord')), NOW, 'x').ok).toBe(false);
    expect(submitEntry(c, [], draft('A', 130, t('x'.repeat(41))), NOW, 'x').ok).toBe(false);
    expect(submitEntry(c, [], draft('A', 130, t('   ')), NOW, 'x').ok).toBe(false);
    const ok = submitEntry(c, [], draft('A', 130, t('  Nord  ')), NOW, 'x');
    expect(ok.ok && ok.entry.team).toBe('Nord');
    expect(validateCompetition(teamed({ teams: { minSize: 0 } })).map((e) => e.message).join()).toMatch(/Mindestgröße/);
  });
});

describe('Schätz-Duell mit Verpflichtung', () => {
  async function guessComp(target: number, patch: Partial<Competition> = {}): Promise<Competition> {
    const base = comp({ format: 'guess', direction: 'asc', ...patch });
    return { ...base, guess: await createGuessSettings(base.id, { targetValue: target, salt: createSalt(), source: 'manual' }, sha256Hex) };
  }

  it('Fingerabdruck: SHA-256 über Nutzlast, prüfbar, Manipulation erkannt', async () => {
    const salt = 'ab'.repeat(16);
    expect(guessCommitmentPayload('c1', 142.5, salt)).toBe(`visu-guess-v1|c1|142.5|${salt}`);
    // Bekannter Testvektor: SHA-256("abc")
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    const g = await createGuessSettings('c1', { targetValue: 142.5, salt }, sha256Hex);
    expect(g.commitment).toMatch(/^[0-9a-f]{64}$/);
    expect(await verifyGuessReveal('c1', g.commitment, { targetValue: 142.5, salt }, sha256Hex)).toBe(true);
    expect(await verifyGuessReveal('c1', g.commitment, { targetValue: 142.51, salt }, sha256Hex)).toBe(false);
    expect(await verifyGuessReveal('c1', g.commitment, { targetValue: 142.5, salt: 'cd'.repeat(16) }, sha256Hex)).toBe(false);
    expect(await verifyGuessReveal('c2', g.commitment, { targetValue: 142.5, salt }, sha256Hex)).toBe(false);
    expect(createSalt()).toMatch(/^[0-9a-f]{32}$/);
    expect(createSalt()).not.toBe(createSalt());
  });

  it('Einladung enthält nur den Fingerabdruck, weder Zielwert noch Salz', async () => {
    const c = await guessComp(142.37, { visibility: 'inviteOnly', inviteCodes: [{ code: 'ABCDEF2345', createdAt: '' }] });
    expect(validateCompetition(c)).toEqual([]);
    const pkg = createCompetitionPackage(c, 'ABCDEF2345', NOW);
    const json = JSON.stringify(pkg);
    expect(json).toContain(c.guess!.commitment);
    expect(json).not.toContain('142.37');
    expect(json).not.toContain(c.guess!.reveal!.salt);
    expect(json).not.toContain('reveal');
    expect(pkg.formatVersion).toBe(2);
    expect(CompetitionPackageSchema.safeParse(JSON.parse(json)).success).toBe(true);
  });

  it('Rangliste nach kleinstem Abstand – erst nach dem Ende', async () => {
    const c = await guessComp(140);
    const list = entries(c, [150, 135, 145, 139, 141]);
    expect(guessTargetVisible(c, NOW)).toBe(false);
    expect(competitionRanking(c, list, NOW)).toBeNull();
    const r = competitionRanking(c, list, AFTER)!;
    expect(names(r)).toEqual(['P4', 'P5', 'P2', 'P3', 'P1']);
    expect(r.map((x) => x.rank)).toEqual([1, 1, 3, 3, 5]);
    expect(r.map((x) => x.score)).toEqual([1, 1, 5, 5, 10]);
    // „früherer Eintrag gewinnt“ löst Gleichstände nach Einreichung auf
    expect(competitionRanking({ ...c, tiePolicy: 'earliestWins' }, list, AFTER)!.map((x) => x.rank)).toEqual([1, 2, 3, 4, 5]);
    // Entwurf: nie aufgelöst
    expect(guessTargetVisible({ ...c, status: 'draft' }, AFTER)).toBe(false);
  });

  it('Auflösungs-Datei: nur nach dem Ende, prüfbar gegen die Einladung, Manipulation abgelehnt', async () => {
    const organizer = await guessComp(140);
    expect(createGuessResultFile(organizer, NOW)).toBeNull();
    const file = createGuessResultFile(organizer, AFTER)!;
    expect(Object.keys(file).sort()).toEqual(['algorithm', 'commitment', 'competitionId', 'exportedAt', 'format', 'formatVersion', 'reveal']);
    // Teilnehmende Seite: Wettbewerb aus der Einladung (ohne Auflösung)
    const pkg = CompetitionPackageSchema.parse(JSON.parse(JSON.stringify(createCompetitionPackage(organizer, undefined, NOW))));
    const participant: Competition = { ...pkg.competition, ownerId: 'external', inviteCodes: [] };
    expect(participant.guess?.reveal).toBeUndefined();
    const ok = await acceptGuessResultFile(participant, JSON.parse(JSON.stringify(file)), AFTER, sha256Hex);
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.competition.guess?.reveal?.targetValue).toBe(140);

    const tampered = { ...file, reveal: { ...file.reveal, targetValue: 141 } };
    const bad = await acceptGuessResultFile(participant, tampered, AFTER, sha256Hex);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors.join()).toMatch(/verändert/);
    const otherCommitment = await acceptGuessResultFile(participant, { ...file, commitment: 'f'.repeat(64) }, AFTER, sha256Hex);
    expect(!otherCommitment.ok && otherCommitment.errors.join()).toMatch(/weicht/);
    const early = await acceptGuessResultFile(participant, file, NOW, sha256Hex);
    expect(!early.ok && early.errors.join()).toMatch(/Ende/);
    expect((await acceptGuessResultFile({ ...participant, id: 'other' }, file, AFTER, sha256Hex)).ok).toBe(false);
    expect((await acceptGuessResultFile(participant, { format: 'x' }, AFTER, sha256Hex)).ok).toBe(false);
    expect((await acceptGuessResultFile(comp(), file, AFTER, sha256Hex)).ok).toBe(false);
  });

  it('Import einer Einladung übernimmt nie eine (untergeschobene) Auflösung', async () => {
    const organizer = await guessComp(140, { visibility: 'inviteOnly' });
    const pkg = createCompetitionPackage(organizer, 'ABCDEF2345', NOW);
    const crafted = CompetitionPackageSchema.parse({ ...pkg, competition: { ...pkg.competition, guess: organizer.guess } });
    expect(crafted.competition.guess?.reveal).toBeDefined();
    const imported = competitionFromPackage(crafted, 'external');
    expect(imported.guess).toEqual({ algorithm: 'SHA-256', commitment: organizer.guess!.commitment });
    expect(imported.inviteCodes.map((i) => i.code)).toEqual(['ABCDEF2345']);
    expect(imported.ownerId).toBe('external');
    expect(guessTargetVisible(imported, AFTER)).toBe(false);
  });

  it('Zielwert wird wie ein Messwert geprüft', async () => {
    expect(validateCompetition(await guessComp(-5)).some((e) => e.field === 'guess')).toBe(true);
    expect(validateCompetition(await guessComp(30000, { metric: { kind: 'bodyHeight' } })).some((e) => e.field === 'guess')).toBe(true);
    expect(validateCompetition(await guessComp(1750, { metric: { kind: 'bodyHeight' } }))).toEqual([]);
  });

  it('Validierung: Zielwert erforderlich, nicht mit „Am nächsten am Durchschnitt“', async () => {
    expect(validateCompetition(comp({ format: 'guess' })).some((e) => e.field === 'guess')).toBe(true);
    const c = await guessComp(10, { metric: { kind: 'referenceDeviation', datasetId: 'veale2015-erect-length' } });
    expect(validateCompetition(c).some((e) => e.field === 'metric')).toBe(true);
  });

  it('Synthetischer Zielwert ist reproduzierbar und plausibel', () => {
    const c = comp({ format: 'guess' });
    expect(syntheticGuessTarget(c, 7)).toBe(syntheticGuessTarget(c, 7));
    expect(syntheticGuessTarget(c, 7)).toBeGreaterThan(0);
    const bh = syntheticGuessTarget(comp({ metric: { kind: 'bodyHeight' } }), 7);
    expect(bh).toBeGreaterThanOrEqual(1600);
    expect(bh).toBeLessThanOrEqual(1950);
  });

  it('Tipps: kein Messprotokoll-Abgleich', async () => {
    const c = await guessComp(140);
    expect(submitEntry(c, [], draft('A', 130, { protocol: { ...proto, state: 'flaccid' } }), NOW, 'x').ok).toBe(true);
  });
});

describe('Kriterium Körpergröße', () => {
  const bh = (patch: Partial<Competition> = {}) => comp({ metric: { kind: 'bodyHeight' }, direction: 'asc', ...patch });

  it('Einheit, Bezeichnung und Wert aus dem Profil (falls vorhanden)', () => {
    const content = defaultContent();
    const r = resolveModel(content);
    if (!r.ok) throw new Error();
    const m = computeModelMetrics(r.model);
    expect(metricUnit({ kind: 'bodyHeight' })).toBe('mm');
    expect(metricLabel({ kind: 'bodyHeight' })).toBe('Körpergröße');
    expect(metricLabel({ kind: 'bodyHeight' }, 'en')).toBe('Body height');
    expect(valueFromProfile({ kind: 'bodyHeight' }, content, m)).toBeNull();
    expect(valueFromProfile({ kind: 'bodyHeight' }, { ...content, bodyParameters: { heightMm: 1784 } }, m)).toBe(1784);
  });

  it('„Kleinste Körpergröße“: aufsteigende Rangliste, plausibler Bereich, kein Protokollabgleich', () => {
    const c = bh();
    expect(validateCompetition(c)).toEqual([]);
    const list = entries(c, [1820, 1690, 1755]);
    expect(names(computeRanking(c, list))).toEqual(['P2', 'P3', 'P1']);
    expect(submitEntry(c, [], draft('A', 120), NOW, 'x').ok).toBe(false);
    expect(submitEntry(c, [], draft('A', 3000), NOW, 'x').ok).toBe(false);
    expect(submitEntry(c, [], draft('A', 1800, { protocol: { ...proto, state: 'flaccid' } }), NOW, 'x').ok).toBe(true);
  });

  it('Synthetische Einträge: plausible Körpergrößen, gekennzeichnet', () => {
    const c = bh();
    let n = 0;
    const list = generateSyntheticEntries(c, 10, 3, NOW, () => `s${n++}`);
    expect(list.every((e) => e.provenance === 'synthetic' && e.submittedValue >= 1600 && e.submittedValue <= 1950)).toBe(true);
  });
});

describe('Am nächsten am Durchschnitt', () => {
  it('Nur Datensätze mit passendem Protokoll', () => {
    const erectLen = { kind: 'referenceDeviation' as const, datasetId: 'veale2015-erect-length' };
    expect(validateCompetition(comp({ metric: erectLen, direction: 'asc' }))).toEqual([]);
    const flaccid = validateCompetition(comp({ metric: erectLen, direction: 'asc', protocol: { ...proto, state: 'flaccid' } }));
    expect(flaccid.map((e) => e.message).join()).toMatch(/passt nicht zum Messprotokoll/);
    const skin = validateCompetition(comp({ metric: erectLen, direction: 'asc', protocol: { ...proto, lengthReference: 'skinSurface' } }));
    expect(skin.some((e) => e.field === 'metric')).toBe(true);
  });

  it('Wertung nach |Wert − Mittelwert| (aufsteigend)', () => {
    const c = comp({ metric: { kind: 'referenceDeviation', datasetId: 'veale2015-erect-length' }, direction: 'asc' });
    const content = defaultContent();
    const r = resolveModel(content);
    if (!r.ok) throw new Error();
    const m = computeModelMetrics(r.model);
    const longer = { ...content, measurements: { ...content.measurements, lengthMm: 140 } };
    const shorter = { ...content, measurements: { ...content.measurements, lengthMm: 125 } };
    expect(valueFromProfile(c.metric, longer, m)).toBeCloseTo(8.8, 9);
    expect(valueFromProfile(c.metric, shorter, m)).toBeCloseTo(6.2, 9);
    const list = entries(c, [8.8, 6.2]);
    expect(names(computeRanking(c, list))).toEqual(['P2', 'P1']);
  });
});

describe('Aufstellung', () => {
  it('Nur für Länge und Umfang (nicht im Schätz-Duell); höchstens zwölf', () => {
    expect(lineupSupported(comp())).toBe(true);
    expect(lineupSupported(comp({ metric: { kind: 'circumference', position: 'base' } }))).toBe(true);
    expect(lineupSupported(comp({ metric: { kind: 'volume' } }))).toBe(false);
    expect(lineupSupported(comp({ metric: { kind: 'bodyHeight' } }))).toBe(false);
    expect(lineupSupported(comp({ format: 'guess' }))).toBe(false);
    const c = comp();
    const list = entries(c, Array.from({ length: 15 }, (_, i) => 100 + i));
    const top = lineupEntries(computeRanking(c, list));
    expect(top).toHaveLength(LINEUP_MAX);
    expect(top[0]!.entry.pseudonym).toBe('P15');
  });

  it('Nur der eingereichte Wert wird übernommen, sonst Standardwerte', () => {
    const def = defaultContent();
    const len = lineupContent(comp(), 152)!;
    expect(len.measurements).toEqual({ ...def.measurements, lengthMm: 152 });
    expect(len.measurementProtocol).toEqual(proto);
    const circ = lineupContent(comp({ metric: { kind: 'circumference', position: 'base' } }), 125)!;
    expect(circ.measurements).toEqual({ ...def.measurements, circumferenceBaseMm: 125 });
    expect(resolveModel(circ).ok).toBe(true);
    expect(lineupContent(comp({ metric: { kind: 'volume' } }), 100)).toBeNull();
  });
});

describe('Eingabe von Klassengrenzen und Werten', () => {
  it('Grenzen in cm bzw. in, mit Semikolon oder Leerzeichen; ungültig → null (keine stille Korrektur)', () => {
    expect(parseBoundaries('170; 185', 'metric')).toEqual([1700, 1850]);
    expect(parseBoundaries('172,5 190', 'metric')).toEqual([1725, 1900]);
    expect(parseBoundaries('67;73', 'imperial')).toEqual([1701.8, 1854.2]);
    expect(parseBoundaries('170; abc', 'metric')).toBeNull();
    expect(parseBoundaries('', 'metric')).toEqual([]);
    expect(boundariesToText([1700, 1850], 'metric', ',')).toBe('170; 185');
    expect(parseBoundaries(boundariesToText([1725, 1900], 'metric', ','), 'metric')).toEqual([1725, 1900]);
  });

  it('Werte in der Basiseinheit der Metrik', () => {
    expect(parseMetricInput({ metric: { kind: 'bodyHeight' } }, '178,5', 'metric')).toBe(1785);
    expect(parseMetricInput({ metric: { kind: 'length' } }, '5', 'imperial')).toBeCloseTo(127, 9);
    expect(parseMetricInput({ metric: { kind: 'heightRatio' } }, '8', 'metric')).toBeCloseTo(0.08, 12);
    expect(parseMetricInput({ metric: { kind: 'volume' } }, '150', 'metric')).toBe(150000);
    expect(parseMetricInput({ metric: { kind: 'length' } }, 'x', 'metric')).toBeNull();
  });
});

describe('Abwärtskompatibilität (Schema-Version 1)', () => {
  const oldCompetition = {
    id: 'old',
    schemaVersion: 1,
    ownerId: 'o',
    title: 'Alt',
    metric: { kind: 'length' },
    direction: 'desc',
    protocol: proto,
    visibility: 'inviteOnly',
    participantLimit: 10,
    startAt: '2026-12-01T00:00:00.000Z',
    endAt: '2026-12-31T00:00:00.000Z',
    tiePolicy: 'shared',
    inviteCodes: [{ code: 'ABCDEF2345', createdAt: '2026-12-01T00:00:00.000Z' }],
    status: 'active',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
  const oldEntry = {
    id: 'e-old',
    competitionId: 'old',
    pseudonym: 'Altbestand',
    consentAt: '2026-12-02T00:00:00.000Z',
    submittedValue: 133.3,
    provenance: 'selfReported',
    protocol: proto,
    submittedAt: '2026-12-02T00:00:00.000Z',
    inviteCode: 'ABCDEF2345',
  };

  it('Gespeicherte Wettbewerbe und Einträge ohne neue Felder bleiben gültig', () => {
    const c = CompetitionSchema.parse(oldCompetition);
    expect(competitionFormat(c)).toBe('ranking');
    expect(validateCompetition(c)).toEqual([]);
    const e = EntrySchema.parse(oldEntry);
    expect(computeRanking(c, [e]).map((r) => r.rank)).toEqual([1]);
    expect(competitionRanking(c, [e], NOW)!.map((r) => r.entry.id)).toEqual(['e-old']);
    expect(computeClassRankings(c, [e], NOW)).toBeNull();
    expect(computeTeamRanking(c, [e], NOW)).toBeNull();
  });

  it('Bestehende Austauschdateien (Version 1) werden gelesen; einfache Wettbewerbe bleiben Version 1', () => {
    const oldPackage = { format: 'visu-competition', formatVersion: 1, exportedAt: '2026-12-01T00:00:00.000Z', competition: { ...oldCompetition, inviteCodes: undefined, ownerId: undefined }, inviteCode: 'ABCDEF2345' };
    expect(CompetitionPackageSchema.safeParse(oldPackage).success).toBe(true);
    const c = CompetitionSchema.parse(oldCompetition);
    expect(createCompetitionPackage(c, 'ABCDEF2345', NOW).formatVersion).toBe(1);
    const oldFile = { format: 'visu-entry', formatVersion: 1, exportedAt: '2026-12-02T00:00:00.000Z', entry: oldEntry };
    expect(EntryFileSchema.safeParse(oldFile).success).toBe(true);
    const imported = acceptEntryFile(c, [], oldFile, NOW);
    expect(imported.ok).toBe(true);
    if (imported.ok) expect(createEntryFile(imported.entry, NOW).formatVersion).toBe(1);
    // Zukünftige, unbekannte Versionen werden abgelehnt statt geraten
    expect(EntryFileSchema.safeParse({ ...oldFile, formatVersion: 3 }).success).toBe(false);
  });

  it('Zusatzangaben werden über Teilnahme-Dateien (Version 2) übertragen und erneut geprüft', () => {
    const c = comp({ heightClasses: { boundariesMm: [1700, 1850] }, teams: { minSize: 2 } });
    const r = submitEntry(c, [], draft('A', 140, { bodyHeightMm: 1777, bodyHeightConsent: true, team: 'Nord', teamConsent: true }), NOW, 'e-x');
    if (!r.ok) throw new Error(r.errors.join());
    const file = JSON.parse(JSON.stringify(createEntryFile(r.entry, NOW)));
    expect(file.formatVersion).toBe(2);
    const back = acceptEntryFile(c, [], file, NOW);
    expect(back.ok && [back.entry.bodyHeightMm, back.entry.team]).toEqual([1777, 'Nord']);
    // Ein Wettbewerb ohne Klassen/Teams nimmt die Zusatzangaben nicht stillschweigend an
    const plain = acceptEntryFile(comp(), [], file, NOW);
    expect(plain.ok).toBe(false);
    if (!plain.ok) expect(plain.errors.join()).toMatch(/nicht benötigt/);
    // Ohne Zusatzangaben enthält die Datei genau die bisherigen Felder
    const minimal = submitEntry(c, [], draft('B', 140), NOW, 'e-y');
    if (!minimal.ok) throw new Error();
    expect(Object.keys(createEntryFile(minimal.entry, NOW).entry).sort()).toEqual(['competitionId', 'consentAt', 'id', 'protocol', 'provenance', 'pseudonym', 'submittedAt', 'submittedValue'].sort());
  });

  it('Synthetische Einträge erhalten Zusatzangaben nur bei Klassen/Teams; Werte bleiben gleich', () => {
    let n = 0;
    const plain = generateSyntheticEntries(comp(), 6, 42, NOW, () => `s${n++}`);
    n = 0;
    const extra = generateSyntheticEntries(comp({ heightClasses: { boundariesMm: [1700] }, teams: { minSize: 2 } }), 6, 42, NOW, () => `s${n++}`);
    expect(extra.map((e) => e.submittedValue)).toEqual(plain.map((e) => e.submittedValue));
    expect(plain.every((e) => e.bodyHeightMm === undefined && e.team === undefined)).toBe(true);
    expect(extra.every((e) => e.bodyHeightMm !== undefined && e.team?.startsWith('Synth-Team'))).toBe(true);
  });
});
