/** Anzeigetexte für Aufzählungswerte (UI). */
export const STATE_LABEL = { erect: 'erigiert', flaccid: 'schlaff', stretched: 'gestreckt (schlaff)' } as const;
export const LENGTH_REF_LABEL = { bonePressed: 'Knochen-gedrückt (ab Schambein)', skinSurface: 'ab Hautoberfläche', unknown: 'unbekannt' } as const;
export const LENGTH_PATH_LABEL = { straight: 'gerade Strecke (Lineal)', alongCurvature: 'entlang der Krümmung (Maßband)', unknown: 'unbekannt' } as const;
export const CIRC_POS_LABEL = { base: 'Basis', mid: 'Schaftmitte', distal: 'unterhalb der Eichel' } as const;
export const MEASURED_BY_LABEL = { self: 'selbst gemessen', clinician: 'Fachpersonal', unknown: 'unbekannt' } as const;
export const PROVENANCE_LABEL = { selfReported: 'Eigene Angabe (unverifiziert)', synthetic: 'Synthetisch', reference: 'Referenzwert (Quelle)' } as const;
export const GLANS_SHAPE_LABEL = { rounded: 'abgerundet', conical: 'konisch', bulbous: 'ausgeprägt' } as const;
export const CIRCUMCISION_LABEL = { circumcised: 'beschnitten', uncircumcised: 'unbeschnitten' } as const;
export const BUILD_LABEL = { slim: 'schlank', average: 'durchschnittlich', athletic: 'athletisch', broad: 'kräftig' } as const;
export const BODY_HAIR_LABEL = { none: 'keine', light: 'leicht', medium: 'mittel', dense: 'dicht' } as const;

export function directionLabel(deg: number): string {
  const d = ((deg % 360) + 360) % 360;
  const names = ['oben (dorsal)', 'rechts', 'unten (ventral)', 'links'];
  const idx = Math.round(d / 90) % 4;
  return Math.abs(d - idx * 90) < 1 || Math.abs(d - 360) < 1 ? names[idx]! : `${Math.round(d)}°`;
}
