'use client';
/**
 * Online-Wettbewerbe (vereinfacht: Format „Rangliste“, geteilter Rang bei Gleichstand). Kriterien und
 * Einheiten kommen aus der Wettbewerbs-Domäne. Teilnahme mit genau einem Wert, Protokoll und Einwilligung.
 */
import { Flag, Plus, Square, Ticket, Trophy, Undo2 } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { metricLabel, type CompetitionMetric } from '@/domain/competition/competition';
import { LOCALE_TAG } from '@/domain/i18n/locale';
import type { CircumferencePosition, LengthPath, LengthReference, MeasuredBy, PenileState } from '@/domain/measurement/schema';
import { formatMetricValue, metricInputUnit, parseMetricInput } from '@/components/competitions/metricInput';
import { useLocale, useT } from '@/i18n';
import { ApiError } from '@/online/api';
import { useApi, useAsync } from '@/online/hooks';
import type { OnlineCompetition } from '@/online/responses';
import { getApi, useOnline } from '@/online/session';
import { useSettings } from '@/state/settings';
import { ConfirmDialog, LoadState, Pager, PlainText, UserName, VerificationBadge, useAction, useDateFormat, useTC } from './common';
import { openReport } from './ReportDialog';
import { go } from './route';

type MetricKey = 'length' | 'circBase' | 'circMid' | 'circDistal' | 'volume' | 'heightRatio' | 'bodyHeight';
const METRIC_KEYS: readonly MetricKey[] = ['length', 'circBase', 'circMid', 'circDistal', 'volume', 'heightRatio', 'bodyHeight'];

function toMetric(k: MetricKey): CompetitionMetric {
  switch (k) {
    case 'circBase':
      return { kind: 'circumference', position: 'base' };
    case 'circMid':
      return { kind: 'circumference', position: 'mid' };
    case 'circDistal':
      return { kind: 'circumference', position: 'distal' };
    default:
      return { kind: k };
  }
}

type Protocol = OnlineCompetition['protocol'];
const DEFAULT_PROTOCOL: Protocol = { state: 'erect', lengthReference: 'bonePressed', lengthPath: 'straight', primaryCircumference: 'mid', measuredBy: 'self' };

