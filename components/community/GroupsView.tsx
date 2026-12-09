'use client';
/**
 * Gruppen: Liste/Suche, Gründen, Beitreten (öffentlich oder mit Einladung), Detail mit Mitgliedern,
 * Einladungscodes, Verlassen/Entfernen, Gruppenthemen und Gruppenchat (live, nicht Ende-zu-Ende verschlüsselt).
 */
import { Copy, DoorOpen, EyeOff, Flag, LogIn, Plus, RefreshCw, Search, Send, Ticket, UserMinus } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { z } from 'zod';
import { ChatMessageInputSchema, type ChatMessageSchema, type GroupSchema } from '@/domain/online/contract';
import { toast } from '@/components/ui/toast';
import { useApi, useAsync, useServerEvents } from '@/online/hooks';
import { getApi, isModerator, useOnline } from '@/online/session';
import { BlockedGuard, CharCount, ConfirmDialog, LoadState, Pager, PlainText, UserName, useAction, useDateFormat, useTC } from './common';
import { ThreadList } from './ForumView';
import { openReport } from './ReportDialog';
import { go } from './route';

type Group = z.infer<typeof GroupSchema>;
type ChatMessage = z.infer<typeof ChatMessageSchema>;

const MAX_CHAT = 2000;

export function GroupsView() {
  const tc = useTC();
  const tg = tc.groups;
  const api = useApi();
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [mine, setMine] = useState(false);
  const list = useAsync(api ? () => api.groups({ q: query, mine, page }) : null, [api, query, mine, page]);
  const items = (list.data?.items ?? []).filter((g) => !mine || g.myRole !== null);
  return (
    <div className="comp-layout">
      <div className="stack">
        <CreateGroupForm />
        <JoinByCodeForm />
      </div>
      <section className="card" aria-labelledby="groups-h" data-testid="groups-list">
        <div className="card-head">
          <h2 id="groups-h">{tg.heading}</h2>
        </div>
        <div className="card-body stack">
          <div className="row filters">
            <form
              className="search"
              role="search"
              onSubmit={(e) => {
                e.preventDefault();
                setPage(1);
                setQuery(q.trim());
              }}
            >
              <Search size={15} aria-hidden />
              <input className="input" type="search" maxLength={80} aria-label={tg.search} placeholder={tg.search} value={q} onChange={(e) => setQ(e.target.value)} data-testid="groups-search" />
            </form>
            <label className="check-row">
              <input
                type="checkbox"
                checked={mine}
                onChange={(e) => {
                  setPage(1);
                  setMine(e.target.checked);
                }}
                data-testid="groups-mine"
              />
              <span>{tg.mine}</span>
            </label>
          </div>
          <LoadState loading={list.loading && !list.data} error={list.error} onRetry={list.reload} />
          {list.data && items.length === 0 && <p className="small muted">{tg.noGroups}</p>}
          <ul className="thread-list">
            {items.map((g) => (
              <GroupRow key={g.id} group={g} />
            ))}
          </ul>
          {list.data && <Pager page={page} hasMore={list.data.hasMore} onChange={setPage} />}
        </div>
      </section>
    </div>
  );
}

function GroupRow({ group }: { group: Group }) {
  const tc = useTC();
  const tg = tc.groups;
  return (
    <li data-testid={`groups-item-${group.id}`}>
      <button type="button" className="link-btn thread-title" onClick={() => go('group', group.id)}>
        {group.name}
      </button>
      <div className="row small muted" style={{ gap: 6 }}>
        <span className={`badge ${group.visibility === 'public' ? 'accent' : ''}`}>{tg.visibilityShort[group.visibility]}</span>
        <span>{tc.common.members(group.memberCount)}</span>
        {group.myRole && <span className="badge info">{group.myRole === 'owner' ? tg.owner : tg.member}</span>}
      </div>
      {group.description && <PlainText text={group.description} className="small clamp-2" />}
    </li>
  );
}

