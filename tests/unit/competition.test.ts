import { describe, expect, it } from 'vitest';
import {
  acceptEntryFile,
  competitionPhase,
  computeRanking,
  createCompetitionPackage,
  createEntryFile,
  CompetitionPackageSchema,
  generateSyntheticEntries,
  rankableEntries,
  revokeInvite,
  submitEntry,
  validateCompetition,
  valueFromProfile,
  withdrawEntry,
  type Competition,
  type Entry,
  type EntryDraft,
} from '@/domain/competition/competition';
import { defaultContent } from '@/domain/measurement/defaults';
import { resolveModel } from '@/domain/measurement/resolve';
import { computeModelMetrics } from '@/domain/model/metrics';

const T0 = new Date('2026-12-01T10:00:00Z');
const NOW = new Date('2026-12-05T10:00:00Z');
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
    participantLimit: 10,
    startAt: T0.toISOString(),
    endAt: new Date('2026-12-31T00:00:00Z').toISOString(),
    tiePolicy: 'shared',
    inviteCodes: [],
    status: 'active',
    createdAt: T0.toISOString(),
    updatedAt: T0.toISOString(),
    ...patch,
  };
}

let idn = 0;
const id = () => `e${++idn}`;
const draft = (pseudonym: string, value: number, extra: Partial<EntryDraft> = {}): EntryDraft => ({ pseudonym, value, protocol: proto, provenance: 'selfReported', consent: true, ...extra });

function enter(c: Competition, list: Entry[], d: EntryDraft, at: Date = NOW): Entry[] {
  const r = submitEntry(c, list, d, at, id());
  if (!r.ok) throw new Error(r.errors.join('; '));
  return [...list, r.entry];
}

describe('Wettbewerb: Konfiguration und Status', () => {
  it('Zeitraum und Phase', () => {
    expect(validateCompetition(comp())).toEqual([]);
    expect(validateCompetition(comp({ endAt: T0.toISOString() })).some((e) => e.field === 'endAt')).toBe(true);
    expect(competitionPhase(comp(), new Date('2026-11-01'))).toBe('scheduled');
    expect(competitionPhase(comp(), NOW)).toBe('open');
    expect(competitionPhase(comp(), new Date('2027-01-02'))).toBe('closed');
    expect(competitionPhase(comp({ status: 'draft' }), NOW)).toBe('draft');
  });

  it('„Geringste Abweichung“ erfordert aufsteigende Sortierung und bekannten Datensatz', () => {
    expect(validateCompetition(comp({ metric: { kind: 'referenceDeviation', datasetId: 'veale2015-erect-length' }, direction: 'desc' })).length).toBeGreaterThan(0);
    expect(validateCompetition(comp({ metric: { kind: 'referenceDeviation', datasetId: 'nope' }, direction: 'asc' })).length).toBeGreaterThan(0);
    expect(validateCompetition(comp({ metric: { kind: 'referenceDeviation', datasetId: 'veale2015-erect-length' }, direction: 'asc' }))).toEqual([]);
  });
});

