/**
 * Kategoriale Farbfolge (feste Reihenfolge, nie zyklisch) – validierte Referenzpalette des
 * Dataviz-Leitfadens. Hell/Dunkel sind getrennt gestuft. Für Überlagerungen (alle Paare
 * gleichzeitig sichtbar) gelten nur die ersten drei Slots als farbsicher; darüber hinaus
 * sorgen Beschriftungen/Legende für die Zuordnung.
 *
 * Slots 9–12 (Pflaume, Braun, Marine, Oliv) erweitern die Folge für bis zu zwölf Personen; die Folge besteht die
 * Prüfungen des Leitfadens für benachbarte Slots in beiden Modi (Helligkeitsband, Buntheit, Farbsehschwäche
 * ΔE ≥ 8, Normalsicht ΔE ≥ 15). Bei so vielen Farben trägt immer auch der Name die Zuordnung.
 */
export const SERIES_LIGHT = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647', '#a2399a', '#9a6324', '#2c5aa0', '#7f8f00'] as const;
export const SERIES_DARK = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263', '#c25bbb', '#b5793a', '#5b84c9', '#9aa80f'] as const;

export const OVERLAY_SAFE_COUNT = 3;

export function currentTheme(): 'light' | 'dark' {
  if (typeof document === 'undefined') return 'dark';
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

export function seriesColor(index: number, theme: 'light' | 'dark' = currentTheme()): string {
  const list = theme === 'light' ? SERIES_LIGHT : SERIES_DARK;
  return list[Math.min(index, list.length - 1)]!;
}
