'use client';
/**
 * Forum: Kategorien, Themenliste (Suche, Seiten, angeheftet/gesperrt), Thema mit Beiträgen, neues Thema.
 * Darstellung ausschließlich als reiner Text (keine HTML-/Markdown-Auswertung, Zeilenumbrüche bleiben).
 */
import { Ban, EyeOff, Flag, Lock, MessageSquarePlus, Pencil, Pin, Search, Send, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { PostBodySchema, type Card, type PostSchema, type ThreadSchema } from '@/domain/online/contract';
import type { z } from 'zod';
import { useApi, useAsync } from '@/online/hooks';
import { getApi, isModerator, useOnline } from '@/online/session';
import { BlockedGuard, CardTile, CharCount, ConfirmDialog, LoadState, Pager, PlainText, UserName, useAction, useDateFormat, useTC } from './common';
import { openReport } from './ReportDialog';
import { go } from './route';
import { categoryName, toggleBlock, useCategories, useMyCards } from './useCommunityData';

type Thread = z.infer<typeof ThreadSchema>;
type Post = z.infer<typeof PostSchema>;

const MAX_POST = 10_000;

export function ForumView({ categoryId }: { categoryId: string | null }) {
  const tc = useTC();
  const cats = useCategories();
  return (
    <div className="comp-layout">
      <nav className="card" aria-labelledby="forum-cats">
        <div className="card-head">
          <h2 id="forum-cats">{tc.forum.categories}</h2>
        </div>
        <div className="card-body comp-list stack" style={{ gap: 6 }} data-testid="forum-categories">
          <button type="button" className="list-btn" aria-current={categoryId === null} onClick={() => go('forum', null, { replace: true })} data-testid="forum-category-all">
            {tc.forum.allCategories}
          </button>
          {[...(cats.data?.items ?? [])]
            .sort((a, b) => a.position - b.position)
            .map((c) => (
              <button key={c.id} type="button" className="list-btn" aria-current={categoryId === c.id} onClick={() => go('forum', c.id, { replace: true })} data-testid={`forum-category-${c.slug}`}>
                {categoryName(tc, c.slug)}
              </button>
            ))}
          <LoadState loading={cats.loading && !cats.data} error={cats.error} onRetry={cats.reload} />
        </div>
      </nav>
      <ThreadList categoryId={categoryId} />
    </div>
  );
}

/** Themenliste einer Kategorie (oder aller) bzw. einer Gruppe. */
export function ThreadList({ categoryId, groupId, heading }: { categoryId?: string | null; groupId?: string; heading?: string }) {
  const tc = useTC();
  const api = useApi();
  const loggedIn = useOnline((s) => s.me !== null);
  const fmt = useDateFormat();
  const id = useId();
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const list = useAsync(api ? () => api.threads({ ...(categoryId ? { categoryId } : {}), ...(groupId ? { groupId } : {}), ...(query ? { q: query } : {}), page }) : null, [api, categoryId, groupId, query, page]);
  const items = [...(list.data?.items ?? [])].sort((a, b) => Number(b.pinned) - Number(a.pinned));
  return (
    <section className="card" aria-labelledby={`${id}-h`} data-testid="forum-thread-list">
      <div className="card-head">
        <h2 id={`${id}-h`}>{heading ?? tc.tabs.forum}</h2>
        <span className="spacer" />
        {loggedIn && (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => (groupId ? go('newThread', groupId) : go('newThread', null, { ref: categoryId ?? null }))}
            data-testid="forum-new-thread"
          >
            <MessageSquarePlus size={14} /> {tc.forum.newThread}
          </button>
        )}
      </div>
      <div className="card-body stack">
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
          <input className="input" type="search" maxLength={80} placeholder={tc.forum.searchPlaceholder} aria-label={tc.forum.search} value={q} onChange={(e) => setQ(e.target.value)} data-testid="forum-search" />
        </form>
        <LoadState loading={list.loading && !list.data} error={list.error} onRetry={list.reload} />
        {list.data && items.length === 0 && <p className="muted small">{tc.forum.noThreads}</p>}
        <ul className="thread-list">
          {items.map((th) => (
            <li key={th.id} data-testid={`forum-thread-${th.id}`}>
              <BlockedGuard authorId={th.author.id}>
                <button type="button" className="link-btn thread-title" onClick={() => go('thread', th.id)}>
                  {th.title}
                </button>
                <div className="row small muted" style={{ gap: 6 }}>
                  {th.pinned && (
                    <span className="badge accent">
                      <Pin size={11} /> {tc.forum.pinned}
                    </span>
                  )}
                  {th.locked && (
                    <span className="badge warning">
                      <Lock size={11} /> {tc.forum.locked}
                    </span>
                  )}
                  {th.hidden && <span className="badge danger">{tc.common.hidden}</span>}
                  <UserName user={th.author} />
                  <span>· {tc.forum.posts(th.postCount)}</span>
                  <span>· {tc.forum.lastPost(fmt(th.lastPostAt))}</span>
                </div>
              </BlockedGuard>
            </li>
          ))}
        </ul>
        {list.data && <Pager page={page} hasMore={list.data.hasMore} onChange={setPage} testId="forum-pager" />}
      </div>
    </section>
  );
}

