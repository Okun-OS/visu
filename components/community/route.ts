'use client';
/**
 * Ansichtszustand der Community-Seite (statischer Export: eine Seite, keine dynamischen Segmente).
 * Gespeichert in der URL als `?view=…&id=…` über die History-API. IDs sind Server-IDs bzw. Pseudonyme –
 * niemals Messwerte oder Inhalte.
 */
import { create } from 'zustand';

export const VIEWS = [
  'overview',
  'account',
  'forum',
  'thread',
  'newThread',
  'groups',
  'group',
  'messages',
  'conversation',
  'gallery',
  'card',
  'mycards',
  'rankings',
  'competitions',
  'competition',
  'user',
  'moderation',
] as const;
export type View = (typeof VIEWS)[number];

/** Hauptreiter, zu dem eine Ansicht gehört. */
export const TAB_OF: Record<View, Tab> = {
  overview: 'overview',
  account: 'account',
  forum: 'forum',
  thread: 'forum',
  newThread: 'forum',
  groups: 'groups',
  group: 'groups',
  messages: 'messages',
  conversation: 'messages',
  gallery: 'gallery',
  card: 'gallery',
  mycards: 'myCards',
  rankings: 'rankings',
  competitions: 'competitions',
  competition: 'competitions',
  user: 'gallery',
  moderation: 'moderation',
};
export type Tab = 'overview' | 'forum' | 'groups' | 'messages' | 'gallery' | 'myCards' | 'rankings' | 'competitions' | 'account' | 'moderation';
export const TAB_VIEW: Record<Tab, View> = {
  overview: 'overview',
  forum: 'forum',
  groups: 'groups',
  messages: 'messages',
  gallery: 'gallery',
  myCards: 'mycards',
  rankings: 'rankings',
  competitions: 'competitions',
  account: 'account',
  moderation: 'moderation',
};

/** Ansichten, die ohne Anmeldung angezeigt werden (der Server entscheidet über die Inhalte). */
export const PUBLIC_VIEWS: ReadonlySet<View> = new Set<View>(['account', 'forum', 'thread', 'gallery', 'card', 'rankings', 'competitions', 'competition', 'user']);

export interface Route {
  view: View;
  id: string | null;
  /** Zusatz (z. B. Kategorie oder Gruppe beim neuen Thema). */
  ref: string | null;
}

const ID_RE = /^[\p{L}\p{N}._~-]{1,64}$/u;

export function parseRoute(search: string): Route {
  const sp = new URLSearchParams(search);
  const v = sp.get('view');
  const view = (VIEWS as readonly string[]).includes(v ?? '') ? (v as View) : 'overview';
  const id = sp.get('id');
  const ref = sp.get('ref');
  return { view, id: id && ID_RE.test(id) ? id : null, ref: ref && ID_RE.test(ref) ? ref : null };
}

export function routeSearch(r: Route): string {
  const sp = new URLSearchParams();
  if (r.view !== 'overview') sp.set('view', r.view);
  if (r.id) sp.set('id', r.id);
  if (r.ref) sp.set('ref', r.ref);
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export const useRoute = create<Route & { ready: boolean }>(() => ({ view: 'overview', id: null, ref: null, ready: false }));

/** Navigiert innerhalb der Community-Seite (ohne Neuladen). */
export function go(view: View, id: string | null = null, opts: { replace?: boolean; ref?: string | null } = {}): void {
  const route: Route = { view, id, ref: opts.ref ?? null };
  if (typeof window !== 'undefined') {
    const url = window.location.pathname + routeSearch(route);
    if (opts.replace) window.history.replaceState(window.history.state, '', url);
    else window.history.pushState(window.history.state, '', url);
  }
  useRoute.setState({ ...route, ready: true });
  if (typeof window !== 'undefined' && !opts.replace) {
    // Fokus an den Seitenanfang (Tastatur/Screenreader), ohne Sprung bei Ersetzen
    requestAnimationFrame(() => document.getElementById('community-view')?.focus({ preventScroll: false }));
  }
}

/** Liest den Ansichtszustand nach dem Mounten und folgt Vor/Zurück im Browser. */
export function syncRouteFromLocation(): () => void {
  const read = () => useRoute.setState({ ...parseRoute(window.location.search), ready: true });
  read();
  window.addEventListener('popstate', read);
  return () => window.removeEventListener('popstate', read);
}
