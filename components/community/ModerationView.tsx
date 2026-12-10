'use client';
/**
 * Moderation (nur Rolle moderator/admin): Meldungen prüfen und abschließen, Inhalte aus-/einblenden,
 * Themen sperren/anheften, Konten befristet sperren, Rollen/Premium (nur Admins), Protokoll, Prüfung von
 * Verifizierungsfotos (ADR-0019, Ende-zu-Ende verschlüsselt, Entschlüsselung nur im Browser).
 * Offengelegte Nachrichtentexte stammen ausschließlich von der meldenden Person und sind so gekennzeichnet.
 */
import { EyeOff, Gavel, Lock, Pin, Search, ShieldAlert } from 'lucide-react';
import { useId, useState } from 'react';
import type { z } from 'zod';
import type { ReportSchema, Role } from '@/domain/online/contract';
import { Segmented } from '@/components/ui/Segmented';
import { useApi, useAsync } from '@/online/hooks';
import type { UserProfile } from '@/online/responses';
import { getApi, isModerator, useOnline } from '@/online/session';
import { LoadState, Pager, PlainText, UserName, useAction, useDateFormat, useTC } from './common';
import { VerificationQueuePanel } from './ModerationVerification';
import { go } from './route';

type Report = z.infer<typeof ReportSchema>;
type Status = Report['status'];
type ModTab = 'reports' | 'verification' | 'users' | 'audit';

export function ModerationView() {
  const tc = useTC();
  const me = useOnline((s) => s.me);
  const [tab, setTab] = useState<ModTab>('reports');
  if (!isModerator(me)) {
    return (
      <div className="callout danger" role="alert" data-testid="mod-no-access">
        <ShieldAlert size={16} /> <span>{tc.mod.noAccess}</span>
      </div>
    );
  }
  return (
    <div className="stack" data-testid="moderation">
      <div data-testid="mod-tabs">
        <Segmented
          label={tc.mod.heading}
          value={tab}
          onChange={setTab}
          options={[
            { value: 'reports', label: tc.mod.tabs.reports },
            { value: 'verification', label: tc.verification.mod.tab },
            { value: 'users', label: tc.mod.tabs.users },
            { value: 'audit', label: tc.mod.tabs.audit },
          ]}
        />
      </div>
      {tab === 'reports' && <ReportsPanel />}
      {tab === 'verification' && <VerificationQueuePanel />}
      {tab === 'users' && <UsersPanel />}
      {tab === 'audit' && <AuditPanel />}
    </div>
  );
}