/** Datum → Wert für `<input type="datetime-local">` (Ortszeit). */
function toLocalInput(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function CompetitionsView() {
  const tc = useTC();
  const to = tc.ocomp;
  const api = useApi();
  const loggedIn = useOnline((s) => s.me !== null);
  const locale = useLocale();
  const fmt = useDateFormat();
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const list = useAsync(api ? () => api.competitions(page) : null, [api, page]);
  return (
    <div className="stack">
      <section className="card" aria-labelledby="ocomp-h" data-testid="ocomp-list">
        <div className="card-head">
          <h2 id="ocomp-h">{to.heading}</h2>
          <span className="spacer" />
          {loggedIn && (
            <button type="button" className="btn btn-primary btn-sm" aria-expanded={creating} onClick={() => setCreating((v) => !v)} data-testid="ocomp-create">
              <Plus size={14} /> {to.create}
            </button>
          )}
        </div>
        <div className="card-body stack">
          <p className="small muted">{to.intro}</p>
          <LoadState loading={list.loading && !list.data} error={list.error} onRetry={list.reload} />
          {list.data && list.data.items.length === 0 && <p className="small muted">{to.empty}</p>}
          <ul className="thread-list">
            {list.data?.items.map((c) => (
              <li key={c.id} data-testid={`ocomp-${c.id}`}>
                <button type="button" className="link-btn thread-title" onClick={() => go('competition', c.id)}>
                  <Trophy size={14} /> {c.title}
                </button>
                <div className="row small muted" style={{ gap: 6 }}>
                  <span className="badge">{to.status[c.status] ?? c.status}</span>
                  <span>{metricLabel(c.metric, locale)}</span>
                  <span>· {to.period(fmt(c.startAt, false), fmt(c.endAt, false))}</span>
                  {c.entryCount !== undefined && <span>· {to.entries(c.entryCount)}</span>}
                  <span>
                    · {to.organizer}: <UserName user={c.organizer} />
                  </span>
                </div>
              </li>
            ))}
          </ul>
          {list.data && <Pager page={page} hasMore={list.data.hasMore} onChange={setPage} />}
        </div>
      </section>
      {creating && <CreateCompetitionForm onCancel={() => setCreating(false)} />}
    </div>
  );
}

function ProtocolFields({ value, onChange, idPrefix }: { value: Protocol; onChange: (p: Protocol) => void; idPrefix: string }) {
  const t = useT();
  const tc = useTC();
  const sel = <K extends keyof Protocol>(key: K, label: string, options: readonly Protocol[K][], labelOf: (v: Protocol[K]) => string) => (
    <div className="field" key={key}>
      <label className="field-label" htmlFor={`${idPrefix}-${key}`}>
        {label}
      </label>
      <select id={`${idPrefix}-${key}`} className="select input" value={value[key]} onChange={(e) => onChange({ ...value, [key]: e.target.value as Protocol[K] })} data-testid={`protocol-${key}`}>
        {options.map((o) => (
          <option key={o} value={o}>
            {labelOf(o)}
          </option>
        ))}
      </select>
    </div>
  );
  return (
    <div className="grid-2">
      {sel('state', t.fields.state, ['erect', 'flaccid', 'stretched'] as readonly PenileState[], (v) => t.enums.state[v])}
      {sel('lengthReference', tc.rankings.reference, ['bonePressed', 'skinSurface', 'unknown'] as readonly LengthReference[], (v) => t.enums.lengthRef[v])}
      {sel('lengthPath', tc.ocomp.lengthPath, ['straight', 'alongCurvature', 'unknown'] as readonly LengthPath[], (v) => t.enums.lengthPath[v])}
      {sel('primaryCircumference', tc.ocomp.circPosition, ['base', 'mid', 'distal'] as readonly CircumferencePosition[], (v) => t.enums.circPos[v])}
      {sel('measuredBy', tc.ocomp.measuredBy, ['self', 'clinician', 'unknown'] as readonly MeasuredBy[], (v) => t.enums.measuredBy[v])}
    </div>
  );
}

function CreateCompetitionForm({ onCancel }: { onCancel: () => void }) {
  const t = useT();
  const tc = useTC();
  const to = tc.ocomp;
  const api = useApi();
  const id = useId();
  const myGroups = useAsync(api ? () => api.groups({ mine: true }) : null, [api]);
  const groups = (myGroups.data?.items ?? []).filter((g) => g.myRole !== null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [metricKey, setMetricKey] = useState<MetricKey>('length');
  const [direction, setDirection] = useState<'desc' | 'asc'>('desc');
  const [protocol, setProtocol] = useState<Protocol>(DEFAULT_PROTOCOL);
  const [visibility, setVisibility] = useState<'public' | 'group' | 'invite'>('public');
  const [groupId, setGroupId] = useState('');
  const [limit, setLimit] = useState('100');
  const [start, setStart] = useState(() => toLocalInput(new Date()));
  const [end, setEnd] = useState(() => toLocalInput(new Date(Date.now() + 7 * 86_400_000)));
  const [busy, run] = useAction();
  const startDate = new Date(start);
  const endDate = new Date(end);
  const periodOk = Number.isFinite(startDate.getTime()) && Number.isFinite(endDate.getTime()) && endDate > startDate;
  const limitNum = Number.parseInt(limit, 10);
  const effectiveGroup = groupId || groups[0]?.id || '';
  const valid = title.trim().length > 0 && periodOk && limitNum >= 2 && limitNum <= 1000 && (visibility !== 'group' || effectiveGroup);

  return (
    <section className="card" aria-labelledby={`${id}-h`}>
      <div className="card-head">
        <h2 id={`${id}-h`}>{to.create}</h2>
        <span className="spacer" />
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>
          {t.common.cancel}
        </button>
      </div>
      <form
        className="card-body stack"
        data-testid="ocomp-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!api || !valid) return;
          const r = await run(
            () =>
              api.createCompetition({
                title: title.trim(),
                description: description.trim(),
                metric: toMetric(metricKey),
                direction,
                format: 'ranking',
                tiePolicy: 'shared',
                protocol,
                visibility,
                ...(visibility === 'group' ? { groupId: effectiveGroup } : {}),
                participantLimit: limitNum,
                startAt: startDate.toISOString(),
                endAt: endDate.toISOString(),
              }),
            to.created,
          );
          if (r.ok) go('competition', r.value.id);
        }}
      >
        <div className="field">
          <label className="field-label" htmlFor={`${id}-t`}>
            {to.title}
          </label>
          <input id={`${id}-t`} className="input" maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} data-testid="ocomp-title" required />
        </div>
        <div className="field">
          <label className="field-label" htmlFor={`${id}-d`}>
            {to.description}
          </label>
          <textarea id={`${id}-d`} className="input" rows={3} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} data-testid="ocomp-description" />
        </div>
        <div className="grid-2">
          <div className="field">
            <label className="field-label" htmlFor={`${id}-m`}>
              {to.metric}
            </label>
            <select id={`${id}-m`} className="select input" value={metricKey} onChange={(e) => setMetricKey(e.target.value as MetricKey)} data-testid="ocomp-metric">
              {METRIC_KEYS.map((k) => (
                <option key={k} value={k}>
                  {to.metrics[k]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="field-label" htmlFor={`${id}-dir`}>
              {to.direction}
            </label>
            <select id={`${id}-dir`} className="select input" value={direction} onChange={(e) => setDirection(e.target.value as 'desc' | 'asc')} data-testid="ocomp-direction">
              <option value="desc">{to.directionDesc}</option>
              <option value="asc">{to.directionAsc}</option>
            </select>
          </div>
        </div>
        <fieldset className="consents">
          <legend className="field-label">{to.protocol}</legend>
          <ProtocolFields value={protocol} onChange={setProtocol} idPrefix={`${id}-p`} />
        </fieldset>
        <div className="grid-2">
          <div className="field">
            <label className="field-label" htmlFor={`${id}-v`}>
              {to.visibility}
            </label>
            <select id={`${id}-v`} className="select input" value={visibility} onChange={(e) => setVisibility(e.target.value as 'public' | 'group' | 'invite')} data-testid="ocomp-visibility">
              {(['public', 'group', 'invite'] as const).map((v) => (
                <option key={v} value={v}>
                  {to.visibilityOptions[v]}
                </option>
              ))}
            </select>
          </div>
          {visibility === 'group' && (
            <div className="field">
              <label className="field-label" htmlFor={`${id}-g`}>
                {to.group}
              </label>
              {groups.length > 0 ? (
                <select id={`${id}-g`} className="select input" value={effectiveGroup} onChange={(e) => setGroupId(e.target.value)} data-testid="ocomp-group">
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="small muted">{to.noGroup}</span>
              )}
            </div>
          )}
          <div className="field">
            <label className="field-label" htmlFor={`${id}-l`}>
              {to.limit}
            </label>
            <input id={`${id}-l`} className="input" type="number" min={2} max={1000} step={1} value={limit} onChange={(e) => setLimit(e.target.value)} data-testid="ocomp-limit" />
          </div>
        </div>
        <div className="grid-2">
          <div className="field">
            <label className="field-label" htmlFor={`${id}-s`}>
              {to.start}
            </label>
            <input id={`${id}-s`} className="input" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} data-testid="ocomp-start" />
          </div>
          <div className="field">
            <label className="field-label" htmlFor={`${id}-e`}>
              {to.end}
            </label>
            <input id={`${id}-e`} className="input" type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} data-testid="ocomp-end" />
          </div>
        </div>
        {!periodOk && <p className="small text-danger">{to.invalidPeriod}</p>}
        <p className="small faint">{to.format}</p>
        <div>
          <button type="submit" className="btn btn-primary" disabled={busy || !valid} data-testid="ocomp-submit">
            <Plus size={15} /> {to.submit}
          </button>
        </div>
      </form>
    </section>
  );
}