function CreateGroupForm() {
  const tc = useTC();
  const tg = tc.groups;
  const limit = useOnline((s) => s.me?.entitlements.limits.ownedGroups ?? 0);
  const id = useId();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [busy, run] = useAction();
  const valid = name.trim().length >= 3 && name.trim().length <= 60 && description.length <= 500;
  return (
    <section className="card" aria-labelledby={`${id}-h`}>
      <div className="card-head">
        <h2 id={`${id}-h`}>{tg.create}</h2>
      </div>
      <form
        className="card-body stack"
        data-testid="group-create-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const api = getApi();
          if (!api || !valid) return;
          const r = await run(() => api.createGroup({ name: name.trim(), description: description.trim(), visibility }), tg.created);
          if (r.ok) go('group', r.value.id);
        }}
      >
        <div className="field">
          <label className="field-label" htmlFor={`${id}-n`}>
            {tg.name}
          </label>
          <input id={`${id}-n`} className="input" minLength={3} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} data-testid="group-create-name" required />
        </div>
        <div className="field">
          <label className="field-label" htmlFor={`${id}-d`}>
            {tg.description}
          </label>
          <textarea id={`${id}-d`} className="input" rows={3} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} data-testid="group-create-description" />
        </div>
        <div className="field">
          <label className="field-label" htmlFor={`${id}-v`}>
            {tg.visibility}
          </label>
          <select id={`${id}-v`} className="select input" value={visibility} onChange={(e) => setVisibility(e.target.value as 'public' | 'private')} data-testid="group-create-visibility">
            <option value="public">{tg.visibilityOptions.public}</option>
            <option value="private">{tg.visibilityOptions.private}</option>
          </select>
        </div>
        <p className="small faint">{tg.limitNote(limit)}</p>
        <div>
          <button type="submit" className="btn btn-primary" disabled={busy || !valid} data-testid="group-create-submit">
            <Plus size={15} /> {tg.create}
          </button>
        </div>
      </form>
    </section>
  );
}

function JoinByCodeForm() {
  const tc = useTC();
  const tg = tc.groups;
  const id = useId();
  const [groupId, setGroupId] = useState('');
  const [code, setCode] = useState('');
  const [busy, run] = useAction();
  return (
    <section className="card" aria-labelledby={`${id}-h`}>
      <div className="card-head">
        <h2 id={`${id}-h`}>{tg.joinByCode}</h2>
      </div>
      <form
        className="card-body stack"
        data-testid="group-join-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const api = getApi();
          const gid = groupId.trim();
          if (!api || !gid || !code.trim()) return;
          const r = await run(() => api.joinGroup(gid, code.trim()), tg.joined);
          if (r.ok) go('group', gid);
        }}
      >
        <div className="field">
          <label className="field-label" htmlFor={`${id}-g`}>
            {tg.groupId}
          </label>
          <input id={`${id}-g`} className="input mono" maxLength={64} value={groupId} onChange={(e) => setGroupId(e.target.value)} data-testid="group-join-id" autoComplete="off" />
        </div>
        <div className="field">
          <label className="field-label" htmlFor={`${id}-c`}>
            {tg.inviteCode}
          </label>
          <input id={`${id}-c`} className="input mono" maxLength={64} value={code} onChange={(e) => setCode(e.target.value)} data-testid="group-join-code" autoComplete="off" />
        </div>
        <div>
          <button type="submit" className="btn" disabled={busy || !groupId.trim() || !code.trim()} data-testid="group-join-submit">
            <LogIn size={15} /> {tg.join}
          </button>
        </div>
      </form>
    </section>
  );
}

async function copyText(text: string, ok: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(ok);
  } catch {
    /* Zwischenablage nicht verfügbar – Code bleibt sichtbar */
  }
}

