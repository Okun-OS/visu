/**
 * Kategoriale Farbfolge (feste Reihenfolge, nie zyklisch) – validierte Referenzpalette des
 * Dataviz-Leitfadens. Hell/Dunkel sind getrennt gestuft. Für Überlagerungen (alle Paare
 * gleichzeitig sichtbar) gelten nur die ersten drei Slots als farbsicher; darüber hinaus
 * sorgen Beschriftungen/Legende für die Zuordnung.
 */
export const SERIES_LIGHT = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'] as const;
export const SERIES_DARK = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'] as const;

export const OVERLAY_SAFE_COUNT = 3;

export function currentTheme(): 'light' | 'dark' {
  if (typeof document === 'undefined') return 'dark';
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

export function seriesColor(index: number, theme: 'light' | 'dark' = currentTheme()): string {
  const list = theme === 'light' ? SERIES_LIGHT : SERIES_DARK;
  return list[Math.min(index, list.length - 1)]!;
}