function CardSelect({ value, onChange, cards, id }: { value: string; onChange: (v: string) => void; cards: Card[]; id: string }) {
  const tc = useTC();
  if (cards.length === 0) return null;
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {tc.forum.attachCard}
      </label>
      <select id={id} className="select input" value={value} onChange={(e) => onChange(e.target.value)} data-testid="forum-attach-card">
        <option value="">{tc.forum.noCard}</option>
        {cards.map((c) => (
          <option key={c.id} value={c.id}>
            {c.title}
          </option>
        ))}
      </select>
    </div>
  );
}

export function NewThreadView({ groupId, categoryId }: { groupId: string | null; categoryId: string | null }) {
  const tc = useTC();
  const t = tc.forum;
  const api = useApi();
  const cats = useCategories();
  const myCards = useMyCards();
  const id = useId();
  const [category, setCategory] = useState(categoryId ?? '');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [cardId, setCardId] = useState('');
  const [busy, run] = useAction();
  const sortedCats = [...(cats.data?.items ?? [])].sort((a, b) => a.position - b.position);
  const effectiveCategory = category || sortedCats[0]?.id || '';
  const valid = title.trim().length >= 3 && title.trim().length <= 120 && PostBodySchema.safeParse(body).success && (groupId || effectiveCategory);
  return (
    <section className="card" aria-labelledby={`${id}-h`}>
      <div className="card-head">
        <h2 id={`${id}-h`}>{t.newThread}</h2>
        <span className="spacer" />
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => (groupId ? go('group', groupId) : go('forum', categoryId))}>
          {tc.common.back}
        </button>
      </div>
      <form
        className="card-body stack"
        data-testid="forum-new-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!api || !valid) return;
          const r = await run(
            () =>
              api.createThread({
                ...(groupId ? { groupId } : { categoryId: effectiveCategory }),
                title: title.trim(),
                body: body.trim(),
                ...(cardId ? { cardId } : {}),
              }),
            t.created,
          );
          if (r.ok) go('thread', r.value.id, { replace: true });
        }}
      >
        {!groupId && (
          <div className="field">
            <label className="field-label" htmlFor={`${id}-cat`}>
              {t.categoryLabel}
            </label>
            <select id={`${id}-cat`} className="select input" value={effectiveCategory} onChange={(e) => setCategory(e.target.value)} data-testid="thread-category">
              {sortedCats.map((c) => (
                <option key={c.id} value={c.id}>
                  {categoryName(tc, c.slug)}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="field">
          <label className="field-label" htmlFor={`${id}-title`}>
            {t.threadTitle}
          </label>
          <input id={`${id}-title`} className="input" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} data-testid="thread-title" required minLength={3} />
        </div>
        <div className="field">
          <label className="field-label" htmlFor={`${id}-body`}>
            {t.body}
          </label>
          <textarea id={`${id}-body`} className="input" rows={8} maxLength={MAX_POST} value={body} onChange={(e) => setBody(e.target.value)} data-testid="thread-body" required />
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="field-hint small">
              {tc.common.plainTextNote} {tc.common.notE2E}
            </span>
            <CharCount value={body} max={MAX_POST} />
          </div>
        </div>
        <CardSelect id={`${id}-card`} value={cardId} onChange={setCardId} cards={myCards.data?.items ?? []} />
        <div>
          <button type="submit" className="btn btn-primary" disabled={busy || !valid} data-testid="thread-submit">
            <Send size={15} /> {t.create}
          </button>
        </div>
      </form>
    </section>
  );
}

export function ThreadView({ id }: { id: string }) {
  const tc = useTC();
  const t = tc.forum;
  const api = useApi();
  const me = useOnline((s) => s.me);
  const mod = isModerator(me);
  const fmt = useDateFormat();
  const [page, setPage] = useState(1);
  const detail = useAsync(api ? () => api.thread(id, page) : null, [api, id, page]);
  const [busy, run] = useAction();
  const th = detail.data?.thread;

  const moderate = async (patch: { pinned?: boolean; locked?: boolean; hidden?: boolean }) => {
    if (!api) return;
    const r = await run(() => api.modThread(id, patch), tc.mod.applied);
    if (r.ok) detail.reload();
  };

  return (
    <div className="stack" data-testid="forum-thread">
      <div className="row">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => (th?.groupId ? go('group', th.groupId) : go('forum', th?.categoryId ?? null))}>
          {tc.common.back}
        </button>
      </div>
      <LoadState loading={detail.loading && !detail.data} error={detail.error} onRetry={detail.reload} notFound={t.notFound} />
      {th && (
        <>
          <section className="card" aria-labelledby="thread-title">
            <div className="card-head">
              <h2 id="thread-title" data-testid="thread-heading">
                {th.title}
              </h2>
              <span className="spacer" />
              {th.pinned && <span className="badge accent">{t.pinned}</span>}
              {th.locked && <span className="badge warning">{t.locked}</span>}
              {th.hidden && <span className="badge danger">{tc.common.hidden}</span>}
            </div>
            <div className="card-body stack" style={{ gap: 8 }}>
              <div className="row small muted" style={{ gap: 6 }}>
                <UserName user={th.author} /> · <span>{fmt(th.createdAt)}</span>
                <span className="spacer" />
                {me && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => openReport({ type: 'thread', id: th.id })} data-testid="thread-report">
                    <Flag size={13} /> {tc.common.report}
                  </button>
                )}
              </div>
              {mod && (
                <div className="row mod-tools" role="group" aria-label={tc.mod.contentActions} data-testid="thread-mod-tools">
                  <button type="button" className="btn btn-sm" disabled={busy} onClick={() => moderate({ pinned: !th.pinned })} data-testid="mod-thread-pin">
                    <Pin size={13} /> {th.pinned ? tc.mod.unpin : tc.mod.pin}
                  </button>
                  <button type="button" className="btn btn-sm" disabled={busy} onClick={() => moderate({ locked: !th.locked })} data-testid="mod-thread-lock">
                    <Lock size={13} /> {th.locked ? tc.mod.unlock : tc.mod.lock}
                  </button>
                  <button type="button" className="btn btn-sm" disabled={busy} onClick={() => moderate({ hidden: !th.hidden })} data-testid="mod-thread-hide">
                    <EyeOff size={13} /> {th.hidden ? tc.mod.show : tc.mod.hide}
                  </button>
                </div>
              )}
              <p className="small faint">{tc.common.notE2E}</p>
            </div>
          </section>
          <ol className="post-list" data-testid="forum-posts">
            {detail.data!.posts.map((p) => (
              <PostItem key={p.id} post={p} thread={th} onChanged={detail.reload} />
            ))}
          </ol>
          <Pager page={page} hasMore={detail.data!.hasMore ?? false} onChange={setPage} testId="thread-pager" />
          {th.locked ? (
            <div className="callout warning" data-testid="thread-locked">
              <Lock size={16} /> <span>{t.lockedNotice}</span>
            </div>
          ) : me ? (
            <ReplyForm threadId={th.id} onDone={detail.reload} />
          ) : null}
        </>
      )}
    </div>
  );
}