export function GroupView({ id }: { id: string }) {
  const tc = useTC();
  const tg = tc.groups;
  const api = useApi();
  const me = useOnline((s) => s.me);
  const detail = useAsync(api ? () => api.group(id) : null, [api, id]);
  const [busy, run] = useAction();
  const [invite, setInvite] = useState<{ code: string; expiresAt: string | null } | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [toRemove, setToRemove] = useState<{ id: string; pseudonym: string } | null>(null);
  const fmt = useDateFormat();
  const g = detail.data?.group;
  const isOwner = g?.myRole === 'owner';
  const isMember = g?.myRole !== null && g?.myRole !== undefined;

  return (
    <div className="stack" data-testid="group-detail">
      <div className="row">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => go('groups')}>
          {tc.common.back}
        </button>
      </div>
      <LoadState loading={detail.loading && !detail.data} error={detail.error} onRetry={detail.reload} notFound={tg.notFound} />
      {g && (
        <>
          <section className="card" aria-labelledby="group-h">
            <div className="card-head">
              <h2 id="group-h" data-testid="group-name">
                {g.name}
              </h2>
              <span className="spacer" />
              <span className={`badge ${g.visibility === 'public' ? 'accent' : ''}`}>{tg.visibilityShort[g.visibility]}</span>
            </div>
            <div className="card-body stack">
              {g.description && <PlainText text={g.description} />}
              <div className="row small muted" style={{ gap: 6 }}>
                <span>
                  {tg.owner}: <UserName user={g.owner} />
                </span>
                <span>· {tc.common.members(g.memberCount)}</span>
                <span>
                  · {tg.groupId}: <code className="mono">{g.id}</code>
                </span>
              </div>
              <div className="row" style={{ gap: 6 }}>
                {!isMember && g.visibility === 'public' && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy}
                    data-testid="group-join"
                    onClick={async () => {
                      if (!api) return;
                      const r = await run(() => api.joinGroup(g.id), tg.joined);
                      if (r.ok) detail.reload();
                    }}
                  >
                    <LogIn size={15} /> {tg.join}
                  </button>
                )}
                {isMember && !isOwner && (
                  <button type="button" className="btn" onClick={() => setConfirmLeave(true)} data-testid="group-leave">
                    <DoorOpen size={15} /> {tg.leave}
                  </button>
                )}
                {isOwner && (
                  <button
                    type="button"
                    className="btn"
                    disabled={busy}
                    data-testid="group-invite-create"
                    onClick={async () => {
                      if (!api) return;
                      const r = await run(() => api.groupInvite(g.id), tg.inviteCreated);
                      if (r.ok) setInvite(r.value);
                    }}
                  >
                    <Ticket size={15} /> {tg.invite}
                  </button>
                )}
                {me && (
                  <button type="button" className="btn btn-ghost" onClick={() => openReport({ type: 'group', id: g.id })} data-testid="group-report">
                    <Flag size={14} /> {tc.common.report}
                  </button>
                )}
              </div>
              {invite && (
                <div className="callout info" data-testid="group-invite">
                  <Ticket size={16} />
                  <div className="stack" style={{ gap: 4 }}>
                    <span className="small">{tg.inviteCreated}</span>
                    <span>
                      {tg.groupId}: <code className="mono">{g.id}</code>
                    </span>
                    <span>
                      {tg.inviteCode}: <code className="mono" data-testid="group-invite-code">{invite.code}</code>{' '}
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => copyText(`${tg.groupId}: ${g.id}\n${tg.inviteCode}: ${invite.code}`, tc.common.copied)}>
                        <Copy size={13} /> {tc.common.copy}
                      </button>
                    </span>
                    {invite.expiresAt && <span className="small muted">{tg.inviteExpires(fmt(invite.expiresAt))}</span>}
                  </div>
                </div>
              )}
              {!isMember && <p className="small muted">{tg.membersOnly}</p>}
            </div>
          </section>

          {detail.data?.members && (
            <section className="card" aria-labelledby="group-members-h">
              <div className="card-head">
                <h2 id="group-members-h">{tg.membersHeading}</h2>
              </div>
              <div className="card-body">
                <ul className="plain-list" data-testid="group-members">
                  {detail.data.members.map((m) => (
                    <li key={m.user.id} className="row" data-testid={`group-member-${m.user.id}`}>
                      <UserName user={m.user} />
                      <span className="badge">{m.role === 'owner' ? tg.owner : tg.member}</span>
                      <span className="spacer" />
                      {isOwner && m.role !== 'owner' && (
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setToRemove({ id: m.user.id, pseudonym: m.user.pseudonym })} data-testid={`group-remove-${m.user.id}`}>
                          <UserMinus size={13} /> {tg.remove}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          )}

          {isMember && (
            <div className="grid-2 group-grid">
              <GroupChat groupId={g.id} />
              <ThreadList groupId={g.id} heading={tc.forum.groupThreads} />
            </div>
          )}

          <ConfirmDialog
            open={confirmLeave}
            title={tg.leave}
            confirmLabel={tg.leave}
            danger
            busy={busy}
            testId="group-leave-confirm"
            onClose={() => setConfirmLeave(false)}
            onConfirm={async () => {
              if (!api) return;
              const r = await run(() => api.leaveGroup(g.id), tg.left);
              setConfirmLeave(false);
              if (r.ok) detail.reload();
            }}
          >
            <p>{tg.leaveConfirm}</p>
          </ConfirmDialog>
          <ConfirmDialog
            open={toRemove !== null}
            title={tg.remove}
            confirmLabel={tg.remove}
            danger
            busy={busy}
            testId="group-remove-confirm"
            onClose={() => setToRemove(null)}
            onConfirm={async () => {
              if (!api || !toRemove) return;
              const r = await run(() => api.removeMember(g.id, toRemove.id), tg.removed);
              setToRemove(null);
              if (r.ok) detail.reload();
            }}
          >
            <p>{toRemove ? tg.removeConfirm(toRemove.pseudonym) : ''}</p>
          </ConfirmDialog>
        </>
      )}
    </div>
  );
}

