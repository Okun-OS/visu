'use client';
/**
 * Community (optionale Online-Funktionen, ADR-0018). Eine statische Seite; die Ansicht steht in der URL
 * (`?view=…&id=…`) und wird nach dem Mounten aus `window.location` gelesen.
 */
import { AlertTriangle, Globe, Loader2, Settings as SettingsIcon, WifiOff } from 'lucide-react';
import Link from 'next/link';
import { useEffect, type ReactNode } from 'react';
import { PageHeader } from '@/components/shell/PageHeader';
import { useT } from '@/i18n';
import { refreshSession } from '@/online/actions';
import { useEventConnection, useServerEvents, useSessionBootstrap } from '@/online/hooks';
import { isModerator, useOnline } from '@/online/session';
import { AccountView, LoginHint } from './AccountView';
import { AgeRequiredNotice, useAgeReturn } from './AgeVerificationCard';
import { useDateFormat, useTC } from './common';
import { CompetitionsView, CompetitionView } from './CompetitionsView';
import { ForumView, NewThreadView, ThreadView } from './ForumView';
import { CardView, GalleryView } from './GalleryView';
import { GroupsView, GroupView } from './GroupsView';
import { MessagesView } from './MessagesView';
import { ModerationView } from './ModerationView';
import { MyCardsView } from './MyCardsView';
import { OverviewView } from './OverviewView';
import { RankingsView } from './RankingsView';
import { ReportDialogHost } from './ReportDialog';
import { go, parseRoute, PUBLIC_VIEWS, syncRouteFromLocation, TAB_OF, TAB_VIEW, useRoute, type Route, type Tab } from './route';
import { UserProfileView } from './UserProfileView';

const TABS: readonly Tab[] = ['overview', 'forum', 'groups', 'messages', 'gallery', 'myCards', 'rankings', 'competitions', 'account', 'moderation'];
/** Reiter, die ohne Anmeldung sinnvoll sind. */
const PUBLIC_TABS: ReadonlySet<Tab> = new Set<Tab>(['forum', 'gallery', 'rankings', 'competitions', 'account']);

function Disabled() {
  const tc = useTC();
  return (
    <section className="card" aria-labelledby="community-off" data-testid="community-disabled">
      <div className="card-head">
        <h2 id="community-off">{tc.disabled.heading}</h2>
      </div>
      <div className="card-body stack">
        <p>{tc.disabled.text}</p>
        <div>
          <Link href="/settings/#online" className="btn btn-primary" data-testid="community-to-settings">
            <SettingsIcon size={15} /> {tc.disabled.toSettings}
          </Link>
        </div>
      </div>
    </section>
  );
}

function Tabs({ current }: { current: Tab }) {
  const tc = useTC();
  const me = useOnline((s) => s.me);
  const unread = me?.unread.messages ?? 0;
  const tabs = TABS.filter((tab) => (tab === 'moderation' ? isModerator(me) : me ? true : PUBLIC_TABS.has(tab)));
  return (
    <nav className="community-tabs" aria-label={tc.tabs.label} data-testid="community-tabs">
      {tabs.map((tab) => (
        <button key={tab} type="button" className="chip" aria-current={tab === current ? 'page' : undefined} onClick={() => go(TAB_VIEW[tab])} data-testid={`community-tab-${tab}`}>
          {tc.tabs[tab]}
          {tab === 'messages' && unread > 0 && (
            <span className="badge accent" data-testid="community-unread-badge">
              {unread}
            </span>
          )}
        </button>
      ))}
    </nav>
  );
}

function ViewContent({ route }: { route: Route }) {
  const { view, id, ref } = route;
  switch (view) {
    case 'overview':
      return <OverviewView />;
    case 'account':
      return <AccountView />;
    case 'forum':
      return <ForumView categoryId={id} />;
    case 'thread':
      return id ? <ThreadView key={id} id={id} /> : <ForumView categoryId={null} />;
    case 'newThread':
      return <NewThreadView groupId={id} categoryId={ref} />;
    case 'groups':
      return <GroupsView />;
    case 'group':
      return id ? <GroupView key={id} id={id} /> : <GroupsView />;
    case 'messages':
      return <MessagesView peerId={null} />;
    case 'conversation':
      return <MessagesView peerId={id} />;
    case 'gallery':
      return <GalleryView />;
    case 'card':
      return id ? <CardView key={id} id={id} /> : <GalleryView />;
    case 'mycards':
      return <MyCardsView />;
    case 'rankings':
      return <RankingsView />;
    case 'competitions':
      return <CompetitionsView />;
    case 'competition':
      return id ? <CompetitionView key={id} id={id} /> : <CompetitionsView />;
    case 'user':
      return id ? <UserProfileView key={id} pseudonym={id} /> : <GalleryView />;
    case 'moderation':
      return <ModerationView />;
  }
}

