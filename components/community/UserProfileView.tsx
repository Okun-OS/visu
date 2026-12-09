'use client';
/** Profil eines anderen Kontos: Über mich, sichtbare Modellkarten, Nachricht senden, Blockieren, Melden. */
import { Ban, Flag, MessageCircle } from 'lucide-react';
import { useState } from 'react';
import { useApi, useAsync } from '@/online/hooks';
import { useOnline } from '@/online/session';
import { CardTile, ConfirmDialog, LoadState, PlainText, RoleBadge, useDateFormat, useTC } from './common';
import { rememberUsers } from './knownUsers';
import { openReport } from './ReportDialog';
import { go } from './route';
import { toggleBlock } from './useCommunityData';

export function UserProfileView({ pseudonym }: { pseudonym: string }) {
  const tc = useTC();
  const tu = tc.user;
  const api = useApi();
  const me = useOnline((s) => s.me);
  const fmt = useDateFormat();
  const profile = useAsync(api ? () => api.user(pseudonym) : null, [api, pseudonym]);
  // Sichtbare Karten dieser Person (der Server filtert nach Sichtbarkeit und Blockierungen)
  const cards = useAsync(api ? () => api.cards({ owner: pseudonym }) : null, [api, pseudonym]);
  const p = profile.data;
  const blocked = useOnline((s) => (p ? s.blocked.some((b) => b.id === p.user.id) : false));
  const self = p && me?.user.id === p.user.id;
  const [confirmBlock, setConfirmBlock] = useState(false);

  return (
    <div className="stack" data-testid="user-profile">
      <LoadState loading={profile.loading && !p} error={profile.error} onRetry={profile.reload} notFound={tu.notFound} />
      {p && (
        <>
          <section className="card" aria-labelledby="user-h">
            <div className="card-head">
              <h2 id="user-h" data-testid="user-heading">
                {tu.heading(p.user.deleted ? tc.common.deletedUser : p.user.pseudonym)}
              </h2>
              <RoleBadge role={p.user.role} />
              {p.user.premium && <span className="badge accent">{tc.common.premium}</span>}
            </div>
            <div className="card-body stack">
              {p.createdAt && <p className="small muted">{tu.since(fmt(p.createdAt, false))}</p>}
              <h3 className="small">{tu.bio}</h3>
              {p.bio ? <PlainText text={p.bio} testId="user-bio" /> : <p className="small muted">{tu.noBio}</p>}
              {self ? (
                <p className="small muted">{tu.self}</p>
              ) : (
                me &&
                !p.user.deleted && (
                  <div className="row" style={{ gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={blocked}
                      onClick={() => {
                        rememberUsers([p.user]);
                        go('conversation', p.user.id);
                      }}
                      data-testid="user-message"
                    >
                      <MessageCircle size={15} /> {tu.message}
                    </button>
                    {blocked ? (
                      <button type="button" className="btn" onClick={() => toggleBlock(tc, p.user, false)} data-testid="user-unblock">
                        {tc.common.unblock}
                      </button>
                    ) : (
                      <button type="button" className="btn" onClick={() => setConfirmBlock(true)} data-testid="user-block">
                        <Ban size={15} /> {tc.common.block}
                      </button>
                    )}
                    <button type="button" className="btn btn-ghost" onClick={() => openReport({ type: 'user', id: p.user.id })} data-testid="user-report">
                      <Flag size={14} /> {tc.common.report}
                    </button>
                  </div>
                )
              )}
            </div>
          </section>
          <section className="card" aria-labelledby="user-cards-h">
            <div className="card-head">
              <h2 id="user-cards-h">{tu.cards}</h2>
            </div>
            <div className="card-body">
              <LoadState loading={cards.loading && !cards.data} error={cards.error} onRetry={cards.reload} />
              {cards.data && cards.data.items.length === 0 ? (
                <p className="small muted">{tu.noCards}</p>
              ) : (
                <div className="card-grid" data-testid="user-cards">
                  {cards.data?.items.map((c) => (
                    <CardTile key={c.id} card={c} />
                  ))}
                </div>
              )}
            </div>
          </section>
          <ConfirmDialog
            open={confirmBlock}
            title={tc.common.block}
            confirmLabel={tc.common.block}
            danger
            testId="user-block-confirm"
            onClose={() => setConfirmBlock(false)}
            onConfirm={async () => {
              setConfirmBlock(false);
              await toggleBlock(tc, p.user, true);
            }}
          >
            <p>{tu.blockConfirm(p.user.pseudonym)}</p>
          </ConfirmDialog>
        </>
      )}
    </div>
  );
}
