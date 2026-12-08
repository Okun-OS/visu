'use client';
import { Ban, Download, FileDown, FileUp, Plus, Settings2, Ticket, Trash2, Trophy, Undo2, Users } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  acceptEntryFile,
  activeEntries,
  CompetitionPackageSchema,
  competitionPhase,
  computeRanking,
  createCompetitionPackage,
  createEntryFile,
  generateSyntheticEntries,
  metricLabel,
  metricUnit,
  revokeInvite,
  submitEntry,
  valueFromProfile,
  withdrawEntry,
  type Competition,
  type Entry,
} from '@/domain/competition/competition';
import { createCode, createId } from '@/domain/id';
import { formatLength, formatNumber, formatPercent, formatVolume, lengthUnitFor, parseDecimal, toMm, type UnitSystem } from '@/domain/units';
import { PageHeader } from '@/components/shell/PageHeader';
import { Dialog } from '@/components/ui/Dialog';
import { toast } from '@/components/ui/toast';
import { computeModelData } from '@/components/model/useModelData';
import { downloadText } from '@/components/studio/PrintDialog';
import { CIRC_POS_LABEL, LENGTH_PATH_LABEL, LENGTH_REF_LABEL, MEASURED_BY_LABEL, STATE_LABEL } from '@/components/model/labels';
import { useSettings } from '@/state/settings';
import { deleteCompetition, deleteEntry, listCompetitions, listEntries, localOwnerId, putCompetition, putEntries, putEntry } from '@/storage/competitions';
import { listProfiles } from '@/storage/profiles';
import { CompetitionForm } from './CompetitionForm';

const PHASE_LABEL = { draft: 'Entwurf', scheduled: 'geplant', open: 'offen', closed: 'beendet', archived: 'archiviert' } as const;
const PHASE_CLS = { draft: '', scheduled: 'info', open: 'success', closed: '', archived: '' } as const;
export const EXTERNAL_OWNER = 'external';

export function formatMetricValue(c: Competition, v: number, unitSystem: UnitSystem): string {
  switch (metricUnit(c.metric)) {
    case 'mm':
      return formatLength(v, lengthUnitFor(unitSystem));
    case 'mm3':
      return formatVolume(v, unitSystem);
    case 'ratio':
      return formatPercent(v, 2);
    case 'custom':
      return `${formatNumber(v, 2)}${c.metric.kind === 'custom' && c.metric.unit ? ` ${c.metric.unit}` : ''}`;
  }
}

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
  const competitions = useLiveQuery(() => listCompetitions(), []);
  const ownerId = useOwnerId();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Competition | undefined>();
  const pkgRef = useRef<HTMLInputElement>(null);
  const selected = competitions?.find((c) => c.id === selectedId) ?? competitions?.[0];

  return (
    <>
      <PageHeader title="Competitions" subtitle="Freiwillige, private Wettbewerbe – lokal, ohne Server">
        <button type="button" className="btn hide-mobile" onClick={() => pkgRef.current?.click()}>
          <FileUp size={15} /> Einladung importieren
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
          <Plus size={15} /> Neu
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
            const c: Competition = { ...pkg.competition, ownerId: EXTERNAL_OWNER, inviteCodes: pkg.inviteCode ? [{ code: pkg.inviteCode, createdAt: pkg.exportedAt }] : [] };
            await putCompetition(c);
            setSelectedId(c.id);
            toast.success(`Einladung zu „${c.title}“ importiert. Du kannst jetzt eine Teilnahme-Datei erstellen.`);
          } catch {
            toast.error('Die Datei ist keine gültige Wettbewerbs-Einladung.');
          }
        }}
      />
      <div className="page">
        <div className="callout">
          <Trophy size={16} />
          <div className="small">
            Wettbewerbe sind freiwillig und nur für Erwachsene. Werte sind <strong>unverifizierte Selbstauskünfte</strong> (keine
            Fotoverifizierung). Ranglisten sind rein numerisch und <strong>kein Maß für den Wert eines Menschen</strong>. Teilnahme und
            Rückzug sind jederzeit möglich; übertragen wird nur ein einzelner, ausdrücklich freigegebener Wert unter Pseudonym.
          </div>
        </div>
        <div className="comp-layout">
          <aside className="card" aria-label="Wettbewerbe">
            <div className="card-head">
              <h2>Wettbewerbe</h2>
            </div>
            <div className="card-body comp-list">
              {(competitions ?? []).length === 0 && <p className="small muted">Noch keine Wettbewerbe. Lege einen privaten Wettbewerb an.</p>}
              {(competitions ?? []).map((c) => {
                const phase = competitionPhase(c, new Date());
                return (
                  <button key={c.id} type="button" className="list-btn" aria-current={selected?.id === c.id ? 'true' : undefined} onClick={() => setSelectedId(c.id)}>
                    <span className="row" style={{ width: '100%' }}>
                      <strong>{c.title}</strong>
                      <span className="spacer" />
                      <span className={`badge ${PHASE_CLS[phase]}`}>{PHASE_LABEL[phase]}</span>
                    </span>
                    <span className="small muted">
                      {metricLabel(c.metric)} · {c.direction === 'desc' ? 'größter Wert' : 'kleinster Wert'}
                      {c.ownerId === EXTERNAL_OWNER && ' · Einladung'}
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
              <p>Kein Wettbewerb ausgewählt.</p>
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
            toast.success('Wettbewerb gespeichert.');
          }}
        />
      )}
    </>
  );
}