describe('Teilnahme', () => {
  it('Ohne Einwilligung, doppeltes Pseudonym, Limit, ungültiger Wert → abgelehnt', () => {
    const c = comp({ participantLimit: 2 });
    expect(submitEntry(c, [], draft('A', 130, { consent: false }), NOW, 'x').ok).toBe(false);
    let list = enter(c, [], draft('A', 130));
    expect(submitEntry(c, list, draft('a', 140), NOW, 'x').ok).toBe(false);
    list = enter(c, list, draft('B', 140));
    const r = submitEntry(c, list, draft('C', 150), NOW, 'x');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join()).toMatch(/Teilnehmerlimit/);
    expect(submitEntry(comp(), [], draft('Z', -1), NOW, 'x').ok).toBe(false);
  });

  it('Außerhalb des Zeitraums keine Teilnahme', () => {
    expect(submitEntry(comp(), [], draft('A', 130), new Date('2027-02-01'), 'x').ok).toBe(false);
  });

  it('Unpassendes Protokoll wird abgelehnt, unsicheres akzeptiert mit Hinweis', () => {
    const bad = submitEntry(comp(), [], draft('A', 130, { protocol: { ...proto, state: 'flaccid' } }), NOW, 'x');
    expect(bad.ok).toBe(false);
    const unsure = submitEntry(comp(), [], draft('A', 130, { protocol: { ...proto, lengthReference: 'unknown' } }), NOW, 'x');
    expect(unsure.ok).toBe(true);
    if (unsure.ok) expect(unsure.warnings.join()).toMatch(/Protokollhinweis/);
  });

  it('Einladungscodes: erforderlich bei „nur mit Einladung“ und widerrufbar', () => {
    const c = comp({ visibility: 'inviteOnly', inviteCodes: [{ code: 'ABCDEF2345', createdAt: T0.toISOString() }] });
    expect(submitEntry(c, [], draft('A', 130), NOW, 'x').ok).toBe(false);
    let list = enter(c, [], draft('A', 130, { inviteCode: 'abcdef2345' }));
    expect(list[0]!.inviteCode).toBe('ABCDEF2345');
    const revoked = revokeInvite(c, 'ABCDEF2345', NOW);
    expect(submitEntry(revoked, list, draft('B', 130, { inviteCode: 'ABCDEF2345' }), NOW, 'x').ok).toBe(false);
    // Einträge mit widerrufenem Code zählen nicht mehr in der Rangliste
    expect(rankableEntries(revoked, list)).toHaveLength(0);
    // Lokale Einträge der veranstaltenden Person brauchen keinen Code und zählen weiter
    const local = submitEntry(revoked, list, draft('Owner', 125), NOW, 'own', { ownerLocal: true });
    expect(local.ok).toBe(true);
    if (local.ok) list = [...list, local.entry];
    expect(rankableEntries(revoked, list).map((e) => e.pseudonym)).toEqual(['Owner']);
  });
});

describe('Rangliste', () => {
  const c = comp();
  let list: Entry[] = [];
  list = enter(c, list, draft('A', 150), new Date('2026-12-02T00:00:00Z'));
  list = enter(c, list, draft('B', 140), new Date('2026-12-02T01:00:00Z'));
  list = enter(c, list, draft('C', 140), new Date('2026-12-02T02:00:00Z'));
  list = enter(c, list, draft('D', 130), new Date('2026-12-02T03:00:00Z'));

  it('Standard: gleicher Rang bei Gleichstand (1, 2, 2, 4)', () => {
    const r = computeRanking(c, list);
    expect(r.map((x) => [x.entry.pseudonym, x.rank])).toEqual([
      ['A', 1],
      ['B', 2],
      ['C', 2],
      ['D', 4],
    ]);
    expect(r.filter((x) => x.tied).map((x) => x.entry.pseudonym)).toEqual(['B', 'C']);
  });

  it('Dicht (1, 2, 2, 3) und „früherer Eintrag gewinnt“ (1, 2, 3, 4)', () => {
    expect(computeRanking({ ...c, tiePolicy: 'dense' }, list).map((x) => x.rank)).toEqual([1, 2, 2, 3]);
    expect(computeRanking({ ...c, tiePolicy: 'earliestWins' }, list).map((x) => x.rank)).toEqual([1, 2, 3, 4]);
  });

  it('Aufsteigend sortiert für „kleinster Wert“', () => {
    expect(computeRanking({ ...c, direction: 'asc' }, list).map((x) => x.entry.pseudonym)).toEqual(['D', 'B', 'C', 'A']);
  });

  it('Deterministisch unabhängig von der Eingabereihenfolge', () => {
    const a = computeRanking(c, list).map((x) => x.entry.id);
    const b = computeRanking(c, [...list].reverse()).map((x) => x.entry.id);
    expect(b).toEqual(a);
  });

  it('Gleichstand innerhalb der Messauflösung (0,01 mm)', () => {
    let l: Entry[] = [];
    l = enter(c, l, draft('X', 140.001));
    l = enter(c, l, draft('Y', 140.004));
    expect(computeRanking(c, l).map((x) => x.rank)).toEqual([1, 1]);
  });

  it('Rückzug entfernt die Teilnahme aus der aktiven Rangliste', () => {
    const withdrawn = list.map((e) => (e.pseudonym === 'A' ? withdrawEntry(e, NOW) : e));
    const r = computeRanking(c, withdrawn);
    expect(r.map((x) => x.entry.pseudonym)).toEqual(['B', 'C', 'D']);
    expect(r[0]!.rank).toBe(1);
    // Pseudonym ist danach wieder frei
    expect(submitEntry(c, withdrawn, draft('A', 120), NOW, 'z').ok).toBe(true);
  });
});

