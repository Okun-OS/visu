import { ChartColumn, Columns2, Library, PersonStanding, Ruler, Settings, Trophy, type LucideIcon } from 'lucide-react';

export interface NavItem {
  href: string;
  label: string;
  description: string;
  icon: LucideIcon;
}

export const NAV: NavItem[] = [
  { href: '/', label: 'Studio', description: 'Parametrisches Modell mit Maßen', icon: Ruler },
  { href: '/body/', label: 'Body', description: 'Körperparameter und Proportionen', icon: PersonStanding },
  { href: '/compare/', label: 'Compare', description: 'Modelle maßstabsgleich vergleichen', icon: Columns2 },
  { href: '/statistics/', label: 'Statistics', description: 'Referenzdaten und Simulationen', icon: ChartColumn },
  { href: '/competitions/', label: 'Competitions', description: 'Private, lokale Wettbewerbe', icon: Trophy },
  { href: '/library/', label: 'Library', description: 'Profile, Favoriten, Import/Export', icon: Library },
  { href: '/settings/', label: 'Settings', description: 'Einheiten, Kalibrierung, Datenschutz', icon: Settings },
];

export function isActive(pathname: string, href: string): boolean {
  const p = pathname.endsWith('/') ? pathname : `${pathname}/`;
  return href === '/' ? p === '/' : p.startsWith(href);
}
