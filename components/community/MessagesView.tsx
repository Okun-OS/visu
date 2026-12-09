'use client';
/**
 * Direktnachrichten, Ende-zu-Ende verschlüsselt (ECDH P-256 → HKDF → AES-GCM). Der Server sieht nur Chiffretext.
 * Ver- und Entschlüsselung ausschließlich mit dem entsperrten Schlüssel im Arbeitsspeicher.
 */
import { Ban, Flag, Lock, MessageCirclePlus, Send, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { z } from 'zod';
import type { DirectMessageSchema } from '@/domain/online/contract';
import { toast } from '@/components/ui/toast';
import { refreshSession } from '@/online/actions';
import { ApiError } from '@/online/api';
import { decryptMessage, deriveConversationKey, encryptMessage } from '@/online/crypto';
import { useApi, useAsync, useServerEvents } from '@/online/hooks';
import { conversationKeys, getApi, useOnline } from '@/online/session';
import { CharCount, LoadState, UserName, errorText, useAction, useDateFormat, useTC } from './common';
import { openReport } from './ReportDialog';
import { rememberUsers, useKnownUsers } from './knownUsers';
import { go } from './route';
import { UnlockPrompt } from './UnlockPrompt';
import { toggleBlock } from './useCommunityData';

type DirectMessage = z.infer<typeof DirectMessageSchema>;

export const MAX_DM = 2000;

function E2EBanner() {
  const tc = useTC();
  return (
    <div className="callout info" data-testid="dm-e2e-banner">
      <ShieldCheck size={16} />
      <span>{tc.messages.banner}</span>
    </div>
  );
}

export function MessagesView({ peerId }: { peerId: string | null }) {
  const unlocked = useOnline((s) => s.privateKey !== null);
  return (
    <div className="stack">
      <E2EBanner />
      {!unlocked && <UnlockPrompt />}
      <div className="comp-layout">
        <ConversationList active={peerId} />
        {peerId && unlocked ? <Conversation key={peerId} peerId={peerId} /> : null}
      </div>
    </div>
  );
}

function ConversationList({ active }: { active: string | null }) {
  const tc = useTC();
  const tm = tc.messages;
  const api = useApi();
  const fmt = useDateFormat();
  const list = useAsync(api ? () => api.conversations() : null, [api]);
  useServerEvents((e) => {
    if (e.type === 'message') list.reload();
  });
  useEffect(() => {
    rememberUsers((list.data?.items ?? []).map((c) => c.peer));
  }, [list.data]);
  const items = [...(list.data?.items ?? [])].sort((a, b) => b.lastAt.localeCompare(a.lastAt));
  return (
    <section className="card" aria-labelledby="dm-list-h">
      <div className="card-head">
        <h2 id="dm-list-h">{tm.conversations}</h2>
      </div>
      <div className="card-body stack">
        <NewConversation />
        <LoadState loading={list.loading && !list.data} error={list.error} onRetry={list.reload} />
        {list.data && items.length === 0 && <p className="small muted">{tm.none}</p>}
        <div className="comp-list stack" style={{ gap: 6 }} data-testid="dm-conversations">
          {items.map((c) => (
            <button key={c.peer.id} type="button" className="list-btn" aria-current={active === c.peer.id} onClick={() => go('conversation', c.peer.id)} data-testid={`dm-conv-${c.peer.id}`}>
              <span className="row" style={{ gap: 6, width: '100%' }}>
                <strong>{c.peer.deleted ? tc.common.deletedUser : c.peer.pseudonym}</strong>
                <span className="spacer" />
                {c.unread > 0 && (
                  <span className="badge accent" data-testid={`dm-unread-${c.peer.id}`}>
                    {tm.unread(c.unread)}
                  </span>
                )}
              </span>
              <span className="small faint">{fmt(c.lastAt)}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

function NewConversation() {
  const tc = useTC();
  const tm = tc.messages;
  const myId = useOnline((s) => s.me?.user.id);
  const id = useId();
  const [pseudonym, setPseudonym] = useState('');
  const [busy, run] = useAction();
  return (
    <form
      className="stack"
      style={{ gap: 6 }}
      data-testid="dm-new-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const api = getApi();
        const name = pseudonym.trim();
        if (!api || !name) return;
        const r = await run(() => api.user(name));
        if (!r.ok) return;
        if (r.value.user.id === myId) {
          toast.info(tm.self);
          return;
        }
        rememberUsers([r.value.user]);
        setPseudonym('');
        go('conversation', r.value.user.id);
      }}
    >
      <label className="field-label" htmlFor={`${id}-p`}>
        {tm.newConversation}
      </label>
      <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
        <input id={`${id}-p`} className="input" maxLength={24} placeholder={tm.pseudonym} value={pseudonym} onChange={(e) => setPseudonym(e.target.value)} data-testid="dm-new-pseudonym" autoComplete="off" />
        <button type="submit" className="btn" disabled={busy || !pseudonym.trim()} data-testid="dm-new-start">
          <MessageCirclePlus size={15} /> {tm.start}
        </button>
      </div>
    </form>
  );
}

/** Unterhaltungsschlüssel (zwischengespeichert je Gegenstelle, nur im Arbeitsspeicher). */
async function conversationKey(peerId: string): Promise<CryptoKey> {
  const cached = conversationKeys.get(peerId);
  if (cached) return cached;
  const { me, privateKey } = useOnline.getState();
  const api = getApi();
  if (!me || !privateKey || !api) throw new ApiError('unauthorized', 401);
  const peer = await api.peerKey(peerId);
  const key = await deriveConversationKey(privateKey, peer.publicKey, me.user.id, peerId);
  conversationKeys.set(peerId, key);
  return key;
}

function mergeMessages(a: DirectMessage[], b: DirectMessage[]): DirectMessage[] {
  const map = new Map<string, DirectMessage>();
  for (const m of [...a, ...b]) map.set(m.id, m);
  return [...map.values()].sort((x, y) => x.createdAt.localeCompare(y.createdAt) || x.id.localeCompare(y.id));
}

type KeyState = { status: 'loading' } | { status: 'ready'; key: CryptoKey } | { status: 'error'; error: unknown };

function Conversation({ peerId }: { peerId: string }) {
  const tc = useTC();
  const tm = tc.messages;
  const api = useApi();
  const me = useOnline((s) => s.me)!;
  const blockedByMe = useOnline((s) => s.blocked.some((b) => b.id === peerId));
  const fmt = useDateFormat();
  const id = useId();
  const peer = useKnownUsers((s) => s.users[peerId]);
  const [keyState, setKeyState] = useState<KeyState>({ status: 'loading' });
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [plain, setPlain] = useState<Record<string, string | null>>({});
  const [hasMore, setHasMore] = useState(false);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [blockedOther, setBlockedOther] = useState(false);
  const [text, setText] = useState('');
  const [busy, run] = useAction();
  const logRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  useEffect(() => {
    let alive = true;
    conversationKey(peerId).then(
      (key) => alive && setKeyState({ status: 'ready', key }),
      (error: unknown) => alive && setKeyState({ status: 'error', error }),
    );
    return () => {
      alive = false;
    };
  }, [peerId]);

  const decryptInto = useCallback(
    async (key: CryptoKey, list: DirectMessage[]) => {
      const out: Record<string, string | null> = {};
      await Promise.all(
        list.map(async (m) => {
          try {
            out[m.id] = await decryptMessage(key, { iv: m.iv, ct: m.ct }, { from: m.from, to: m.to });
          } catch {
            out[m.id] = null;
          }
        }),
      );
      setPlain((p) => ({ ...p, ...out }));
    },
    [],
  );

  // Sobald ältere Nachrichten geladen wurden, bestimmt deren Antwort, ob es noch ältere gibt
  const olderLoaded = useRef(false);
  const [tick, setTick] = useState(0);

  /**
   * Neueste Nachrichten (ohne `before`) bzw. ältere vor einer Nachricht laden, zusammenführen, entschlüsseln;
   * neue eingehende Nachrichten als gelesen markieren.
   */
  const loadPage = useCallback(
    (before?: string): Promise<void> => {
      if (!api || keyState.status !== 'ready') return Promise.resolve();
      const key = keyState.key;
      return api.messages(peerId, before ? { before } : {}).then(
        async (res) => {
          setLoadError(null);
          setMessages((prev) => mergeMessages(prev, res.items));
          if (before) olderLoaded.current = true;
          if (before || !olderLoaded.current) setHasMore(res.hasMore);
          await decryptInto(key, res.items);
          if (!before && res.items.some((m) => m.to === me.user.id && m.readAt === null)) {
            await api.markRead(peerId).catch(() => undefined);
            void refreshSession();
          }
        },
        (e: unknown) => setLoadError(e),
      );
    },
    [api, keyState, peerId, decryptInto, me.user.id],
  );

  // Neueste Seite: beim Öffnen, nach dem Entsperren und bei Live-Ereignissen
  useEffect(() => {
    void loadPage();
  }, [loadPage, tick]);

  useServerEvents((e) => {
    if (e.type === 'message' && e.from === peerId) setTick((x) => x + 1);
  });

  useEffect(() => {
    const el = logRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages, plain]);

  const send = async () => {
    const body = text.trim();
    if (!api || keyState.status !== 'ready' || !body || body.length > MAX_DM) return;
    stick.current = true;
    const r = await run(async () => {
      const sealed = await encryptMessage(keyState.key, body, { from: me.user.id, to: peerId });
      return api.sendMessage({ to: peerId, ...sealed });
    });
    if (r.ok) {
      setText('');
      setMessages((prev) => mergeMessages(prev, [r.value]));
      setPlain((p) => ({ ...p, [r.value.id]: body }));
    } else if (r.error instanceof ApiError && r.error.code === 'blocked') setBlockedOther(true);
  };

  const peerName = peer ? (peer.deleted ? tc.common.deletedUser : peer.pseudonym) : '…';
  const keyError = keyState.status === 'error' ? keyState.error : null;
  // Ältere Server lehnen den Schlüssel bei Blockierung ab – dann denselben Hinweis wie beim Senden zeigen
  const blockedViaKey = keyError instanceof ApiError && keyError.code === 'blocked';

  return (
    <section className="card" aria-labelledby={`${id}-h`} data-testid="dm-thread">
      <div className="card-head">
        <h2 id={`${id}-h`}>{tm.withUser(peerName)}</h2>
        <span className="spacer" />
        {peer && !peer.deleted && (
          <>
            <UserName user={peer} />
            {blockedByMe ? (
              <button type="button" className="btn btn-sm" onClick={() => toggleBlock(tc, peer, false)} data-testid="dm-unblock">
                {tc.common.unblock}
              </button>
            ) : (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => toggleBlock(tc, peer, true)} data-testid="dm-block">
                <Ban size={13} /> {tc.common.block}
              </button>
            )}
          </>
        )}
      </div>
      <div className="card-body stack">
        {keyError !== null && !blockedViaKey && (
          <div className="callout danger" role="alert" data-testid="dm-key-error">
            <Lock size={16} />
            <span>{keyError instanceof ApiError && keyError.code === 'not_found' ? tm.noKey : errorText(tc, keyError)}</span>
          </div>
        )}
        {blockedByMe && (
          <div className="callout warning" data-testid="dm-blocked">
            <Ban size={16} /> <span>{tm.blockedByMe}</span>
          </div>
        )}
        {(blockedOther || blockedViaKey) && !blockedByMe && (
          <div className="callout warning" data-testid="dm-blocked-other">
            <Ban size={16} /> <span>{tm.blockedOther}</span>
          </div>
        )}
        {hasMore && (
          <button
            type="button"
            className="btn btn-sm"
            data-testid="dm-older"
            onClick={() => {
              stick.current = false;
              const oldest = messages[0];
              if (oldest) void loadPage(oldest.id);
            }}
          >
            {tc.common.older}
          </button>
        )}
        <LoadState loading={false} error={loadError} onRetry={() => setTick((x) => x + 1)} />
        <div
          className="chat-log"
          ref={logRef}
          role="log"
          aria-live="polite"
          aria-label={tm.withUser(peerName)}
          tabIndex={0}
          onScroll={(e) => {
            const el = e.currentTarget;
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
          }}
          data-testid="dm-log"
        >
          {keyState.status === 'ready' && messages.length === 0 && !loadError && <p className="small muted">{tm.empty}</p>}
          {messages.map((m) => {
            const mine = m.from === me.user.id;
            const txt = plain[m.id];
            return (
              <div key={m.id} className={`chat-msg${mine ? ' mine' : ''}`} data-testid={`dm-msg-${m.id}`}>
                <div className="row small muted" style={{ gap: 6 }}>
                  <span>{mine ? tc.common.you : peerName}</span>
                  <span>{fmt(m.createdAt)}</span>
                  {mine && m.readAt && <span className="faint">· {tm.read}</span>}
                  <span className="spacer" />
                  {!mine && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon btn-sm"
                      aria-label={tc.common.report}
                      title={tc.common.report}
                      onClick={() => openReport({ type: 'message', id: m.id }, typeof txt === 'string' ? txt : undefined)}
                      data-testid={`dm-report-${m.id}`}
                    >
                      <Flag size={12} />
                    </button>
                  )}
                </div>
                {txt === undefined ? (
                  <span className="small faint">{tm.decrypting}</span>
                ) : txt === null ? (
                  <span className="small text-danger" data-testid="dm-undecryptable">
                    {tm.undecryptable}
                  </span>
                ) : (
                  <div className="plain-text" data-testid={`dm-text-${m.id}`}>
                    {txt}
                  </div>
                )}
              </div>
            );
          })}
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
            {tm.inputLabel}
          </label>
          <textarea
            id={`${id}-in`}
            className="input"
            rows={2}
            maxLength={MAX_DM}
            placeholder={tm.placeholder}
            value={text}
            disabled={blockedByMe || keyState.status !== 'ready'}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send();
              }
            }}
            data-testid="dm-input"
          />
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <CharCount value={text} max={MAX_DM} />
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !text.trim() || blockedByMe || keyState.status !== 'ready'} data-testid="dm-send">
              <Lock size={13} /> <Send size={14} /> {tc.common.send}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