function ReportsPanel() {
  const tc = useTC();
  const tm = tc.mod;
  const api = useApi();
  const [status, setStatus] = useState<Status | 'all'>('open');
  const [page, setPage] = useState(1);
  const list = useAsync(api ? () => api.modReports({ ...(status !== 'all' ? { status } : {}), page }) : null, [api, status, page]);
  return (
    <section className="card" aria-labelledby="mod-reports-h">
      <div className="card-head">
        <h2 id="mod-reports-h">{tm.tabs.reports}</h2>
        <span className="spacer" />
        <label className="row small" style={{ gap: 6 }}>
          <span>{tm.status}</span>
          <select
            className="select input"
            style={{ width: 'auto' }}
            value={status}
            onChange={(e) => {
              setPage(1);
              setStatus(e.target.value as Status | 'all');
            }}
            data-testid="mod-status"
          >
            <option value="all">{tm.all}</option>
            {(['open', 'actioned', 'dismissed'] as const).map((s) => (
              <option key={s} value={s}>
                {tm.statuses[s]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="card-body stack">
        <LoadState loading={list.loading && !list.data} error={list.error} onRetry={list.reload} />
        {list.data && list.data.items.length === 0 && <p className="small muted">{tm.empty}</p>}
        <ul className="plain-list stack" data-testid="mod-reports">
          {list.data?.items.map((r) => (
            <ReportItem key={r.id} report={r} onChanged={list.reload} />
          ))}
        </ul>
        {list.data && <Pager page={page} hasMore={list.data.hasMore} onChange={setPage} />}
      </div>
    </section>
  );
}

/** Link zum gemeldeten Ziel, soweit die Community-Seite es anzeigen kann. */
function targetLink(r: Report): (() => void) | null {
  switch (r.target.type) {
    case 'thread':
      return () => go('thread', r.target.id);
    case 'card':
      return () => go('card', r.target.id);
    case 'group':
      return () => go('group', r.target.id);
    case 'competition':
      return () => go('competition', r.target.id);
    default:
      return null;
  }
}

function ReportItem({ report: r, onChanged }: { report: Report; onChanged: () => void }) {
  const tc = useTC();
  const tm = tc.mod;
  const fmt = useDateFormat();
  const id = useId();
  const [status, setStatus] = useState<'actioned' | 'dismissed'>('actioned');
  const [action, setAction] = useState<'none' | 'hide' | 'suspendUser' | 'deleteContent'>('none');
  const [note, setNote] = useState('');
  const [busy, run] = useAction();
  const link = targetLink(r);
  const contentType = r.target.type === 'thread' || r.target.type === 'post' || r.target.type === 'chat' || r.target.type === 'card' ? r.target.type : null;

  const moderate = async (patch: { hidden?: boolean; locked?: boolean; pinned?: boolean }) => {
    const api = getApi();
    if (!api || !contentType) return;
    const fn = contentType === 'thread' ? api.modThread : contentType === 'post' ? api.modPost : contentType === 'chat' ? api.modChat : api.modCard;
    await run(() => fn(r.target.id, patch), tm.applied);
  };

  return (
    <li className="card card-body stack report-item" data-testid={`mod-report-${r.id}`}>
      <div className="row" style={{ gap: 6 }}>
        <span className={`badge ${r.status === 'open' ? 'warning' : r.status === 'actioned' ? 'success' : ''}`}>{tm.statuses[r.status]}</span>
        <strong>{tc.report.reasons[r.reason]}</strong>
        <span className="spacer" />
        <span className="small muted">
          {tm.createdAt}: {fmt(r.createdAt)}
        </span>
      </div>
      <dl className="kv">
        <dt>{tm.target}</dt>
        <dd>
          {tc.report.targets[r.target.type]} <code className="mono small">{r.target.id}</code>{' '}
          {link && (
            <button type="button" className="link-btn small" onClick={link} data-testid={`mod-report-open-${r.id}`}>
              {tm.openTarget}
            </button>
          )}
        </dd>
        <dt>{tm.reporter}</dt>
        <dd>
          <UserName user={r.reporter} />
        </dd>
      </dl>
      {r.details && (
        <div>
          <span className="small muted">{tm.details}</span>
          <PlainText text={r.details} />
        </div>
      )}
      {r.excerpt !== null && (
        <div className="callout warning disclosed" data-testid={`mod-report-excerpt-${r.id}`}>
          <ShieldAlert size={16} />
          <div className="stack" style={{ gap: 4 }}>
            <strong>{tm.excerpt}</strong>
            <span className="small">{tm.excerptNote}</span>
            <blockquote className="excerpt">
              <PlainText text={r.excerpt} />
            </blockquote>
          </div>
        </div>
      )}
      {contentType && (
        <div className="row mod-tools" role="group" aria-label={tm.contentActions}>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => moderate({ hidden: true })} data-testid={`mod-hide-${r.id}`}>
            <EyeOff size={13} /> {tm.hide}
          </button>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => moderate({ hidden: false })} data-testid={`mod-show-${r.id}`}>
            {tm.show}
          </button>
          {contentType === 'thread' && (
            <>
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => moderate({ locked: true })} data-testid={`mod-lock-${r.id}`}>
                <Lock size={13} /> {tm.lock}
              </button>
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => moderate({ locked: false })}>
                {tm.unlock}
              </button>
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => moderate({ pinned: true })}>
                <Pin size={13} /> {tm.pin}
              </button>
              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => moderate({ pinned: false })}>
                {tm.unpin}
              </button>
            </>
          )}
        </div>
      )}
      {r.status === 'open' ? (
        <form
          className="grid-3 resolve-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const api = getApi();
            if (!api) return;
            const res = await run(() => api.resolveReport(r.id, { status, action: status === 'dismissed' ? 'none' : action, note: note.trim() }), tm.resolved);
            if (res.ok) onChanged();
          }}
        >
          <div className="field">
            <label className="field-label" htmlFor={`${id}-s`}>
              {tm.resolution}
            </label>
            <select id={`${id}-s`} className="select input" value={status} onChange={(e) => setStatus(e.target.value as 'actioned' | 'dismissed')} data-testid={`mod-resolve-status-${r.id}`}>
              <option value="actioned">{tm.statuses.actioned}</option>
              <option value="dismissed">{tm.statuses.dismissed}</option>
            </select>
          </div>
          <div className="field">
            <label className="field-label" htmlFor={`${id}-a`}>
              {tm.action}
            </label>
            <select
              id={`${id}-a`}
              className="select input"
              value={status === 'dismissed' ? 'none' : action}
              disabled={status === 'dismissed'}
              onChange={(e) => setAction(e.target.value as typeof action)}
              data-testid={`mod-resolve-action-${r.id}`}
            >
              {(['none', 'hide', 'suspendUser', 'deleteContent'] as const).map((a) => (
                <option key={a} value={a}>
                  {tm.actions[a]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="field-label" htmlFor={`${id}-n`}>
              {tm.note}
            </label>
            <input id={`${id}-n`} className="input" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} data-testid={`mod-resolve-note-${r.id}`} />
          </div>
          <div>
            <button type="submit" className="btn btn-primary" disabled={busy} data-testid={`mod-resolve-${r.id}`}>
              <Gavel size={15} /> {tm.resolve}
            </button>
          </div>
        </form>
      ) : (
        <p className="small muted">
          {r.resolvedAt ? tm.resolvedAt(fmt(r.resolvedAt)) : ''}
          {r.note ? ` · ${r.note}` : ''}
        </p>
      )}
    </li>
  );
}