describe('Dateiaustausch und Datentrennung', () => {
  it('Paket enthält weder Besitzer-ID noch alle Einladungscodes', () => {
    const c = comp({ visibility: 'inviteOnly', inviteCodes: [{ code: 'SECRET2345', createdAt: '' }, { code: 'OTHER23456', createdAt: '' }] });
    const pkg = createCompetitionPackage(c, 'SECRET2345', NOW);
    const json = JSON.stringify(pkg);
    expect(json).not.toContain('owner');
    expect(json).not.toContain('OTHER23456');
    expect(CompetitionPackageSchema.safeParse(pkg).success).toBe(true);
  });

  it('Teilnahme-Datei enthält genau einen freigegebenen Wert und keine Profildaten', () => {
    const c = comp();
    const r = submitEntry(c, [], draft('A', 133.3), NOW, 'e-file');
    if (!r.ok) throw new Error();
    const file = createEntryFile(r.entry, NOW);
    expect(Object.keys(file.entry).sort()).toEqual(['competitionId', 'consentAt', 'id', 'protocol', 'provenance', 'pseudonym', 'submittedAt', 'submittedValue'].sort());
    const imported = acceptEntryFile(c, [], file, NOW);
    expect(imported.ok).toBe(true);
    expect(acceptEntryFile(c, imported.ok ? [imported.entry] : [], file, NOW).ok).toBe(false); // doppelt
    expect(acceptEntryFile(comp({ id: 'other' }), [], file, NOW).ok).toBe(false);
    expect(acceptEntryFile(c, [], { format: 'nope' }, NOW).ok).toBe(false);
  });

  it('Wert aus Profil wird nur für die gewählte Metrik abgeleitet', () => {
    const content = defaultContent();
    const r = resolveModel(content);
    if (!r.ok) throw new Error();
    const m = computeModelMetrics(r.model);
    expect(valueFromProfile({ kind: 'length' }, content, m)).toBe(131.2);
    expect(valueFromProfile({ kind: 'circumference', position: 'mid' }, content, m)).toBeCloseTo(116.6, 9);
    expect(valueFromProfile({ kind: 'heightRatio' }, content, m)).toBeNull();
    expect(valueFromProfile({ kind: 'referenceDeviation', datasetId: 'veale2015-erect-length' }, content, m)).toBeCloseTo(0, 9);
  });

  it('Synthetische Teilnehmende sind gekennzeichnet, gültig und reproduzierbar', () => {
    const c = comp();
    let n = 0;
    const a = generateSyntheticEntries(c, 20, 99, NOW, () => `s${n++}`);
    n = 0;
    const b = generateSyntheticEntries(c, 20, 99, NOW, () => `s${n++}`);
    expect(a).toEqual(b);
    expect(a.every((e) => e.provenance === 'synthetic' && e.submittedValue > 0)).toBe(true);
    expect(computeRanking(c, a)).toHaveLength(20);
    // auch in Wettbewerben mit Einladungspflicht (lokal erzeugt, ohne Code)
    expect(computeRanking({ ...c, visibility: 'inviteOnly' }, a)).toHaveLength(20);
  });
});