function ReplyForm({ threadId, onDone }: { threadId: string; onDone: () => void }) {
  const tc = useTC();
  const myCards = useMyCards();
  const id = useId();
  const [body, setBody] = useState('');
  const [cardId, setCardId] = useState('');
  const [busy, run] = useAction();
  const valid = PostBodySchema.safeParse(body).success;
  return (
    <form
      className="card card-body stack"
      data-testid="forum-reply-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const api = getApi();
        if (!api || !valid) return;
        const r = await run(() => api.reply(threadId, { body: body.trim(), ...(cardId ? { cardId } : {}) }), tc.forum.replied);
        if (r.ok) {
          setBody('');
          setCardId('');
          onDone();
        }
      }}
    >
      <div className="field">
        <label className="field-label" htmlFor={`${id}-b`}>
          {tc.forum.replyLabel}
        </label>
        <textarea id={`${id}-b`} className="input" rows={5} maxLength={MAX_POST} value={body} onChange={(e) => setBody(e.target.value)} data-testid="forum-reply-body" />
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="field-hint small">{tc.common.plainTextNote}</span>
          <CharCount value={body} max={MAX_POST} />
        </div>
      </div>
      <CardSelect id={`${id}-c`} value={cardId} onChange={setCardId} cards={myCards.data?.items ?? []} />
      <div>
        <button type="submit" className="btn btn-primary" disabled={busy || !valid} data-testid="forum-reply-submit">
          <Send size={15} /> {tc.forum.reply}
        </button>
      </div>
    </form>
  );
}