export function CompetitionView({ id }: { id: string }) {
  const t = useT();
  const tc = useTC();
  const to = tc.ocomp;
  const api = useApi();
  const me = useOnline((s) => s.me);
  const locale = useLocale();
  const unitSystem = useSettings((s) => s.unitSystem);
  const fmt = useDateFormat();
  // Einladungscode (nur Sichtbarkeit „invite“): Einsicht vor der Teilnahme
  const [inviteQuery, setInviteQuery] = useState('');
  const [inviteInput, setInviteInput] = useState('');
  const detail = useAsync(api ? () => api.competition(id, inviteQuery || undefined) : null, [api, id, inviteQuery]);
  const [busy, run] = useAction();
  const [confirm, setConfirm] = useState<'close' | 'withdraw' | null>(null);
  const c = detail.data?.competition;
  const ranking = useMemo(() => [...(detail.data?.ranking ?? [])].sort((a, b) => a.rank - b.rank), [detail.data]);
  const joined = c ? (c.joined ?? ranking.some((r) => r.user.id === me?.user.id)) : false;
  const organizer = !!c && c.organizer.id === me?.user.id;
  const open = c?.status === 'open';
  const notFound = detail.error instanceof ApiError && detail.error.code === 'not_found';

  return (
    <div className="stack" data-testid="ocomp-detail">
      <div className="row">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => go('competitions')}>
          {tc.common.back}
        </button>
      </div>
      <LoadState loading={detail.loading && !c} error={detail.error} onRetry={detail.reload} notFound={to.notFound} />
      {notFound && !c && (
        <form
          className="card card-body row"
          style={{ gap: 6 }}
          data-testid="ocomp-invite-lookup"
          onSubmit={(e) => {
            e.preventDefault();
            setInviteQuery(inviteInput.trim());
          }}
        >
          <label className="small" htmlFor="ocomp-invite-lookup-input">
            {to.inviteLookup}
          </label>
          <input id="ocomp-invite-lookup-input" className="input mono" maxLength={64} autoComplete="off" value={inviteInput} onChange={(e) => setInviteInput(e.target.value)} style={{ maxWidth: 240 }} data-testid="ocomp-invite-lookup-code" />
          <button type="submit" className="btn" disabled={!inviteInput.trim()}>
            {to.show}
          </button>
        </form>
      )}
      {c && (
        <>
          <section className="card" aria-labelledby="ocomp-detail-h">
            <div className="card-head">
              <h2 id="ocomp-detail-h">{c.title}</h2>
              <span className="spacer" />
              <span className="badge" data-testid="ocomp-status">
                {to.status[c.status] ?? c.status}
              </span>
            </div>
            <div className="card-body stack">
              {c.description && <PlainText text={c.description} />}
              <dl className="kv">
                <dt>{to.metric}</dt>
                <dd>{metricLabel(c.metric, locale)}</dd>
                <dt>{to.direction}</dt>
                <dd>{c.direction === 'desc' ? to.directionDesc : to.directionAsc}</dd>
                <dt>{to.protocol}</dt>
                <dd>
                  {t.enums.stateShort[c.protocol.state]} · {t.enums.lengthRef[c.protocol.lengthReference]} · {t.enums.lengthPath[c.protocol.lengthPath]}
                </dd>
                <dt>{to.start}</dt>
                <dd>{to.period(fmt(c.startAt), fmt(c.endAt))}</dd>
                <dt>{to.visibility}</dt>
                <dd>{to.visibilityOptions[c.visibility]}</dd>
                <dt>{to.limit}</dt>
                <dd>{c.participantLimit.toLocaleString(LOCALE_TAG[locale])}</dd>
                <dt>{to.organizer}</dt>
                <dd>
                  <UserName user={c.organizer} />
                </dd>
                {organizer && c.visibility === 'invite' && (
                  <>
                    <dt>{to.inviteCodeOwner}</dt>
                    <dd className="stack" style={{ gap: 4 }} data-testid="ocomp-invite-codes">
                      {c.inviteCodes.map((code) => (
                        <code key={code} className="mono" data-testid="ocomp-invite-code">
                          {code}
                        </code>
                      ))}
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busy}
                        data-testid="ocomp-invite-create"
                        onClick={async () => {
                          const a = getApi();
                          if (!a) return;
                          const r = await run(() => a.competitionInvite(c.id));
                          if (r.ok) detail.reload();
                        }}
                      >
                        <Ticket size={13} /> {to.createInvite}
                      </button>
                    </dd>
                  </>
                )}
                {c.myValue !== null && (
                  <>
                    <dt>{to.myEntry}</dt>
                    <dd data-testid="ocomp-my-entry">{formatMetricValue(c, c.myValue, unitSystem)}</dd>
                  </>
                )}
              </dl>
              <p className="small faint">{to.format}</p>
              <div className="row" style={{ gap: 6 }}>
                {joined && open && (
                  <button type="button" className="btn" onClick={() => setConfirm('withdraw')} data-testid="ocomp-withdraw">
                    <Undo2 size={15} /> {to.withdraw}
                  </button>
                )}
                {organizer && c.status !== 'closed' && (
                  <button type="button" className="btn btn-danger" onClick={() => setConfirm('close')} data-testid="ocomp-close">
                    <Square size={15} /> {to.close}
                  </button>
                )}
                {me && !organizer && (
                  <button type="button" className="btn btn-ghost" onClick={() => openReport({ type: 'competition', id: c.id })} data-testid="ocomp-report">
                    <Flag size={14} /> {tc.common.report}
                  </button>
                )}
              </div>
            </div>
          </section>

          <section className="card" aria-labelledby="ocomp-rank-h">
            <div className="card-head">
              <h2 id="ocomp-rank-h">{to.ranking}</h2>
            </div>
            <div className="card-body">
              {ranking.length === 0 ? (
                <p className="small muted">{to.noEntries}</p>
              ) : (
                <div className="table-wrap">
                  <table className="table" data-testid="ocomp-ranking">
                    <thead>
                      <tr>
                        <th className="num">{tc.rankings.rank}</th>
                        <th>{tc.rankings.pseudonym}</th>
                        <th className="num">{tc.rankings.value}</th>
                        <th>{tc.rankings.status}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ranking.map((r, i) => (
                        <tr key={r.user.id} data-testid={`ocomp-row-${i + 1}`} data-rank={r.rank}>
                          <td className="num">{r.rank}</td>
                          <td>
                            <UserName user={r.user} />
                          </td>
                          <td className="num">{formatMetricValue(c, r.value, unitSystem)}</td>
                          <td>
                            <VerificationBadge verification={r.verification} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>

          {me && open && !joined && <JoinForm competition={c} initialInviteCode={inviteQuery} onDone={detail.reload} />}

          <ConfirmDialog
            open={confirm !== null}
            title={confirm === 'close' ? to.close : to.withdraw}
            confirmLabel={confirm === 'close' ? to.close : to.withdraw}
            danger
            busy={busy}
            testId="ocomp-confirm"
            onClose={() => setConfirm(null)}
            onConfirm={async () => {
              const a = getApi();
              if (!a) return;
              const which = confirm;
              const r = await run(() => (which === 'close' ? a.closeCompetition(c.id) : a.withdraw(c.id)), which === 'close' ? to.closed : to.withdrawn);
              setConfirm(null);
              if (r.ok) detail.reload();
            }}
          >
            <p>{confirm === 'close' ? to.closeConfirm : to.withdrawConfirm}</p>
          </ConfirmDialog>
        </>
      )}
    </div>
  );
}

function JoinForm({ competition: c, initialInviteCode, onDone }: { competition: OnlineCompetition; initialInviteCode: string; onDone: () => void }) {
  const tc = useTC();
  const to = tc.ocomp;
  const unitSystem = useSettings((s) => s.unitSystem);
  const id = useId();
  const [text, setText] = useState('');
  const [protocol, setProtocol] = useState<Protocol>(c.protocol);
  const [inviteCode, setInviteCode] = useState(initialInviteCode);
  const [consent, setConsent] = useState(false);
  const [busy, run] = useAction();
  const value = parseMetricInput(c, text, unitSystem);
  const valueOk = value !== null && value > 0;
  const valid = valueOk && consent && (c.visibility !== 'invite' || inviteCode.trim().length > 0);
  return (
    <section className="card" aria-labelledby={`${id}-h`}>
      <div className="card-head">
        <h2 id={`${id}-h`}>{to.join}</h2>
      </div>
      <form
        className="card-body stack"
        data-testid="ocomp-join-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const api = getApi();
          if (!api || !valid || value === null) return;
          const r = await run(() => api.enter(c.id, { value, protocol, consent: true, ...(inviteCode.trim() ? { inviteCode: inviteCode.trim() } : {}) }), to.joined);
          if (r.ok) onDone();
        }}
      >
        <div className="field">
          <label className="field-label" htmlFor={`${id}-v`}>
            {to.value(metricInputUnit(c, unitSystem))}
          </label>
          <input id={`${id}-v`} className="input" inputMode="decimal" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} aria-invalid={text.length > 0 && !valueOk} style={{ maxWidth: 200 }} data-testid="ocomp-value" />
          {text.length > 0 && !valueOk && <span className="small text-danger">{to.invalidValue}</span>}
        </div>
        <fieldset className="consents">
          <legend className="field-label">{to.protocol}</legend>
          <ProtocolFields value={protocol} onChange={setProtocol} idPrefix={`${id}-p`} />
        </fieldset>
        {c.visibility === 'invite' && (
          <div className="field">
            <label className="field-label" htmlFor={`${id}-i`}>
              {to.inviteCode}
            </label>
            <input id={`${id}-i`} className="input mono" maxLength={64} value={inviteCode} onChange={(e) => setInviteCode(e.target.value)} autoComplete="off" data-testid="ocomp-invite" style={{ maxWidth: 240 }} />
          </div>
        )}
        <label className="check-row wrap">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="ocomp-consent" />
          <span>{to.consent}</span>
        </label>
        <div>
          <button type="submit" className="btn btn-primary" disabled={busy || !valid} data-testid="ocomp-join">
            <Trophy size={15} /> {to.join}
          </button>
        </div>
      </form>
    </section>
  );
}