function StatusBar() {
  const tc = useTC();
  const status = useOnline((s) => s.status);
  const me = useOnline((s) => s.me);
  const live = useEventConnection();
  const fmt = useDateFormat();
  const out: ReactNode[] = [];
  if (status === 'unreachable')
    out.push(
      <div key="unreachable" className="callout danger" role="alert" data-testid="community-unreachable">
        <WifiOff size={16} />
        <div className="row" style={{ gap: 8 }}>
          <span>{tc.status.unreachable}</span>
          <button type="button" className="btn btn-sm" onClick={() => void refreshSession()}>
            {tc.status.retry}
          </button>
        </div>
      </div>,
    );
  if (me?.suspendedUntil && new Date(me.suspendedUntil) > new Date())
    out.push(
      <div key="suspended" className="callout danger" role="status" data-testid="community-suspended">
        <AlertTriangle size={16} />
        <span>{tc.status.suspended(fmt(me.suspendedUntil))}</span>
      </div>,
    );
  // Nur angemeldet: fragt die Serverangaben ab (Altersbestätigung verlangt?)
  if (me) out.push(<AgeRequiredNotice key="age" />);
  if (me && (live === 'open' || live === 'retrying'))
    out.push(
      <p key="live" className={`small ${live === 'open' ? 'faint' : 'text-warning'} live-status`} data-testid="community-live" data-state={live}>
        <Globe size={12} aria-hidden /> {live === 'open' ? tc.status.live : tc.status.reconnecting}
      </p>,
    );
  return <>{out}</>;
}

export function CommunityPage() {
  const t = useT();
  const tc = t.community;
  const enabled = useOnline((s) => s.enabled);
  const status = useOnline((s) => s.status);
  const me = useOnline((s) => s.me);
  const route = useRoute();
  useEffect(() => syncRouteFromLocation(), []);
  // Navigation über Links auf dieselbe Seite (z. B. Hauptnavigation) ändert nur die Adresse: nachziehen
  useEffect(() => {
    const r = parseRoute(window.location.search);
    const cur = useRoute.getState();
    if (cur.ready && (r.view !== cur.view || r.id !== cur.id || r.ref !== cur.ref)) useRoute.setState({ ...r, ready: true });
  });
  useSessionBootstrap();
  // Rücksprung vom Altersprüfdienst (ADR-0019): Ergebnis melden, Konto neu laden
  useAgeReturn();
  // Neue Nachricht: Ungelesen-Zähler aktualisieren
  useServerEvents((e) => {
    if (e.type === 'message' || (e.type === 'notification' && e.kind === 'moderation')) void refreshSession();
  });

  const checking = status === 'idle' || status === 'checking';
  const needsLogin = !me && !PUBLIC_VIEWS.has(route.view);

  return (
    <>
      <PageHeader title={tc.title} subtitle={tc.subtitle} />
      <div className="page community" data-testid="community-page">
        {!enabled ? (
          <Disabled />
        ) : (
          <>
            <Tabs current={TAB_OF[route.view]} />
            <StatusBar />
            <div id="community-view" tabIndex={-1} className="community-view">
              {!route.ready || (checking && needsLogin) ? (
                <p className="small muted" aria-busy="true" data-testid="community-checking">
                  <Loader2 size={14} className="spin" aria-hidden /> {tc.status.checking}
                </p>
              ) : needsLogin ? (
                <div className="stack">
                  <LoginHint />
                  {status !== 'unreachable' && <AccountView />}
                </div>
              ) : (
                <ViewContent route={route} />
              )}
            </div>
          </>
        )}
      </div>
      <ReportDialogHost />
    </>
  );
}
