'use client';
import { Ban, Download, FileDown, FileUp, Plus, Settings2, Ticket, Trash2, Trophy, Undo2, Users } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  acceptEntryFile,
  activeEntries,
  CompetitionPackageSchema,
  competitionFormat,
  competitionFormatLabel,
  competitionFromPackage,
  competitionPhase,
  createCompetitionPackage,
  createEntryFile,
  generateSyntheticEntries,
  metricLabel,
  phaseLabel,
  rankableEntries,
  requiredExtras,
  revokeInvite,
  submitEntry,
  valueFromProfile,
  withdrawEntry,
  type Competition,
  type Entry,
} from '@/domain/competition/competition';
import { DEFAULT_KNOCKOUT } from '@/domain/competition/bracket';
import { competitionRanking, heightClassesFrom } from '@/domain/competition/formats';
import { LOCALE_TAG } from '@/domain/i18n/locale';
import { createCode, createId } from '@/domain/id';
import { datasetById, datasetLabel, SOURCES } from '@/domain/statistics/datasets';
import { formatLength, fromMm, lengthUnitFor, parseDecimal, toMm } from '@/domain/units';
import { PageHeader } from '@/components/shell/PageHeader';
import { Dialog } from '@/components/ui/Dialog';
import { toast } from '@/components/ui/toast';
import { computeModelData } from '@/components/model/useModelData';
import { downloadText } from '@/components/studio/PrintDialog';
import { useLocale, useT } from '@/i18n';
import { useSettings } from '@/state/settings';
import { deleteCompetition, deleteEntry, listCompetitions, listEntries, localOwnerId, putCompetition, putEntries, putEntry } from '@/storage/competitions';
import { listProfiles } from '@/storage/profiles';
import { CompetitionForm } from './CompetitionForm';
import { BracketCard, ClassRankingCard, GuessCard, heightClassLabel, LineupCard, TeamRankingCard } from './CompetitionResults';
import { formatDateTimeShort, formatMetricValue, inputNumber, metricInputUnit, parseMetricInput } from './metricInput';

const PHASE_CLS = { draft: '', scheduled: 'info', open: 'success', closed: '', archived: '' } as const;
export const EXTERNAL_OWNER = 'external';

