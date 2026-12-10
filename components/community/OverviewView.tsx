'use client';
/** Übersicht: ungelesene Nachrichten, letzte Unterhaltungen, eigene Gruppen, Schnellzugriff. */
import { CloudUpload, Images, Mail, MessagesSquare, Trophy, UsersRound, ChartNoAxesColumn } from 'lucide-react';
import { useEffect } from 'react';
import { useApi, useAsync, useServerEvents } from '@/online/hooks';
import { useOnline } from '@/online/session';
import { LoadState, useDateFormat, useTC } from './common';
import { rememberUsers } from './knownUsers';
import { go, type View } from './route';
import { UnlockPrompt } from './UnlockPrompt';
import { VerificationPromo } from '@/components/verification/VerificationPromo';

export function OverviewView() {
  const tc = useTC();
  const to = tc.overview;
  const api = useApi();
  const me = useOnline((s) => s.me)!;
  const unlocked = useOnline((s) => s.privateKey !== null);
  const fmt = useDateFormat();
  const conversations = useAsync(api ? () => api.conversations() : null, [api]);
  const groups = useAsync(api ? () => api.groups({ mine: true }) : null, [api]);
  useServerEvents((e) => {
    if (e.type === 'message') conversations.reload();
  });
  useEffect(() => {
    rememberUsers((conversations.data?.items ?? []).map((c) => c.peer));
  }, [conversations.data]);
  const recent = [...(conversations.data?.items ?? [])].sort((a, b) => b.lastAt.localeCompare(a.lastAt)).slice(0, 5);
  const myGroups = (groups.data?.items ?? []).filter((g) => g.myRole !== null);
  const quick: { view: View; label: string; icon: typeof Mail; testId: string }[] = [
    { view: 'forum', label: tc.tabs.forum, icon: MessagesSquare, testId: 'quick-forum' },
    { view: 'gallery', label: tc.tabs.gallery, icon: Images, testId: 'quick-gallery' },
    { view: 'mycards', label: tc.tabs.myCards, icon: CloudUpload, testId: 'quick-mycards' },
    { view: 'rankings', label: tc.tabs.rankings, icon: ChartNoAxesColumn, testId: 'quick-rankings' },
    { view: 'competitions', label: tc.tabs.competitions, icon: Trophy, testId: 'quick-competitions' },
    { view: 'groups', label: tc.tabs.groups, icon: UsersRound, testId: 'quick-groups' },
  ];
  return (
    <div className="stack" data-testid="community-overview">
      <h2 className="sr-only">{tc.tabs.overview}</h2>
      <p className="lead">{to.welcome(me.user.pseudonym)}</p>
      {!unlocked && <UnlockPrompt compact />}
      {/* Für Angemeldete ohne bestätigte Werte: Verifizierung in drei Schritten */}
      <VerificationPromo variant="banner" place="overview" level={3} />
      <div className="grid-3 overview-grid">
        <section className="card" aria-labelledby="ov-unread">
          <div className="card-head">
            <h3 id="ov-unread">{to.unread}</h3>
          </div>
          <div className="card-body stack">
            <button type="button" className="btn" onClick={() => go('messages')} data-testid="overview-unread">
              <Mail size={15} /> {to.unreadCount(me.unread.messages)}
            </button>
            <h4 className="small muted">{to.recent}</h4>
            <LoadState loading={conversations.loading && !conversations.data} error={conversations.error} onRetry={conversations.reload} />
            {conversations.data && recent.length === 0 && <p className="small muted">{to.noConversations}</p>}
            <ul className="plain-list" data-testid="overview-conversations">
              {recent.map((c) => (
                <li key={c.peer.id} className="row">
                  <button type="button" className="link-btn" onClick={() => go('conversation', c.peer.id)}>
                    {c.peer.deleted ? tc.common.deletedUser : c.peer.pseudonym}
                  </button>
                  {c.unread > 0 && <span className="badge accent">{tc.messages.unread(c.unread)}</span>}
                  <span className="spacer" />
                  <span className="small faint">{fmt(c.lastAt)}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
        <section className="card" aria-labelledby="ov-groups">
          <div className="card-head">
            <h3 id="ov-groups">{to.myGroups}</h3>
          </div>
          <div className="card-body stack">
            <LoadState loading={groups.loading && !groups.data} error={groups.error} onRetry={groups.reload} />
            {groups.data && myGroups.length === 0 && <p className="small muted">{to.noGroups}</p>}
            <ul className="plain-list" data-testid="overview-groups">
              {myGroups.map((g) => (
                <li key={g.id}>
                  <button type="button" className="link-btn" onClick={() => go('group', g.id)}>
                    {g.name}
                  </button>{' '}
                  <span className="small faint">{tc.common.members(g.memberCount)}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
        <section className="card" aria-labelledby="ov-quick">
          <div className="card-head">
            <h3 id="ov-quick">{to.quick}</h3>
          </div>
          <div className="card-body">
            <div className="quick-links">
              {quick.map((q) => (
                <button key={q.view} type="button" className="btn" onClick={() => go(q.view)} data-testid={q.testId}>
                  <q.icon size={15} /> {q.label}
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>
      <p className="small faint">{to.rules}</p>
    </div>
  );
}
