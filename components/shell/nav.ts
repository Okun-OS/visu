import { ChartColumn, Columns2, Library, PersonStanding, Ruler, Settings, Trophy, UsersRound, type LucideIcon } from 'lucide-react';

export type NavKey = 'studio' | 'body' | 'compare' | 'statistics' | 'competitions' | 'library' | 'community' | 'settings';

export interface NavItem {
  href: string;
  key: NavKey;
  icon: LucideIcon;
}

/** Texte kommen aus dem Wörterbuch (t.nav[key]). */
export const NAV: NavItem[] = [
  { href: '/', key: 'studio', icon: Ruler },
  { href: '/body/', key: 'body', icon: PersonStanding },
  { href: '/compare/', key: 'compare', icon: Columns2 },
  { href: '/statistics/', key: 'statistics', icon: ChartColumn },
  { href: '/competitions/', key: 'competitions', icon: Trophy },
  { href: '/library/', key: 'library', icon: Library },
  { href: '/community/', key: 'community', icon: UsersRound },
  { href: '/settings/', key: 'settings', icon: Settings },
];

export function isActive(pathname: string, href: string): boolean {
  const p = pathname.endsWith('/') ? pathname : `${pathname}/`;
  return href === '/' ? p === '/' : p.startsWith(href);
}