function PostItem({ post, thread, onChanged }: { post: Post; thread: Thread; onChanged: () => void }) {
  const tc = useTC();
  const t = tc.forum;
  const me = useOnline((s) => s.me);
  const mod = isModerator(me);
  const fmt = useDateFormat();
  const own = me?.user.id === post.author.id;
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(post.body);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, run] = useAction();
  const id = useId();

  if (post.hidden && !mod && !own) {
    return (
      <li className="post hidden-post muted small" data-testid={`forum-post-${post.id}`}>
        {t.hiddenPost}
      </li>
    );
  }

  return (
    <li className="post card" data-testid={`forum-post-${post.id}`} aria-label={t.postAria(post.author.deleted ? tc.common.deletedUser : post.author.pseudonym, fmt(post.createdAt))}>
      <BlockedGuard authorId={post.author.id}>
        <div className="row small muted post-meta" style={{ gap: 6 }}>
          <UserName user={post.author} />
          <span>· {fmt(post.createdAt)}</span>
          {post.editedAt && (
            <span className="badge" title={fmt(post.editedAt)} data-testid="post-edited">
              {tc.common.edited}
            </span>
          )}
          {post.hidden && <span className="badge danger">{tc.common.hidden}</span>}
        </div>
        {editing ? (
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              const api = getApi();
              if (!api || !PostBodySchema.safeParse(text).success) return;
              const r = await run(() => api.editPost(post.id, { body: text.trim(), ...(post.card ? { cardId: post.card.id } : {}) }), t.updated);
              if (r.ok) {
                setEditing(false);
                onChanged();
              }
            }}
          >
            <label className="sr-only" htmlFor={`${id}-e`}>
              {t.editPost}
            </label>
            <textarea id={`${id}-e`} className="input" rows={5} maxLength={MAX_POST} value={text} onChange={(e) => setText(e.target.value)} data-testid={`post-edit-body-${post.id}`} />
            <div className="row">
              <button type="submit" className="btn btn-primary btn-sm" disabled={busy} data-testid={`post-edit-save-${post.id}`}>
                {tc.common.edit}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(false)}>
                {tc.common.back}
              </button>
            </div>
          </form>
        ) : (
          <PlainText text={post.body} testId={`post-body-${post.id}`} />
        )}
        {post.card && (
          <div className="attached-card">
            <span className="small muted">{t.attachedCard}</span>
            <CardTile card={post.card} />
          </div>
        )}
        <div className="row post-actions" style={{ gap: 4 }}>
          {own && !thread.locked && !editing && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(true)} data-testid={`post-edit-${post.id}`}>
              <Pencil size={13} /> {tc.common.edit}
            </button>
          )}
          {own && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmDelete(true)} data-testid={`post-delete-${post.id}`}>
              <Trash2 size={13} /> {t.deletePost}
            </button>
          )}
          {me && !own && (
            <>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => openReport({ type: 'post', id: post.id })} data-testid={`post-report-${post.id}`}>
                <Flag size={13} /> {tc.common.report}
              </button>
              {!post.author.deleted && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => toggleBlock(tc, post.author, true)} data-testid={`post-block-${post.id}`}>
                  <Ban size={13} /> {t.blockAuthor}
                </button>
              )}
            </>
          )}
          {mod && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={busy}
              data-testid={`mod-post-hide-${post.id}`}
              onClick={async () => {
                const api = getApi();
                if (!api) return;
                const r = await run(() => api.modPost(post.id, { hidden: !post.hidden }), tc.mod.applied);
                if (r.ok) onChanged();
              }}
            >
              <EyeOff size={13} /> {post.hidden ? tc.mod.show : tc.mod.hide}
            </button>
          )}
        </div>
      </BlockedGuard>
      <ConfirmDialog
        open={confirmDelete}
        title={t.deletePost}
        confirmLabel={t.deletePost}
        danger
        busy={busy}
        testId="post-delete-confirm"
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          const api = getApi();
          if (!api) return;
          const r = await run(() => api.deletePost(post.id), t.deleted);
          setConfirmDelete(false);
          if (r.ok) onChanged();
        }}
      >
        <p>{t.deleteConfirm}</p>
      </ConfirmDialog>
    </li>
  );
}