function mergeMessages<T extends { id: string; createdAt: string }>(a: T[], b: T[]): T[] {
  const map = new Map<string, T>();
  for (const m of [...a, ...b]) map.set(m.id, m);
  return [...map.values()].sort((x, y) => x.createdAt.localeCompare(y.createdAt) || x.id.localeCompare(y.id));
}

function GroupChat({ groupId }: { groupId: string }) {
  const tc = useTC();
  const tg = tc.groups;
  const api = useApi();
  const me = useOnline((s) => s.me);
  const mod = isModerator(me);
  const fmt = useDateFormat();
  const id = useId();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [text, setText] = useState('');
  const [busy, run] = useAction();
  const logRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  // Sobald ältere Nachrichten geladen wurden, bestimmt deren Antwort, ob es noch ältere gibt
  const olderLoaded = useRef(false);
  const [tick, setTick] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const reloadLatest = () => setTick((x) => x + 1);

  // Neueste Seite laden (beim Öffnen, bei Live-Ereignissen und auf Wunsch) und mit Bekanntem zusammenführen
  useEffect(() => {
    if (!api) return;
    let alive = true;
    api.chat(groupId).then(
      (res) => {
        if (!alive) return;
        setLoadError(null);
        setLoaded(true);
        setLoading(false);
        setMessages((prev) => mergeMessages(prev, res.items));
        if (!olderLoaded.current) setHasMore(res.hasMore);
      },
      (e: unknown) => {
        if (!alive) return;
        setLoadError(e);
        setLoading(false);
      },
    );
    return () => {
      alive = false;
    };
  }, [api, groupId, tick]);

  useServerEvents((e) => {
    if (e.type === 'chat' && e.groupId === groupId) reloadLatest();
  });

  useEffect(() => {
    const el = logRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const loadOlder = async () => {
    const oldest = messages[0];
    if (!api || !oldest) return;
    stickToBottom.current = false;
    const r = await run(() => api.chat(groupId, { before: oldest.id }));
    if (r.ok) {
      olderLoaded.current = true;
      setHasMore(r.value.hasMore);
      setMessages((prev) => mergeMessages(prev, r.value.items));
    }
  };

  const send = async () => {
    if (!api || !ChatMessageInputSchema.safeParse({ body: text }).success) return;
    stickToBottom.current = true;
    const r = await run(() => api.postChat(groupId, text.trim()));
    if (r.ok) {
      setText('');
      setMessages((prev) => mergeMessages(prev, [r.value]));
    }
  };

  return (
    <section className="card" aria-labelledby={`${id}-h`} data-testid="group-chat">
      <div className="card-head">
        <h2 id={`${id}-h`}>{tg.chat}</h2>
        <span className="spacer" />
        <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={tc.common.refresh} title={tc.common.refresh} onClick={reloadLatest}>
          <RefreshCw size={14} />
        </button>
      </div>
      <div className="card-body stack">
        <div className="callout warning small" data-testid="group-chat-notice">
          {tg.chatNotice}
        </div>
        {hasMore && (
          <button type="button" className="btn btn-sm" disabled={busy} onClick={loadOlder} data-testid="chat-older">
            {tc.common.older}
          </button>
        )}
        <LoadState loading={loading && messages.length === 0} error={loadError} onRetry={reloadLatest} />
        <div
          className="chat-log"
          ref={logRef}
          role="log"
          aria-live="polite"
          aria-label={tg.chat}
          tabIndex={0}
          onScroll={(e) => {
            const el = e.currentTarget;
            stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
          }}
          data-testid="chat-log"
        >
          {loaded && messages.length === 0 && <p className="small muted">{tg.chatEmpty}</p>}
          {messages.map((m) =>
            m.hidden && !mod ? (
              <div key={m.id} className="chat-msg muted small" data-testid={`chat-msg-${m.id}`}>
                {tc.forum.hiddenPost}
              </div>
            ) : (
              <div key={m.id} className={`chat-msg${m.author.id === me?.user.id ? ' mine' : ''}`} data-testid={`chat-msg-${m.id}`}>
                <BlockedGuard authorId={m.author.id}>
                  <div className="row small muted" style={{ gap: 6 }}>
                    <UserName user={m.author} />
                    <span>{fmt(m.createdAt)}</span>
                    {m.hidden && <span className="badge danger">{tc.common.hidden}</span>}
                    <span className="spacer" />
                    {m.author.id !== me?.user.id && (
                      <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={tc.common.report} title={tc.common.report} onClick={() => openReport({ type: 'chat', id: m.id })} data-testid={`chat-report-${m.id}`}>
                        <Flag size={12} />
                      </button>
                    )}
                    {mod && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon btn-sm"
                        aria-label={m.hidden ? tc.mod.show : tc.mod.hide}
                        title={m.hidden ? tc.mod.show : tc.mod.hide}
                        onClick={async () => {
                          if (!api) return;
                          const r = await run(() => api.modChat(m.id, { hidden: !m.hidden }), tc.mod.applied);
                          if (r.ok) setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, hidden: !m.hidden } : x)));
                        }}
                        data-testid={`mod-chat-hide-${m.id}`}
                      >
                        <EyeOff size={12} />
                      </button>
                    )}
                  </div>
                  <PlainText text={m.body} />
                </BlockedGuard>
              </div>
            ),
          )}
        </div>
        <form
          className="stack"
          style={{ gap: 6 }}
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <label className="sr-only" htmlFor={`${id}-in`}>
            {tg.chatLabel}
          </label>
          <textarea
            id={`${id}-in`}
            className="input"
            rows={2}
            maxLength={MAX_CHAT}
            placeholder={tg.chatPlaceholder}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send();
              }
            }}
            data-testid="chat-input"
          />
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <CharCount value={text} max={MAX_CHAT} />
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !text.trim()} data-testid="chat-send">
              <Send size={14} /> {tc.common.send}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
