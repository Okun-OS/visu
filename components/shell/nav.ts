import { ChartColumn, Columns2, Hammer, Library, Ruler, Settings, Trophy, UsersRound, type LucideIcon } from 'lucide-react';

export type NavKey = 'builder' | 'studio' | 'compare' | 'statistics' | 'competitions' | 'library' | 'community' | 'settings';

export interface NavItem {
  href: string;
  key: NavKey;
  icon: LucideIcon;
  /** Im Kontomodus ohne Anmeldung gesperrt (zeigt dann den Teaser der Seite). */
  locked?: boolean;
}

/** Texte kommen aus dem Wörterbuch (t.nav[key]). */
export const NAV: NavItem[] = [
  { href: '/', key: 'studio', icon: Ruler },
  { href: '/compare/', key: 'compare', icon: Columns2 },
  { href: '/statistics/', key: 'statistics', icon: ChartColumn },
  { href: '/competitions/', key: 'competitions', icon: Trophy },
  { href: '/library/', key: 'library', icon: Library },
  { href: '/community/', key: 'community', icon: UsersRound },
  { href: '/settings/', key: 'settings', icon: Settings },
];

/** „Modell bauen“: kostenlos und ohne Konto (Kontomodus). */
export const BUILDER_NAV: NavItem = { href: '/modell/', key: 'builder', icon: Hammer };

/** Ohne Anmeldung nur teilweise (Einstellungen: Sprache, Einheiten, Darstellung) bzw. gar nicht gesperrt. */
const NEVER_LOCKED: ReadonlySet<NavKey> = new Set<NavKey>(['builder', 'settings']);

/**
 * Navigation: normal wie bisher; im Kontomodus ohne Anmeldung „Modell bauen“ zuerst und die übrigen Seiten mit Schloss
 * (sie zeigen ihren Teaser statt eines leeren Anmeldeformulars).
 */
export function navItems(locked: boolean): NavItem[] {
  if (!locked) return NAV;
  return [BUILDER_NAV, ...NAV.map((n) => ({ ...n, locked: !NEVER_LOCKED.has(n.key) }))];
}

export function isActive(pathname: string, href: string): boolean {
  const p = pathname.endsWith('/') ? pathname : `${pathname}/`;
  return href === '/' ? p === '/' : p.startsWith(href);
}

/** Seite einer Adresse für die Sperre: `free` = ohne Konto nutzbar (bzw. sperrt selbst teilweise, wie die Einstellungen). */
export function gatedPageFor(pathname: string): Exclude<NavKey, 'builder' | 'settings'> | 'free' {
  const p = pathname.endsWith('/') ? pathname : `${pathname}/`;
  if (p === '/' || p === '/body/') return 'studio';
  for (const key of ['compare', 'statistics', 'competitions', 'library', 'community'] as const) {
    if (p.startsWith(`/${key}/`)) return key;
  }
  return 'free';
}