/** `<input type="datetime-local">` → ISO (leer = null). */
function localToIso(v: string): string | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
}

function UsersPanel() {
  const tc = useTC();
  const tm = tc.mod;
  const me = useOnline((s) => s.me);
  const admin = me?.user.role === 'admin';
  const id = useId();
  const [pseudonym, setPseudonym] = useState('');
  const [found, setFound] = useState<UserProfile | null>(null);
  const [suspendUntil, setSuspendUntil] = useState('');
  const [role, setRole] = useState<Role>('user');
  const [premiumUntil, setPremiumUntil] = useState('');
  const [note, setNote] = useState('');
  const [busy, run] = useAction();

  const apply = async (patch: { suspendedUntil?: string | null; role?: Role; premiumUntil?: string | null }) => {
    const api = getApi();
    if (!api || !found) return;
    await run(() => api.modUser(found.user.id, { ...patch, note: note.trim() }), tm.applied);
  };

  return (
    <section className="card" aria-labelledby="mod-users-h">
      <div className="card-head">
        <h2 id="mod-users-h">{tm.tabs.users}</h2>
      </div>
      <div className="card-body stack">
        <form
          className="row"
          style={{ gap: 6 }}
          role="search"
          onSubmit={async (e) => {
            e.preventDefault();
            const api = getApi();
            if (!api || !pseudonym.trim()) return;
            const r = await run(() => api.user(pseudonym.trim()));
            if (r.ok) {
              setFound(r.value);
              setRole(r.value.user.role);
            } else setFound(null);
          }}
        >
          <label className="sr-only" htmlFor={`${id}-q`}>
            {tm.lookup}
          </label>
          <input id={`${id}-q`} className="input" maxLength={24} placeholder={tm.lookup} value={pseudonym} onChange={(e) => setPseudonym(e.target.value)} style={{ maxWidth: 260 }} data-testid="mod-user-lookup" />
          <button type="submit" className="btn" disabled={busy || !pseudonym.trim()} data-testid="mod-user-find">
            <Search size={15} /> {tm.find}
          </button>
        </form>
        {found && (
          <div className="stack" data-testid="mod-user-panel">
            <div className="row" style={{ gap: 6 }}>
              <UserName user={found.user} /> <code className="mono small">{found.user.id}</code>
            </div>
            <div className="field">
              <label className="field-label" htmlFor={`${id}-note`}>
                {tm.note}
              </label>
              <input id={`${id}-note`} className="input" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} data-testid="mod-user-note" />
            </div>
            <div className="row" style={{ gap: 6, alignItems: 'flex-end' }}>
              <div className="field">
                <label className="field-label" htmlFor={`${id}-su`}>
                  {tm.suspendUntil}
                </label>
                <input id={`${id}-su`} className="input" type="datetime-local" value={suspendUntil} onChange={(e) => setSuspendUntil(e.target.value)} data-testid="mod-user-suspend" />
              </div>
              <button type="button" className="btn btn-danger" disabled={busy || !localToIso(suspendUntil)} onClick={() => apply({ suspendedUntil: localToIso(suspendUntil) })} data-testid="mod-user-suspend-apply">
                {tm.apply}
              </button>
              <button type="button" className="btn" disabled={busy} onClick={() => apply({ suspendedUntil: null })} data-testid="mod-user-unsuspend">
                {tm.liftSuspension}
              </button>
            </div>
            {admin ? (
              <div className="row" style={{ gap: 6, alignItems: 'flex-end' }}>
                <div className="field">
                  <label className="field-label" htmlFor={`${id}-role`}>
                    {tm.role}
                  </label>
                  <select id={`${id}-role`} className="select input" value={role} onChange={(e) => setRole(e.target.value as Role)} data-testid="mod-user-role">
                    {(['user', 'moderator', 'admin'] as const).map((r) => (
                      <option key={r} value={r}>
                        {tc.common.role[r]}
                      </option>
                    ))}
                  </select>
                </div>
                <button type="button" className="btn" disabled={busy} onClick={() => apply({ role })} data-testid="mod-user-role-apply">
                  {tm.apply}
                </button>
                <div className="field">
                  <label className="field-label" htmlFor={`${id}-pu`}>
                    {tm.premiumUntil}
                  </label>
                  <input id={`${id}-pu`} className="input" type="datetime-local" value={premiumUntil} onChange={(e) => setPremiumUntil(e.target.value)} data-testid="mod-user-premium" />
                </div>
                <button type="button" className="btn" disabled={busy || !localToIso(premiumUntil)} onClick={() => apply({ premiumUntil: localToIso(premiumUntil) })} data-testid="mod-user-premium-apply">
                  {tm.apply}
                </button>
                <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => apply({ premiumUntil: null })}>
                  {tm.clearPremium}
                </button>
              </div>
            ) : (
              <p className="small faint">{tm.adminOnly}</p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function AuditPanel() {
  const tc = useTC();
  const tm = tc.mod;
  const api = useApi();
  const fmt = useDateFormat();
  const [page, setPage] = useState(1);
  const list = useAsync(api ? () => api.audit(page) : null, [api, page]);
  return (
    <section className="card" aria-labelledby="mod-audit-h">
      <div className="card-head">
        <h2 id="mod-audit-h">{tm.tabs.audit}</h2>
      </div>
      <div className="card-body stack">
        <LoadState loading={list.loading && !list.data} error={list.error} onRetry={list.reload} />
        {list.data && list.data.items.length === 0 && <p className="small muted">{tm.empty}</p>}
        {list.data && list.data.items.length > 0 && (
          <div className="table-wrap">
            <table className="table" data-testid="mod-audit">
              <thead>
                <tr>
                  <th>{tm.time}</th>
                  <th>{tm.actor}</th>
                  <th>{tm.auditAction}</th>
                  <th>{tm.auditTarget}</th>
                  <th>{tm.note}</th>
                </tr>
              </thead>
              <tbody>
                {list.data.items.map((a) => (
                  <tr key={a.id}>
                    <td className="small">{fmt(a.createdAt)}</td>
                    <td>
                      <UserName user={a.actor} />
                    </td>
                    <td className="mono small">{a.action}</td>
                    <td className="mono small">{a.target}</td>
                    <td className="small">{a.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {list.data && <Pager page={page} hasMore={list.data.hasMore} onChange={setPage} />}
      </div>
    </section>
  );
}