const bySubmission = (a: Entry, b: Entry) => Date.parse(a.submittedAt) - Date.parse(b.submittedAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Lokale Besitzer-ID (wird beim ersten Aufruf geschrieben – daher nicht in einer Live-Query). */
function useOwnerId(): string | undefined {
  const [id, setId] = useState<string>();
  useEffect(() => {
    let alive = true;
    localOwnerId().then((v) => alive && setId(v));
    return () => {
      alive = false;
    };
  }, []);
  return id;
}

export function CompetitionsPage() {
  const t = useT();
  const tc = t.competitions;
  const locale = useLocale();
  const competitions = useLiveQuery(() => listCompetitions(), []);
  const ownerId = useOwnerId();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Competition | undefined>();
  const pkgRef = useRef<HTMLInputElement>(null);
  const selected = competitions?.find((c) => c.id === selectedId) ?? competitions?.[0];

  return (
    <>
      <PageHeader title={t.nav.competitions.label} subtitle={tc.subtitle}>
        <button type="button" className="btn hide-mobile" onClick={() => pkgRef.current?.click()}>
          <FileUp size={15} /> {tc.importInvite}
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={!ownerId}
          onClick={() => {
            setEditing(undefined);
            setFormOpen(true);
          }}
          data-testid="btn-new-competition"
        >
          <Plus size={15} /> {t.common.new}
        </button>
      </PageHeader>
      <input
        ref={pkgRef}
        type="file"
        accept="application/json,.json"
        hidden
        data-testid="import-package"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          try {
            const pkg = CompetitionPackageSchema.parse(JSON.parse(await f.text()));
            const c: Competition = competitionFromPackage(pkg, EXTERNAL_OWNER);
            await putCompetition(c);
            setSelectedId(c.id);
            toast.success(tc.inviteImported(c.title));
          } catch {
            toast.error(tc.invalidInvite);
          }
        }}
      />
      <div className="page">
        <div className="callout">
          <Trophy size={16} />
          <div className="small">
            {tc.disclaimer.a}
            <strong>{tc.disclaimer.strong1}</strong>
            {tc.disclaimer.b}
            <strong>{tc.disclaimer.strong2}</strong>
            {tc.disclaimer.c}
          </div>
        </div>
        <div className="comp-layout">
          <aside className="card" aria-label={tc.list}>
            <div className="card-head">
              <h2>{tc.list}</h2>
            </div>
            <div className="card-body comp-list">
              {(competitions ?? []).length === 0 && <p className="small muted">{tc.empty}</p>}
              {(competitions ?? []).map((c) => {
                const phase = competitionPhase(c, new Date());
                return (
                  <button key={c.id} type="button" className="list-btn" aria-current={selected?.id === c.id ? 'true' : undefined} onClick={() => setSelectedId(c.id)}>
                    <span className="row" style={{ width: '100%' }}>
                      <strong>{c.title}</strong>
                      <span className="spacer" />
                      <span className={`badge ${PHASE_CLS[phase]}`}>{phaseLabel(phase, locale)}</span>
                    </span>
                    <span className="small muted">
                      {competitionFormat(c) !== 'ranking' && `${competitionFormatLabel(competitionFormat(c), locale)} · `}
                      {metricLabel(c.metric, locale)}
                      {competitionFormat(c) !== 'guess' && ` · ${tc.direction[c.direction]}`}
                      {c.ownerId === EXTERNAL_OWNER && ` · ${tc.invitation}`}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>
          {selected ? (
            <CompetitionDetail
              key={selected.id}
              c={selected}
              onEdit={() => {
                setEditing(selected);
                setFormOpen(true);
              }}
              onDeleted={() => setSelectedId(null)}
            />
          ) : (
            <div className="card empty">
              <Trophy size={28} />
              <p>{tc.noneSelected}</p>
            </div>
          )}
        </div>
      </div>
      {formOpen && ownerId && (
        <CompetitionForm
          open
          ownerId={ownerId}
          {...(editing ? { initial: editing } : {})}
          onClose={() => setFormOpen(false)}
          onSave={async (c) => {
            await putCompetition(c);
            setSelectedId(c.id);
            setFormOpen(false);
            toast.success(tc.saved);
          }}
        />
      )}
    </>
  );
}

function CompetitionDetail({ c, onEdit, onDeleted }: { c: Competition; onEdit: () => void; onDeleted: () => void }) {
  const t = useT();
  const tc = t.competitions;
  const locale = useLocale();
  const tag = LOCALE_TAG[locale];
  const unitSystem = useSettings((s) => s.unitSystem);
  const entries = useLiveQuery(() => listEntries(c.id), [c.id]);
  const profiles = useLiveQuery(() => listProfiles(), []);
  const phase = competitionPhase(c, new Date());
  const format = competitionFormat(c);
  const isGuess = format === 'guess';
  // Rangliste gemäß Format; beim Schätz-Duell erst nach dem Ende. Die Phase löst die Neuberechnung aus,
  // weil die Auflösung vom aktuellen Zeitpunkt abhängt.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const ranking = useMemo(() => competitionRanking(c, entries ?? [], new Date()), [c, entries, phase]);
  const rows = useMemo(
    () => ranking ?? rankableEntries(c, entries ?? []).sort(bySubmission).map((entry) => ({ entry, rank: null, tied: false, score: null })),
    [ranking, c, entries],
  );
  const external = c.ownerId === EXTERNAL_OWNER;
  const unit = lengthUnitFor(unitSystem);
  const dataset = c.metric.kind === 'referenceDeviation' ? datasetById(c.metric.datasetId) : undefined;
  const knockout = c.knockout ?? DEFAULT_KNOCKOUT;
  const [joinOpen, setJoinOpen] = useState(false);
  const [synthN, setSynthN] = useState(12);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [toWithdraw, setToWithdraw] = useState<Entry | null>(null);
  const entryFileRef = useRef<HTMLInputElement>(null);
  const active = activeEntries(entries ?? [], c.id);
  const withdrawn = (entries ?? []).filter((e) => e.withdrawnAt);

  const p = c.protocol;
  return (
    <section className="stack" style={{ minWidth: 0 }} aria-labelledby="comp-title">
      <div className="card">
        <div className="card-head">
          <h2 id="comp-title" style={{ textTransform: 'none', letterSpacing: 0, fontSize: 15, color: 'var(--text)' }}>
            {c.title}
          </h2>
          <span className={`badge ${PHASE_CLS[phase]}`}>{phaseLabel(phase, locale)}</span>
          {external && <span className="badge info">{tc.external}</span>}
          <span className="spacer" />
          {!external && (
            <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={tc.editAria} title={tc.edit} onClick={onEdit}>
              <Settings2 size={15} />
            </button>
          )}
          <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={tc.deleteAria} title={t.common.delete} onClick={() => setConfirmDelete(true)}>
            <Trash2 size={15} />
          </button>
        </div>
        <div className="card-body">
          {c.description && <p className="muted">{c.description}</p>}
          <dl className="kv">
            <dt>{tc.format}</dt>
            <dd data-testid="competition-format-label">{competitionFormatLabel(format, locale)}</dd>
            <dt>{tc.criterion}</dt>
            <dd>{metricLabel(c.metric, locale)}</dd>
            <dt>{tc.goal}</dt>
            <dd>{isGuess ? tc.goalGuess : tc.directionWins[c.direction]}</dd>
            {dataset && (
              <>
                <dt>{tc.average}</dt>
                <dd className="small">{tc.averageValue(formatLength(dataset.distribution.meanMm, unit), datasetLabel(dataset, locale), SOURCES[dataset.source].shortCitation)}</dd>
              </>
            )}
            {format === 'knockout' && (
              <>
                <dt>{tc.seeding}</dt>
                <dd>{knockout.seeding === 'value' ? tc.seedingValue : tc.seedingRandom(knockout.seed)}</dd>
              </>
            )}
            {c.heightClasses && (
              <>
                <dt>{tc.classes}</dt>
                <dd className="small">{heightClassesFrom(c.heightClasses.boundariesMm).map((k) => heightClassLabel(k, tc.classRanking, unitSystem)).join(' · ')}</dd>
              </>
            )}
            {c.teams && (
              <>
                <dt>{tc.teams}</dt>
                <dd>{tc.teamsMin(c.teams.minSize)}</dd>
              </>
            )}
            <dt>{tc.protocol}</dt>
            <dd className="small">
              {t.enums.state[p.state]}, {t.enums.lengthRef[p.lengthReference]}, {t.enums.lengthPath[p.lengthPath]}, {tc.circumferenceAt(t.enums.circPos[p.primaryCircumference])},{' '}
              {t.enums.measuredBy[p.measuredBy]}
            </dd>
            <dt>{tc.period}</dt>
            <dd>
              {formatDateTimeShort(c.startAt, tag)} – {formatDateTimeShort(c.endAt, tag)}
            </dd>
            <dt>{tc.participants}</dt>
            <dd>
              {active.length} / {c.participantLimit}
            </dd>
            <dt>{tc.tie}</dt>
            <dd>{tc.tieShort[c.tiePolicy]}</dd>
          </dl>
          <div className="row">
            <button type="button" className="btn btn-primary" disabled={phase !== 'open'} onClick={() => setJoinOpen(true)} data-testid="btn-join">
              <Users size={15} /> {external ? tc.createEntryFile : tc.join}
            </button>
            {!external && (
              <>
                <button type="button" className="btn" onClick={() => entryFileRef.current?.click()}>
                  <FileUp size={15} /> {tc.importEntryFile}
                </button>
                <input
                  ref={entryFileRef}
                  type="file"
                  accept="application/json,.json"
                  hidden
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    let json: unknown;
                    try {
                      json = JSON.parse(await f.text());
                    } catch {
                      toast.error(tc.invalidFile);
                      return;
                    }
                    const r = acceptEntryFile(c, entries ?? [], json, new Date(), locale);
                    if (!r.ok) return toast.error(r.errors.join(' '));
                    await putEntry(r.entry);
                    toast.success(`${tc.entryImported(r.entry.pseudonym)}${r.warnings.length ? ' ' + r.warnings.join(' ') : ''}`);
                  }}
                />
              </>
            )}
          </div>
        </div>
      </div>

      {isGuess && <GuessCard c={c} external={external} />}
      {format === 'knockout' && <BracketCard c={c} entries={entries ?? []} provisional={phase === 'open' || phase === 'scheduled'} />}

      <div className="card">
        <div className="card-head">
          <h2>{tc.ranking}</h2>
          <span className="small faint">{tc.rankingHint}</span>
        </div>
        <div className="card-body">
          {isGuess && !ranking && rows.length > 0 && <p className="small muted">{tc.guessPending}</p>}
          {rows.length === 0 ? (
            <p className="small muted">{tc.noEntries}</p>
          ) : (
            <div className="table-wrap">
              <table className="table" data-testid="ranking-table">
                <thead>
                  <tr>
                    <th className="num">{tc.col.rank}</th>
                    <th>{tc.col.pseudonym}</th>
                    <th className="num">{isGuess ? tc.col.guess : tc.col.value}</th>
                    {isGuess && <th className="num">{tc.col.difference}</th>}
                    {c.teams && <th>{tc.col.team}</th>}
                    <th>{tc.col.provenance}</th>
                    <th>{tc.col.submitted}</th>
                    <th className="num">
                      <span className="sr-only">{tc.col.actions}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.entry.id}>
                      <td className="num">
                        {r.rank ?? '–'}
                        {r.tied && <span className="faint small"> {tc.tied}</span>}
                      </td>
                      <td>{r.entry.pseudonym}</td>
                      <td className="num">{formatMetricValue(c, r.entry.submittedValue, unitSystem)}</td>
                      {isGuess && <td className="num">{r.score === null ? '–' : formatMetricValue(c, r.score, unitSystem)}</td>}
                      {c.teams && <td>{r.entry.team ?? '–'}</td>}
                      <td>
                        {r.entry.provenance === 'synthetic' ? (
                          <span className="badge info">{tc.synthetic}</span>
                        ) : (
                          <span className="badge warning">{isGuess ? tc.guessBadge : t.provenance.selfReported.badge}</span>
                        )}
                      </td>
                      <td className="small muted">{formatDateTimeShort(r.entry.submittedAt, tag)}</td>
                      <td className="num">
                        <div className="row" style={{ justifyContent: 'flex-end', gap: 2, flexWrap: 'nowrap' }}>
                          {external && r.entry.provenance !== 'synthetic' && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon btn-sm"
                              title={tc.downloadEntry}
                              aria-label={tc.downloadEntryAria(r.entry.pseudonym)}
                              onClick={() => downloadText(tc.entryFileName(c.id.slice(0, 8)), JSON.stringify(createEntryFile(r.entry, new Date()), null, 2))}
                            >
                              <Download size={14} />
                            </button>
                          )}
                          <button type="button" className="btn btn-ghost btn-icon btn-sm" title={tc.withdraw} aria-label={tc.withdrawAria(r.entry.pseudonym)} onClick={() => setToWithdraw(r.entry)}>
                            <Undo2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {withdrawn.length > 0 && (
            <details className="small">
              <summary>{tc.withdrawnSummary(withdrawn.length)}</summary>
              <ul>
                {withdrawn.map((e) => (
                  <li key={e.id} className="row">
                    {e.pseudonym} · {new Date(e.withdrawnAt!).toLocaleString(tag)}
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => deleteEntry(e.id)}>
                      {tc.deletePermanently}
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      </div>

      <ClassRankingCard c={c} entries={entries ?? []} />
      <TeamRankingCard c={c} entries={entries ?? []} />
      {!isGuess && (phase === 'open' || phase === 'closed' || phase === 'archived') && ranking && <LineupCard c={c} ranking={ranking} />}

      {!external && (
        <div className="grid-2 comp-tools">
          <InviteCodes c={c} />
          <div className="card">
            <div className="card-head">
              <h2>{tc.syntheticTitle}</h2>
            </div>
            <div className="card-body">
              <p className="small muted">{tc.syntheticText}</p>
              <div className="row">
                <input className="input" type="number" min={1} max={200} value={synthN} onChange={(e) => setSynthN(Math.max(1, Math.min(200, Math.round(Number(e.target.value)))))} style={{ width: 90 }} aria-label={tc.syntheticCount} />
                <button
                  type="button"
                  className="btn"
                  disabled={phase !== 'open' && phase !== 'closed'}
                  onClick={async () => {
                    const free = Math.max(0, c.participantLimit - active.length);
                    const seed = Date.now() % 2147483647;
                    const list = generateSyntheticEntries(c, Math.min(synthN, free), seed, new Date(), createId);
                    await putEntries(list.map((e, i) => ({ ...e, pseudonym: `Synth-${String(active.length + i + 1).padStart(2, '0')}` })));
                    toast.info(tc.syntheticAdded(list.length, seed));
                  }}
                >
                  {tc.syntheticAdd}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={async () => {
                    for (const e of (entries ?? []).filter((x) => x.provenance === 'synthetic')) await deleteEntry(e.id);
                  }}
                >
                  {tc.syntheticRemove}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {joinOpen && <JoinDialog c={c} entries={entries ?? []} profiles={profiles ?? []} external={external} onClose={() => setJoinOpen(false)} />}

      <Dialog
        open={!!toWithdraw}
        onClose={() => setToWithdraw(null)}
        title={tc.withdrawTitle}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setToWithdraw(null)}>
              {t.common.cancel}
            </button>
            <button
              type="button"
              className="btn btn-danger"
              data-testid="confirm-withdraw"
              onClick={async () => {
                if (toWithdraw) await putEntry(withdrawEntry(toWithdraw, new Date()));
                setToWithdraw(null);
                toast.success(tc.withdrawn);
              }}
            >
              {tc.withdraw}
            </button>
          </>
        }
      >
        <p>{tc.withdrawText(toWithdraw?.pseudonym ?? '')}</p>
      </Dialog>

      <Dialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={tc.deleteTitle}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setConfirmDelete(false)}>
              {t.common.cancel}
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={async () => {
                await deleteCompetition(c.id);
                setConfirmDelete(false);
                onDeleted();
              }}
            >
              {t.common.delete}
            </button>
          </>
        }
      >
        <p>{tc.deleteText(entries?.length ?? 0)}</p>
      </Dialog>
    </section>
  );
}

function InviteCodes({ c }: { c: Competition }) {
  const ti = useT().competitions.invites;
  const [label, setLabel] = useState('');
  return (
    <div className="card">
      <div className="card-head">
        <Ticket size={14} />
        <h2>{ti.title}</h2>
      </div>
      <div className="card-body">
        {c.visibility !== 'inviteOnly' ? (
          <p className="small muted">{ti.privateNote}</p>
        ) : (
          <>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <input className="input" placeholder={ti.labelPlaceholder} maxLength={40} value={label} onChange={(e) => setLabel(e.target.value)} aria-label={ti.labelAria} />
              <button
                type="button"
                className="btn"
                onClick={async () => {
                  await putCompetition({ ...c, updatedAt: new Date().toISOString(), inviteCodes: [...c.inviteCodes, { code: createCode(10), createdAt: new Date().toISOString(), ...(label.trim() ? { label: label.trim() } : {}) }] });
                  setLabel('');
                }}
              >
                {ti.create}
              </button>
            </div>
            <ul className="codes">
              {c.inviteCodes.map((i) => (
                <li key={i.code} className={i.revokedAt ? 'revoked' : ''}>
                  <code>{i.code}</code>
                  <span className="small muted">{i.label ?? ''}</span>
                  <span className="spacer" />
                  {i.revokedAt ? (
                    <span className="badge danger">{ti.revoked}</span>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon btn-sm"
                        title={ti.download}
                        aria-label={ti.downloadAria(i.code)}
                        onClick={() => downloadText(ti.fileName(i.code), JSON.stringify(createCompetitionPackage(c, i.code, new Date()), null, 2))}
                      >
                        <FileDown size={14} />
                      </button>
                      <button type="button" className="btn btn-ghost btn-icon btn-sm" title={ti.revoke} aria-label={ti.revokeAria(i.code)} onClick={() => putCompetition(revokeInvite(c, i.code, new Date()))}>
                        <Ban size={14} />
                      </button>
                    </>
                  )}
                </li>
              ))}
            </ul>
            <p className="small faint">{ti.packageNote}</p>
          </>
        )}
      </div>
    </div>
  );
}

function JoinDialog({ c, entries, profiles, external, onClose }: { c: Competition; entries: Entry[]; profiles: Awaited<ReturnType<typeof listProfiles>>; external: boolean; onClose: () => void }) {
  const t = useT();
  const tc = t.competitions;
  const tj = tc.joinDialog;
  const locale = useLocale();
  const unitSystem = useSettings((s) => s.unitSystem);
  const unit = lengthUnitFor(unitSystem);
  const sep = locale === 'en' ? '.' : ',';
  const isGuess = competitionFormat(c) === 'guess';
  // Ein Tipp stammt nie aus einem Profil.
  const [source, setSource] = useState<'profile' | 'manual'>(profiles.length && !isGuess ? 'profile' : 'manual');
  const [profileId, setProfileId] = useState(profiles[0]?.id ?? '');
  const [manual, setManual] = useState('');
  const [pseudonym, setPseudonym] = useState('');
  const [consent, setConsent] = useState(false);
  const [invite, setInvite] = useState(c.inviteCodes.length === 1 && external ? c.inviteCodes[0]!.code : '');
  // Zusatzangaben (nur, wenn der Wettbewerb sie benötigt; jeweils eigene Freigabe)
  const extras = requiredExtras(c);
  const [heightText, setHeightText] = useState('');
  const [heightConsent, setHeightConsent] = useState(false);
  const [team, setTeam] = useState('');
  const [teamConsent, setTeamConsent] = useState(false);

  const dataset = c.metric.kind === 'referenceDeviation' ? datasetById(c.metric.datasetId) : undefined;
  const profile = profiles.find((p) => p.id === profileId);
  const fromProfile = useMemo(() => {
    if (!profile) return null;
    const d = computeModelData(profile, 'low', { locale, lengthUnit: unit });
    return d.metrics ? valueFromProfile(c.metric, profile, d.metrics) : null;
  }, [profile, c.metric, locale, unit]);
  // „Am nächsten am Durchschnitt“: Eingabe ist der Messwert, übermittelt wird nur |Wert − Mittelwert|.
  const manualParsed = parseMetricInput(c, manual, unitSystem);
  const manualValue = manualParsed === null ? null : dataset ? Math.abs(manualParsed - dataset.distribution.meanMm) : manualParsed;
  const value = source === 'profile' ? fromProfile : manualValue;
  // Messprotokoll nur bei Messwerten am Penis; sonst (Tipp, Körpergröße, freies Kriterium) das des Wettbewerbs –
  // so verrät der Eintrag nichts weiter über das Profil.
  const showProtocol = !isGuess && c.metric.kind !== 'bodyHeight' && c.metric.kind !== 'custom';
  const protocol = source === 'profile' && profile && showProtocol ? profile.measurementProtocol : c.protocol;
  const manualUnit = metricInputUnit(c, unitSystem);

  const heightGiven = extras.includes('bodyHeight') && heightText.trim() !== '';
  const heightParsed = parseDecimal(heightText);
  const heightMm = heightParsed === null ? null : toMm(heightParsed, unit);
  const profileHeight = source === 'profile' ? profile?.bodyParameters.heightMm : undefined;
  const teamGiven = extras.includes('team') && team.trim() !== '';
  const releasedExtras = [...(heightGiven && heightConsent ? [tj.extraHeight] : []), ...(teamGiven && teamConsent ? [tj.extraTeam] : [])];

  return (
    <Dialog
      open
      onClose={onClose}
      title={external ? tc.createEntryFile : tc.join}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t.common.cancel}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={value === null || !consent || !pseudonym.trim()}
            data-testid="join-submit"
            onClick={async () => {
              if (value === null) return;
              const proto = {
                state: protocol.state,
                lengthReference: protocol.lengthReference,
                lengthPath: protocol.lengthPath,
                primaryCircumference: protocol.primaryCircumference,
                measuredBy: protocol.measuredBy,
              };
              const r = submitEntry(
                c,
                entries,
                {
                  pseudonym,
                  value,
                  protocol: proto,
                  provenance: 'selfReported',
                  consent,
                  ...(external && invite.trim() ? { inviteCode: invite } : {}),
                  // Ungültige Eingabe wird nicht still verworfen, sondern von der Prüfung ausdrücklich gemeldet.
                  ...(heightGiven ? { bodyHeightMm: heightMm ?? Number.NaN, bodyHeightConsent: heightConsent } : {}),
                  ...(teamGiven ? { team, teamConsent } : {}),
                },
                new Date(),
                createId(),
                { ownerLocal: !external, locale },
              );
              if (!r.ok) return toast.error(r.errors.join(' '));
              await putEntry(r.entry);
              if (external) downloadText(tc.entryFileName(c.id.slice(0, 8)), JSON.stringify(createEntryFile(r.entry, new Date()), null, 2));
              toast.success(external ? tj.fileCreated : tj.saved);
              if (r.warnings.length) toast.info(r.warnings.join(' '));
              onClose();
            }}
          >
            {external ? tj.createAndDownload : tj.save}
          </button>
        </>
      }
    >
      {!isGuess && (
        <div className="segmented full" role="radiogroup" aria-label={tj.source}>
          <button type="button" role="radio" aria-checked={source === 'profile'} disabled={!profiles.length} onClick={() => setSource('profile')}>
            {tj.fromProfile}
          </button>
          <button type="button" role="radio" aria-checked={source === 'manual'} onClick={() => setSource('manual')}>
            {tj.manual}
          </button>
        </div>
      )}
      {source === 'profile' ? (
        <div className="field">
          <label className="field-label" htmlFor="j-prof">
            {tj.profile}
          </label>
          <select id="j-prof" className="select input" value={profileId} onChange={(e) => setProfileId(e.target.value)}>
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.alias}
              </option>
            ))}
          </select>
          {fromProfile === null ? <p className="field-msg error">{tj.profileNoValue}</p> : <p className="small muted">{tj.profileNote}</p>}
        </div>
      ) : (
        <div className="field">
          <label className="field-label" htmlFor="j-val">
            {isGuess ? tj.guessValue : dataset ? tj.measuredValue : metricLabel(c.metric, locale)} {manualUnit && `(${manualUnit})`}
          </label>
          <input id="j-val" className="input" inputMode="decimal" value={manual} onChange={(e) => setManual(e.target.value)} data-testid="join-value" />
          {isGuess && <p className="small muted">{tj.guessNote}</p>}
        </div>
      )}
      {dataset && <p className="small muted">{tj.deviationNote(formatLength(dataset.distribution.meanMm, unit), `${datasetLabel(dataset, locale)}, ${SOURCES[dataset.source].shortCitation}`)}</p>}
      <div className="callout">
        <span className="small">
          {source === 'manual' && showProtocol && tj.measuredPerProtocol}
          {isGuess ? tj.releasedGuess : tj.releasedValue}
          <strong data-testid="join-preview">{value === null ? '–' : formatMetricValue(c, value, unitSystem)}</strong>
          {showProtocol && (
            <>
              {tj.protocol}
              {t.enums.state[protocol.state]}, {t.enums.lengthRef[protocol.lengthReference]}
            </>
          )}
        </span>
      </div>
      <div className="grid-2">
        <div className="field">
          <label className="field-label" htmlFor="j-ps">
            {tj.pseudonym}
          </label>
          <input id="j-ps" className="input" maxLength={40} value={pseudonym} onChange={(e) => setPseudonym(e.target.value)} placeholder={tj.pseudonymPlaceholder} data-testid="join-pseudonym" />
        </div>
        {external && c.visibility === 'inviteOnly' && (
          <div className="field">
            <label className="field-label" htmlFor="j-inv">
              {tj.inviteCode}
            </label>
            <input id="j-inv" className="input" value={invite} onChange={(e) => setInvite(e.target.value)} />
          </div>
        )}
      </div>
      {extras.length > 0 && (
        <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }} data-testid="join-extras">
          <legend className="field-label">{tj.extras}</legend>
          {extras.includes('bodyHeight') && (
            <div className="field">
              <label className="field-label" htmlFor="j-height">
                {tj.height(unit)}
              </label>
              <div className="row" style={{ flexWrap: 'nowrap' }}>
                <input
                  id="j-height"
                  className="input"
                  inputMode="decimal"
                  autoComplete="off"
                  value={heightText}
                  aria-invalid={heightGiven && heightMm === null}
                  onChange={(e) => setHeightText(e.target.value)}
                  data-testid="join-height"
                />
                {profileHeight !== undefined && (
                  <button type="button" className="btn btn-sm" onClick={() => setHeightText(inputNumber(fromMm(profileHeight, unit), sep))}>
                    {tj.heightFromProfile(formatLength(profileHeight, unit))}
                  </button>
                )}
              </div>
              {heightGiven && heightMm === null ? <p className="field-msg error">{t.common.invalidNumber}</p> : <p className="small muted">{tj.heightHelp}</p>}
              <label className="switch">
                <input type="checkbox" checked={heightConsent} onChange={(e) => setHeightConsent(e.target.checked)} data-testid="join-height-consent" />
                <span className="small">{tj.heightConsent}</span>
              </label>
            </div>
          )}
          {extras.includes('team') && (
            <div className="field">
              <label className="field-label" htmlFor="j-team">
                {tj.team}
              </label>
              <input id="j-team" className="input" maxLength={40} autoComplete="off" value={team} onChange={(e) => setTeam(e.target.value)} data-testid="join-team" />
              <p className="small muted">{tj.teamHelp}</p>
              <label className="switch">
                <input type="checkbox" checked={teamConsent} onChange={(e) => setTeamConsent(e.target.checked)} data-testid="join-team-consent" />
                <span className="small">{tj.teamConsent}</span>
              </label>
            </div>
          )}
        </fieldset>
      )}
      <label className="switch">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="join-consent" />
        <span className="small">{tj.consent(external, releasedExtras)}</span>
      </label>
    </Dialog>
  );
}