function CompetitionDetail({ c, onEdit, onDeleted }: { c: Competition; onEdit: () => void; onDeleted: () => void }) {
  const unitSystem = useSettings((s) => s.unitSystem);
  const entries = useLiveQuery(() => listEntries(c.id), [c.id]);
  const profiles = useLiveQuery(() => listProfiles(), []);
  const ranking = useMemo(() => computeRanking(c, entries ?? []), [c, entries]);
  const phase = competitionPhase(c, new Date());
  const external = c.ownerId === EXTERNAL_OWNER;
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
          <span className={`badge ${PHASE_CLS[phase]}`}>{PHASE_LABEL[phase]}</span>
          {external && <span className="badge info">Einladung (fremder Wettbewerb)</span>}
          <span className="spacer" />
          {!external && (
            <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Wettbewerb bearbeiten" title="Bearbeiten" onClick={onEdit}>
              <Settings2 size={15} />
            </button>
          )}
          <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Wettbewerb löschen" title="Löschen" onClick={() => setConfirmDelete(true)}>
            <Trash2 size={15} />
          </button>
        </div>
        <div className="card-body">
          {c.description && <p className="muted">{c.description}</p>}
          <dl className="kv">
            <dt>Kriterium</dt>
            <dd>
              {metricLabel(c.metric)} – {c.direction === 'desc' ? 'größter Wert gewinnt' : 'kleinster Wert gewinnt'}
            </dd>
            <dt>Protokoll</dt>
            <dd className="small">
              {STATE_LABEL[p.state]}, {LENGTH_REF_LABEL[p.lengthReference]}, {LENGTH_PATH_LABEL[p.lengthPath]}, Umfang {CIRC_POS_LABEL[p.primaryCircumference]},{' '}
              {MEASURED_BY_LABEL[p.measuredBy]}
            </dd>
            <dt>Zeitraum</dt>
            <dd>
              {new Date(c.startAt).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })} – {new Date(c.endAt).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}
            </dd>
            <dt>Teilnehmende</dt>
            <dd>
              {active.length} / {c.participantLimit}
            </dd>
            <dt>Gleichstand</dt>
            <dd>{c.tiePolicy === 'shared' ? 'gleicher Rang' : c.tiePolicy === 'dense' ? 'gleicher Rang ohne Lücke' : 'früherer Eintrag gewinnt'}</dd>
          </dl>
          <div className="row">
            <button type="button" className="btn btn-primary" disabled={phase !== 'open'} onClick={() => setJoinOpen(true)} data-testid="btn-join">
              <Users size={15} /> {external ? 'Teilnahme-Datei erstellen' : 'Teilnehmen'}
            </button>
            {!external && (
              <>
                <button type="button" className="btn" onClick={() => entryFileRef.current?.click()}>
                  <FileUp size={15} /> Teilnahme-Datei importieren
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
                      toast.error('Ungültige Datei.');
                      return;
                    }
                    const r = acceptEntryFile(c, entries ?? [], json, new Date());
                    if (!r.ok) return toast.error(r.errors.join(' '));
                    await putEntry(r.entry);
                    toast.success(`Teilnahme von „${r.entry.pseudonym}“ importiert.${r.warnings.length ? ' ' + r.warnings.join(' ') : ''}`);
                  }}
                />
              </>
            )}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-head">
          <h2>Rangliste</h2>
          <span className="small faint">numerisch · unverifiziert</span>
        </div>
        <div className="card-body">
          {ranking.length === 0 ? (
            <p className="small muted">Noch keine gültigen Einträge.</p>
          ) : (
            <div className="table-wrap">
              <table className="table" data-testid="ranking-table">
                <thead>
                  <tr>
                    <th className="num">Rang</th>
                    <th>Pseudonym</th>
                    <th className="num">Wert</th>
                    <th>Herkunft</th>
                    <th>Eingereicht</th>
                    <th className="num">
                      <span className="sr-only">Aktionen</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {ranking.map((r) => (
                    <tr key={r.entry.id}>
                      <td className="num">
                        {r.rank}
                        {r.tied && <span className="faint small"> (geteilt)</span>}
                      </td>
                      <td>{r.entry.pseudonym}</td>
                      <td className="num">{formatMetricValue(c, r.entry.submittedValue, unitSystem)}</td>
                      <td>
                        {r.entry.provenance === 'synthetic' ? <span className="badge info">synthetisch</span> : <span className="badge warning">Selbstauskunft · unverifiziert</span>}
                      </td>
                      <td className="small muted">{new Date(r.entry.submittedAt).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}</td>
                      <td className="num">
                        <div className="row" style={{ justifyContent: 'flex-end', gap: 2, flexWrap: 'nowrap' }}>
                          {external && r.entry.provenance !== 'synthetic' && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon btn-sm"
                              title="Teilnahme-Datei herunterladen"
                              aria-label={`Teilnahme-Datei von ${r.entry.pseudonym} herunterladen`}
                              onClick={() => downloadText(`visu-teilnahme-${c.id.slice(0, 8)}.json`, JSON.stringify(createEntryFile(r.entry, new Date()), null, 2))}
                            >
                              <Download size={14} />
                            </button>
                          )}
                          <button type="button" className="btn btn-ghost btn-icon btn-sm" title="Zurückziehen" aria-label={`${r.entry.pseudonym} zurückziehen`} onClick={() => setToWithdraw(r.entry)}>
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
              <summary>Zurückgezogen ({withdrawn.length}) – nicht in der Rangliste</summary>
              <ul>
                {withdrawn.map((e) => (
                  <li key={e.id} className="row">
                    {e.pseudonym} · {new Date(e.withdrawnAt!).toLocaleString('de-DE')}
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => deleteEntry(e.id)}>
                      endgültig löschen
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      </div>

      {!external && (
        <div className="grid-2 comp-tools">
          <InviteCodes c={c} />
          <div className="card">
            <div className="card-head">
              <h2>Synthetische Testteilnehmende</h2>
            </div>
            <div className="card-body">
              <p className="small muted">Erzeugt per Seed reproduzierbare, klar als „synthetisch“ markierte Einträge aus klinischen Referenzverteilungen – zum Testen der Rangliste.</p>
              <div className="row">
                <input className="input" type="number" min={1} max={200} value={synthN} onChange={(e) => setSynthN(Math.max(1, Math.min(200, Math.round(Number(e.target.value)))))} style={{ width: 90 }} aria-label="Anzahl" />
                <button
                  type="button"
                  className="btn"
                  disabled={phase !== 'open' && phase !== 'closed'}
                  onClick={async () => {
                    const free = Math.max(0, c.participantLimit - active.length);
                    const seed = Date.now() % 2147483647;
                    const list = generateSyntheticEntries(c, Math.min(synthN, free), seed, new Date(), createId);
                    await putEntries(list.map((e, i) => ({ ...e, pseudonym: `Synth-${String(active.length + i + 1).padStart(2, '0')}` })));
                    toast.info(`${list.length} synthetische Einträge hinzugefügt (Seed ${seed}).`);
                  }}
                >
                  Hinzufügen
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={async () => {
                    for (const e of (entries ?? []).filter((x) => x.provenance === 'synthetic')) await deleteEntry(e.id);
                  }}
                >
                  Synthetische entfernen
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
        title="Teilnahme zurückziehen?"
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setToWithdraw(null)}>
              Abbrechen
            </button>
            <button
              type="button"
              className="btn btn-danger"
              data-testid="confirm-withdraw"
              onClick={async () => {
                if (toWithdraw) await putEntry(withdrawEntry(toWithdraw, new Date()));
                setToWithdraw(null);
                toast.success('Teilnahme zurückgezogen.');
              }}
            >
              Zurückziehen
            </button>
          </>
        }
      >
        <p>„{toWithdraw?.pseudonym}“ wird sofort aus der aktiven Rangliste entfernt.</p>
      </Dialog>

      <Dialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Wettbewerb löschen?"
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setConfirmDelete(false)}>
              Abbrechen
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
              Löschen
            </button>
          </>
        }
      >
        <p>Der Wettbewerb und alle {entries?.length ?? 0} Einträge werden lokal gelöscht.</p>
      </Dialog>
    </section>
  );
}

function InviteCodes({ c }: { c: Competition }) {
  const [label, setLabel] = useState('');
  return (
    <div className="card">
      <div className="card-head">
        <Ticket size={14} />
        <h2>Einladungen</h2>
      </div>
      <div className="card-body">
        {c.visibility !== 'inviteOnly' ? (
          <p className="small muted">Privater Wettbewerb: Teilnahme nur auf diesem Gerät. Für Einladungen die Sichtbarkeit auf „Nur mit Einladungscode“ stellen.</p>
        ) : (
          <>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <input className="input" placeholder="Bezeichnung (optional)" maxLength={40} value={label} onChange={(e) => setLabel(e.target.value)} aria-label="Bezeichnung des Einladungscodes" />
              <button
                type="button"
                className="btn"
                onClick={async () => {
                  await putCompetition({ ...c, updatedAt: new Date().toISOString(), inviteCodes: [...c.inviteCodes, { code: createCode(10), createdAt: new Date().toISOString(), ...(label.trim() ? { label: label.trim() } : {}) }] });
                  setLabel('');
                }}
              >
                Code erzeugen
              </button>
            </div>
            <ul className="codes">
              {c.inviteCodes.map((i) => (
                <li key={i.code} className={i.revokedAt ? 'revoked' : ''}>
                  <code>{i.code}</code>
                  <span className="small muted">{i.label ?? ''}</span>
                  <span className="spacer" />
                  {i.revokedAt ? (
                    <span className="badge danger">widerrufen</span>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon btn-sm"
                        title="Einladungspaket herunterladen"
                        aria-label={`Einladungspaket für ${i.code} herunterladen`}
                        onClick={() => downloadText(`visu-einladung-${i.code}.json`, JSON.stringify(createCompetitionPackage(c, i.code, new Date()), null, 2))}
                      >
                        <FileDown size={14} />
                      </button>
                      <button type="button" className="btn btn-ghost btn-icon btn-sm" title="Widerrufen" aria-label={`${i.code} widerrufen`} onClick={() => putCompetition(revokeInvite(c, i.code, new Date()))}>
                        <Ban size={14} />
                      </button>
                    </>
                  )}
                </li>
              ))}
            </ul>
            <p className="small faint">Das Einladungspaket enthält nur die Wettbewerbsregeln und diesen einen Code – keine Teilnehmerdaten.</p>
          </>
        )}
      </div>
    </div>
  );
}

function JoinDialog({ c, entries, profiles, external, onClose }: { c: Competition; entries: Entry[]; profiles: Awaited<ReturnType<typeof listProfiles>>; external: boolean; onClose: () => void }) {
  const unitSystem = useSettings((s) => s.unitSystem);
  const unit = lengthUnitFor(unitSystem);
  const [source, setSource] = useState<'profile' | 'manual'>(profiles.length ? 'profile' : 'manual');
  const [profileId, setProfileId] = useState(profiles[0]?.id ?? '');
  const [manual, setManual] = useState('');
  const [pseudonym, setPseudonym] = useState('');
  const [consent, setConsent] = useState(false);
  const [invite, setInvite] = useState(c.inviteCodes.length === 1 && external ? c.inviteCodes[0]!.code : '');
  const mu = metricUnit(c.metric);

  const profile = profiles.find((p) => p.id === profileId);
  const fromProfile = useMemo(() => {
    if (!profile) return null;
    const d = computeModelData(profile, 'low');
    return d.metrics ? valueFromProfile(c.metric, profile, d.metrics) : null;
  }, [profile, c.metric]);
  const manualParsed = parseDecimal(manual);
  const manualValue = manualParsed === null ? null : mu === 'mm' ? toMm(manualParsed, unit) : mu === 'mm3' ? manualParsed * (unitSystem === 'imperial' ? 16387.064 : 1000) : mu === 'ratio' ? manualParsed / 100 : manualParsed;
  const value = source === 'profile' ? fromProfile : manualValue;
  const protocol = source === 'profile' && profile ? profile.measurementProtocol : c.protocol;
  const manualUnit = mu === 'mm' ? unit : mu === 'mm3' ? (unitSystem === 'imperial' ? 'in³' : 'ml') : mu === 'ratio' ? '%' : c.metric.kind === 'custom' ? c.metric.unit : '';

  return (
    <Dialog
      open
      onClose={onClose}
      title={external ? 'Teilnahme-Datei erstellen' : 'Teilnehmen'}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Abbrechen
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
              const r = submitEntry(c, entries, { pseudonym, value, protocol: proto, provenance: 'selfReported', consent, ...(external && invite.trim() ? { inviteCode: invite } : {}) }, new Date(), createId(), { ownerLocal: !external });
              if (!r.ok) return toast.error(r.errors.join(' '));
              await putEntry(r.entry);
              if (external) downloadText(`visu-teilnahme-${c.id.slice(0, 8)}.json`, JSON.stringify(createEntryFile(r.entry, new Date()), null, 2));
              toast.success(external ? 'Teilnahme-Datei erstellt. Sende sie an die veranstaltende Person.' : 'Teilnahme gespeichert.');
              if (r.warnings.length) toast.info(r.warnings.join(' '));
              onClose();
            }}
          >
            {external ? 'Erstellen & herunterladen' : 'Teilnahme speichern'}
          </button>
        </>
      }
    >
      <div className="segmented full" role="radiogroup" aria-label="Quelle des Werts">
        <button type="button" role="radio" aria-checked={source === 'profile'} disabled={!profiles.length} onClick={() => setSource('profile')}>
          Aus lokalem Profil
        </button>
        <button type="button" role="radio" aria-checked={source === 'manual'} onClick={() => setSource('manual')}>
          Wert eingeben
        </button>
      </div>
      {source === 'profile' ? (
        <div className="field">
          <label className="field-label" htmlFor="j-prof">
            Profil
          </label>
          <select id="j-prof" className="select input" value={profileId} onChange={(e) => setProfileId(e.target.value)}>
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.alias}
              </option>
            ))}
          </select>
          <p className="small muted">Es wird ausschließlich der unten angezeigte Einzelwert übernommen – das Profil selbst bleibt privat.</p>
        </div>
      ) : (
        <div className="field">
          <label className="field-label" htmlFor="j-val">
            {metricLabel(c.metric)} {manualUnit && `(${manualUnit})`}
          </label>
          <input id="j-val" className="input" inputMode="decimal" value={manual} onChange={(e) => setManual(e.target.value)} data-testid="join-value" />
        </div>
      )}
      <div className="callout">
        <span className="small">
          {source === 'manual' && 'Gemessen gemäß Wettbewerbsprotokoll. '}Freigegebener Wert: <strong data-testid="join-preview">{value === null ? '–' : formatMetricValue(c, value, unitSystem)}</strong> · Protokoll: {STATE_LABEL[protocol.state]}, {LENGTH_REF_LABEL[protocol.lengthReference]}
        </span>
      </div>
      <div className="grid-2">
        <div className="field">
          <label className="field-label" htmlFor="j-ps">
            Pseudonym
          </label>
          <input id="j-ps" className="input" maxLength={40} value={pseudonym} onChange={(e) => setPseudonym(e.target.value)} placeholder="kein echter Name" data-testid="join-pseudonym" />
        </div>
        {external && c.visibility === 'inviteOnly' && (
          <div className="field">
            <label className="field-label" htmlFor="j-inv">
              Einladungscode
            </label>
            <input id="j-inv" className="input" value={invite} onChange={(e) => setInvite(e.target.value)} />
          </div>
        )}
      </div>
      <label className="switch">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="join-consent" />
        <span className="small">
          Ich bin volljährig und willige ein, dass genau dieser eine Wert unter meinem Pseudonym in dieser Rangliste gespeichert
          {external ? ' und an die veranstaltende Person übermittelt' : ''} wird. Ich kann die Teilnahme jederzeit zurückziehen.
        </span>
      </label>
    </Dialog>
  );
}
